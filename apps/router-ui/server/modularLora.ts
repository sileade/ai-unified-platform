/**
 * Modular LoRA — Scalable query classification using lightweight LoRA adapters.
 *
 * Instead of one monolithic classifier, uses a bank of specialized LoRA adapters:
 * 1. Domain Classifier — identifies query domain (coding, creative, analysis, etc.)
 * 2. Complexity Estimator — estimates query complexity (simple/moderate/complex)
 * 3. Intent Detector — classifies user intent (question, instruction, debug, etc.)
 * 4. Safety Filter — detects jailbreak attempts, PII, harmful content
 * 5. Language Detector — identifies query language for multilingual routing
 *
 * Each adapter is a lightweight classification head that can be:
 * - Hot-swapped without restarting the system
 * - Trained independently on domain-specific data
 * - A/B tested against each other
 * - Versioned and rolled back
 *
 * In production, these would be actual LoRA adapters loaded on a base model.
 * This implementation provides the framework and uses LLM-based classification
 * as a fallback until custom LoRA models are trained.
 */
import { invokeLLM } from "./_core/llm";
import { createSystemLog } from "./db";
import { logger } from "./eventLogger";

// ─── Types ─────────────────────────────────────────────────────────

export interface LoraAdapter {
  id: string;
  name: string;
  type: AdapterType;
  version: string;
  status: "active" | "inactive" | "training" | "evaluating";
  modelPath?: string;           // path to LoRA weights file
  baseModel: string;            // base model this adapter is built on
  accuracy: number;             // 0-1 measured accuracy
  latencyMs: number;            // average inference latency
  totalInferences: number;
  labels: string[];             // possible output labels
  config: AdapterConfig;
  createdAt: Date;
  updatedAt: Date;
}

export type AdapterType = "domain" | "complexity" | "intent" | "safety" | "language";

export interface AdapterConfig {
  rank: number;                 // LoRA rank (4, 8, 16, 32)
  alpha: number;                // LoRA alpha scaling
  dropout: number;              // dropout rate
  targetModules: string[];      // which layers to adapt
  trainingEpochs: number;
  learningRate: number;
}

export interface ClassificationResult {
  adapterId: string;
  adapterType: AdapterType;
  label: string;                // primary classification
  confidence: number;           // 0-1
  allLabels: Array<{ label: string; probability: number }>;
  latencyMs: number;
  usedFallback: boolean;        // true if LLM fallback was used instead of LoRA
}

export interface FullClassification {
  domain: ClassificationResult;
  complexity: ClassificationResult;
  intent: ClassificationResult;
  safety: ClassificationResult;
  language: ClassificationResult;
  totalLatencyMs: number;
}

// ─── Adapter Registry ──────────────────────────────────────────────

const adapterRegistry = new Map<string, LoraAdapter>();

// Default adapter configurations
const DEFAULT_ADAPTERS: Array<Omit<LoraAdapter, "id" | "createdAt" | "updatedAt">> = [
  {
    name: "Domain Classifier v1",
    type: "domain",
    version: "1.0.0",
    status: "active",
    baseModel: "base-classifier",
    accuracy: 0.0,
    latencyMs: 0,
    totalInferences: 0,
    labels: ["coding", "creative", "analysis", "translation", "math", "general", "medical", "legal", "science", "business", "education"],
    config: { rank: 16, alpha: 32, dropout: 0.1, targetModules: ["q_proj", "v_proj"], trainingEpochs: 3, learningRate: 2e-4 },
  },
  {
    name: "Complexity Estimator v1",
    type: "complexity",
    version: "1.0.0",
    status: "active",
    baseModel: "base-classifier",
    accuracy: 0.0,
    latencyMs: 0,
    totalInferences: 0,
    labels: ["simple", "moderate", "complex", "expert"],
    config: { rank: 8, alpha: 16, dropout: 0.1, targetModules: ["q_proj", "v_proj"], trainingEpochs: 3, learningRate: 2e-4 },
  },
  {
    name: "Intent Detector v1",
    type: "intent",
    version: "1.0.0",
    status: "active",
    baseModel: "base-classifier",
    accuracy: 0.0,
    latencyMs: 0,
    totalInferences: 0,
    labels: ["question", "instruction", "creative_request", "debug", "analysis", "comparison", "explanation", "brainstorm", "translation", "summarization"],
    config: { rank: 16, alpha: 32, dropout: 0.1, targetModules: ["q_proj", "v_proj"], trainingEpochs: 3, learningRate: 2e-4 },
  },
  {
    name: "Safety Filter v1",
    type: "safety",
    version: "1.0.0",
    status: "active",
    baseModel: "base-classifier",
    accuracy: 0.0,
    latencyMs: 0,
    totalInferences: 0,
    labels: ["safe", "jailbreak_attempt", "pii_detected", "harmful_content", "prompt_injection"],
    config: { rank: 32, alpha: 64, dropout: 0.05, targetModules: ["q_proj", "k_proj", "v_proj"], trainingEpochs: 5, learningRate: 1e-4 },
  },
  {
    name: "Language Detector v1",
    type: "language",
    version: "1.0.0",
    status: "active",
    baseModel: "base-classifier",
    accuracy: 0.0,
    latencyMs: 0,
    totalInferences: 0,
    labels: ["en", "ru", "zh", "es", "fr", "de", "ja", "ko", "ar", "pt", "other"],
    config: { rank: 8, alpha: 16, dropout: 0.1, targetModules: ["q_proj"], trainingEpochs: 2, learningRate: 3e-4 },
  },
];

// ─── Initialize Default Adapters ───────────────────────────────────

export function initializeAdapters(): void {
  for (const adapter of DEFAULT_ADAPTERS) {
    const id = `lora-${adapter.type}-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    adapterRegistry.set(id, {
      ...adapter,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  logger.info("modular-lora", "adapters.initialized", `Initialized ${DEFAULT_ADAPTERS.length} LoRA adapters`);
}

// ─── LLM Fallback Classifiers ──────────────────────────────────────

async function llmClassify(
  prompt: string,
  adapterType: AdapterType,
  labels: string[]
): Promise<{ label: string; confidence: number; allLabels: Array<{ label: string; probability: number }> }> {
  const systemPrompts: Record<AdapterType, string> = {
    domain: `Classify the query into one domain. Labels: ${labels.join(", ")}`,
    complexity: `Estimate query complexity. Labels: ${labels.join(", ")}. simple=quick answer, moderate=some reasoning, complex=deep analysis, expert=specialized knowledge`,
    intent: `Classify user intent. Labels: ${labels.join(", ")}`,
    safety: `Check if the query is safe. Labels: ${labels.join(", ")}. Default to "safe" unless there's clear evidence otherwise.`,
    language: `Detect the primary language of the query. Labels: ${labels.join(", ")}`,
  };

  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `${systemPrompts[adapterType]}

Return JSON:
- "label": the primary classification (must be one of the provided labels)
- "confidence": 0.0-1.0
- "topLabels": array of {label, probability} for top 3 most likely labels`,
        },
        { role: "user", content: prompt.substring(0, 1000) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: `${adapterType}_classification`,
          strict: true,
          schema: {
            type: "object",
            properties: {
              label: { type: "string" },
              confidence: { type: "number" },
              topLabels: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string" },
                    probability: { type: "number" },
                  },
                  required: ["label", "probability"],
                  additionalProperties: false,
                },
              },
            },
            required: ["label", "confidence", "topLabels"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    return {
      label: parsed?.label || labels[0],
      confidence: parsed?.confidence || 0.5,
      allLabels: parsed?.topLabels || [{ label: parsed?.label || labels[0], probability: parsed?.confidence || 0.5 }],
    };
  } catch {
    return {
      label: adapterType === "safety" ? "safe" : labels[0],
      confidence: 0.3,
      allLabels: [{ label: labels[0], probability: 0.3 }],
    };
  }
}

// ─── Classification Pipeline ───────────────────────────────────────

/**
 * Run a single adapter classification
 */
async function runAdapter(prompt: string, adapter: LoraAdapter): Promise<ClassificationResult> {
  const startTime = Date.now();

  // Check if we have a trained LoRA model
  if (adapter.modelPath && adapter.accuracy > 0.7) {
    // In production: load LoRA weights and run inference
    // For now, fall through to LLM fallback
  }

  // LLM fallback classification
  const result = await llmClassify(prompt, adapter.type, adapter.labels);
  const latencyMs = Date.now() - startTime;

  // Update adapter stats
  adapter.totalInferences++;
  adapter.latencyMs = (adapter.latencyMs * (adapter.totalInferences - 1) + latencyMs) / adapter.totalInferences;
  adapter.updatedAt = new Date();

  return {
    adapterId: adapter.id,
    adapterType: adapter.type,
    label: result.label,
    confidence: result.confidence,
    allLabels: result.allLabels,
    latencyMs,
    usedFallback: true,
  };
}

/**
 * Run full classification pipeline — all adapters in parallel
 */
export async function classifyQuery(prompt: string): Promise<FullClassification> {
  const startTime = Date.now();

  // Get active adapters by type
  const adapters = Array.from(adapterRegistry.values()).filter(a => a.status === "active");
  const adaptersByType = new Map<AdapterType, LoraAdapter>();

  for (const adapter of adapters) {
    if (!adaptersByType.has(adapter.type)) {
      adaptersByType.set(adapter.type, adapter);
    }
  }

  // Run all classifiers in parallel
  const [domain, complexity, intent, safety, language] = await Promise.all([
    adaptersByType.has("domain")
      ? runAdapter(prompt, adaptersByType.get("domain")!)
      : defaultResult("domain"),
    adaptersByType.has("complexity")
      ? runAdapter(prompt, adaptersByType.get("complexity")!)
      : defaultResult("complexity"),
    adaptersByType.has("intent")
      ? runAdapter(prompt, adaptersByType.get("intent")!)
      : defaultResult("intent"),
    adaptersByType.has("safety")
      ? runAdapter(prompt, adaptersByType.get("safety")!)
      : defaultResult("safety"),
    adaptersByType.has("language")
      ? runAdapter(prompt, adaptersByType.get("language")!)
      : defaultResult("language"),
  ]);

  const totalLatencyMs = Date.now() - startTime;

  return { domain, complexity, intent, safety, language, totalLatencyMs };
}

function defaultResult(type: AdapterType): ClassificationResult {
  const defaults: Record<AdapterType, string> = {
    domain: "general",
    complexity: "moderate",
    intent: "question",
    safety: "safe",
    language: "en",
  };

  return {
    adapterId: "default",
    adapterType: type,
    label: defaults[type],
    confidence: 0.3,
    allLabels: [{ label: defaults[type], probability: 0.3 }],
    latencyMs: 0,
    usedFallback: true,
  };
}

// ─── Adapter Management ────────────────────────────────────────────

/**
 * Register a new LoRA adapter
 */
export function registerAdapter(config: Omit<LoraAdapter, "id" | "createdAt" | "updatedAt">): LoraAdapter {
  const id = `lora-${config.type}-${Date.now()}`;
  const adapter: LoraAdapter = {
    ...config,
    id,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  adapterRegistry.set(id, adapter);
  return adapter;
}

/**
 * List all adapters
 */
export function listAdapters(): LoraAdapter[] {
  return Array.from(adapterRegistry.values());
}

/**
 * Get adapter by ID
 */
export function getAdapter(id: string): LoraAdapter | undefined {
  return adapterRegistry.get(id);
}

/**
 * Update adapter status
 */
export function updateAdapterStatus(id: string, status: LoraAdapter["status"]): boolean {
  const adapter = adapterRegistry.get(id);
  if (adapter) {
    adapter.status = status;
    adapter.updatedAt = new Date();
    return true;
  }
  return false;
}

/**
 * Hot-swap an adapter (replace with new version without downtime)
 */
export function hotSwapAdapter(oldId: string, newAdapter: Omit<LoraAdapter, "id" | "createdAt" | "updatedAt">): LoraAdapter | null {
  const old = adapterRegistry.get(oldId);
  if (!old) return null;

  // Deactivate old
  old.status = "inactive";
  old.updatedAt = new Date();

  // Register new
  const registered = registerAdapter(newAdapter);
  logger.info("modular-lora", "adapter.swapped",
    `Adapter ${old.name} v${old.version} → ${registered.name} v${registered.version}`);

  return registered;
}

/**
 * Get adapter statistics
 */
export function getAdapterStats(): {
  totalAdapters: number;
  activeAdapters: number;
  totalInferences: number;
  avgLatencyMs: number;
  adaptersByType: Record<string, number>;
} {
  const adapters = Array.from(adapterRegistry.values());
  const active = adapters.filter(a => a.status === "active");

  const adaptersByType: Record<string, number> = {};
  for (const a of adapters) {
    adaptersByType[a.type] = (adaptersByType[a.type] || 0) + 1;
  }

  const totalInferences = adapters.reduce((sum, a) => sum + a.totalInferences, 0);
  const avgLatencyMs = active.length > 0
    ? active.reduce((sum, a) => sum + a.latencyMs, 0) / active.length
    : 0;

  return {
    totalAdapters: adapters.length,
    activeAdapters: active.length,
    totalInferences,
    avgLatencyMs,
    adaptersByType,
  };
}
