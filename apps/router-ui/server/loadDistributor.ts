/**
 * AI Load Distributor — Intelligent AI-Driven Load Distribution
 *
 * Fully autonomous system that uses AI to intelligently distribute
 * requests across all connected providers based on:
 *
 * 1. REAL-TIME RESOURCE AWARENESS
 *    - Current CPU/RAM/GPU/VRAM utilization per provider
 *    - Queue depth and active request count
 *    - Network latency and throughput
 *    - Provider health status and error rates
 *
 * 2. TASK-PROVIDER MATCHING
 *    - AI classifies each incoming request (domain, complexity, intent)
 *    - Matches against provider capability profiles
 *    - Routes code tasks to code-strong providers, creative to creative-strong, etc.
 *    - Considers model size vs task complexity
 *
 * 3. DYNAMIC LOAD BALANCING
 *    - Weighted round-robin with AI-adjusted weights
 *    - Overflow routing when primary provider is saturated
 *    - Cost-aware: prefers local GPU when available, falls back to cloud
 *    - Latency-aware: routes time-sensitive requests to fastest providers
 *
 * 4. PREDICTIVE SCALING
 *    - AI predicts load patterns based on historical data
 *    - Pre-warms models before predicted traffic spikes
 *    - Suggests model loading/unloading based on upcoming demand
 *
 * 5. CONTINUOUS LEARNING
 *    - Tracks actual performance of every routing decision
 *    - AI periodically re-evaluates distribution strategy
 *    - Adjusts weights based on real outcomes (quality, speed, cost)
 *    - Learns time-of-day patterns and adapts
 *
 * Integrates with: Resource Intelligence, Provider Discovery, Signal Engine
 */
import { invokeLLM } from "./_core/llm";
import { createSystemLog } from "./db";
import { logger } from "./eventLogger";

// ─── Types ─────────────────────────────────────────────────────────

export interface ProviderLoad {
  providerId: number;
  providerName: string;
  providerType: string;
  endpoint: string;
  // Resource state
  cpuPercent: number | null;
  ramUsedMb: number | null;
  ramTotalMb: number | null;
  gpuUtilPercent: number | null;
  vramUsedMb: number | null;
  vramTotalMb: number | null;
  // Queue state
  activeRequests: number;
  maxConcurrent: number;
  queueDepth: number;
  avgResponseTimeMs: number;
  // Performance
  recentErrorRate: number;         // 0-1 in last 5 min
  recentAvgQuality: number;        // 0-9 in last 5 min
  tokensPerSec: number;
  // Capabilities
  strongCategories: string[];
  weakCategories: string[];
  maxContextWindow: number;
  supportsVision: boolean;
  supportsFunctionCalling: boolean;
  // Cost
  costPerInputToken: number;       // 0 for local
  costPerOutputToken: number;
  isLocal: boolean;
  // Health
  isHealthy: boolean;
  isQuarantined: boolean;
  lastHealthCheck: Date | null;
}

export interface DistributionDecision {
  requestId: string;
  selectedProviderId: number;
  selectedProviderName: string;
  fallbackProviderIds: number[];
  strategy: DistributionStrategy;
  reasoning: string;
  confidence: number;
  taskClassification: TaskClassification;
  resourceFactors: ResourceFactors;
  estimatedLatencyMs: number;
  estimatedCost: number;
  timestamp: Date;
}

export interface TaskClassification {
  domain: string;          // code, creative, analysis, math, general, medical, legal, finance
  complexity: string;      // simple, moderate, complex, expert
  intent: string;          // question, instruction, conversation, creative, debug, translate
  requiredContext: number; // estimated tokens needed
  requiresVision: boolean;
  requiresTools: boolean;
  priority: "low" | "normal" | "high" | "critical";
  estimatedOutputTokens: number;
}

export interface ResourceFactors {
  globalCpuPressure: number;       // 0-1
  globalRamPressure: number;       // 0-1
  globalGpuPressure: number;       // 0-1
  localCapacityAvailable: boolean;
  cloudBudgetRemaining: number;    // estimated remaining budget
  peakHourDetected: boolean;
  recommendedStrategy: string;
}

export type DistributionStrategy =
  | "best_match"          // route to best provider for this task type
  | "fastest"             // route to lowest latency provider
  | "cheapest"            // route to lowest cost provider
  | "highest_quality"     // route to highest quality provider
  | "local_first"         // prefer local, fallback to cloud
  | "cloud_first"         // prefer cloud, fallback to local
  | "load_balance"        // distribute evenly by current load
  | "overflow"            // primary saturated, use overflow
  | "predictive";         // pre-routed based on predicted load

// ─── Configuration ─────────────────────────────────────────────────

export interface LoadDistributorConfig {
  enabled: boolean;
  defaultStrategy: DistributionStrategy;
  rebalanceIntervalSec: number;         // how often AI re-evaluates weights (default 60)
  preferLocal: boolean;                  // prefer local providers to save cost
  maxLocalGpuUtilization: number;        // don't exceed this GPU% for local (default 0.85)
  maxLocalRamUtilization: number;        // don't exceed this RAM% for local (default 0.90)
  maxQueueDepthBeforeOverflow: number;   // overflow threshold (default 10)
  costBudgetPerHour: number | null;      // max cost per hour in USD (null = unlimited)
  learningEnabled: boolean;
  minProvidersForDistribution: number;   // min providers needed (default 2)
  weightDecayFactor: number;             // how fast old performance data decays (default 0.95)
}

const DEFAULT_CONFIG: LoadDistributorConfig = {
  enabled: true,
  defaultStrategy: "best_match",
  rebalanceIntervalSec: 60,
  preferLocal: true,
  maxLocalGpuUtilization: 0.85,
  maxLocalRamUtilization: 0.90,
  maxQueueDepthBeforeOverflow: 10,
  costBudgetPerHour: null,
  learningEnabled: true,
  minProvidersForDistribution: 2,
  weightDecayFactor: 0.95,
};

// ─── State ─────────────────────────────────────────────────────────

let config = { ...DEFAULT_CONFIG };
let rebalanceLoop: ReturnType<typeof setInterval> | null = null;

// Provider weights (AI-adjusted)
const providerWeights: Map<number, {
  weight: number;                // 0-1 overall routing weight
  categoryWeights: Record<string, number>;  // per-category weights
  lastUpdated: Date;
  updateReason: string;
}> = new Map();

// Provider real-time load tracking
const providerLoads: Map<number, ProviderLoad> = new Map();

// Decision history for learning
const decisionHistory: Array<{
  decision: DistributionDecision;
  outcome: {
    actualLatencyMs: number;
    actualQuality: number;
    actualCost: number;
    wasSuccessful: boolean;
  } | null;
}> = [];

// AI rebalance history
const rebalanceHistory: Array<{
  timestamp: Date;
  previousWeights: Record<number, number>;
  newWeights: Record<number, number>;
  reasoning: string;
  trigger: string;
}> = [];

// ─── Load Tracking ─────────────────────────────────────────────────

/**
 * Update real-time load data for a provider.
 * Called by Resource Intelligence Engine or health checks.
 */
export function updateProviderLoad(providerId: number, load: Partial<ProviderLoad>): void {
  const existing = providerLoads.get(providerId);
  if (existing) {
    Object.assign(existing, load);
  } else {
    providerLoads.set(providerId, {
      providerId,
      providerName: load.providerName || `Provider #${providerId}`,
      providerType: load.providerType || "unknown",
      endpoint: load.endpoint || "",
      cpuPercent: null,
      ramUsedMb: null,
      ramTotalMb: null,
      gpuUtilPercent: null,
      vramUsedMb: null,
      vramTotalMb: null,
      activeRequests: 0,
      maxConcurrent: 4,
      queueDepth: 0,
      avgResponseTimeMs: 0,
      recentErrorRate: 0,
      recentAvgQuality: 5,
      tokensPerSec: 0,
      strongCategories: [],
      weakCategories: [],
      maxContextWindow: 4096,
      supportsVision: false,
      supportsFunctionCalling: false,
      costPerInputToken: 0,
      costPerOutputToken: 0,
      isLocal: false,
      isHealthy: true,
      isQuarantined: false,
      lastHealthCheck: null,
      ...load,
    } as ProviderLoad);
  }
}

/**
 * Record that a request started on a provider.
 */
export function recordRequestStart(providerId: number): void {
  const load = providerLoads.get(providerId);
  if (load) {
    load.activeRequests++;
    load.queueDepth = Math.max(0, load.activeRequests - load.maxConcurrent);
  }
}

/**
 * Record that a request completed on a provider.
 */
export function recordRequestEnd(providerId: number, latencyMs: number, quality: number, success: boolean): void {
  const load = providerLoads.get(providerId);
  if (load) {
    load.activeRequests = Math.max(0, load.activeRequests - 1);
    load.queueDepth = Math.max(0, load.activeRequests - load.maxConcurrent);
    // Exponential moving average
    load.avgResponseTimeMs = load.avgResponseTimeMs * 0.8 + latencyMs * 0.2;
    load.recentAvgQuality = load.recentAvgQuality * 0.8 + quality * 0.2;
    if (!success) load.recentErrorRate = Math.min(1, load.recentErrorRate * 0.9 + 0.1);
    else load.recentErrorRate = load.recentErrorRate * 0.95;
  }
}

// ─── Task Classification (AI-driven) ──────────────────────────────

/**
 * AI classifies the incoming request to determine optimal routing.
 */
async function classifyTask(prompt: string): Promise<TaskClassification> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are a Task Classification Engine. Classify the user's prompt for optimal AI provider routing.
Return JSON:
- "domain": "code"|"creative"|"analysis"|"math"|"general"|"medical"|"legal"|"finance"
- "complexity": "simple"|"moderate"|"complex"|"expert"
- "intent": "question"|"instruction"|"conversation"|"creative"|"debug"|"translate"
- "requiredContext": number (estimated input+output tokens needed)
- "requiresVision": boolean
- "requiresTools": boolean
- "priority": "low"|"normal"|"high"|"critical"
- "estimatedOutputTokens": number`,
        },
        { role: "user", content: prompt.slice(0, 1000) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "task_classification",
          strict: true,
          schema: {
            type: "object",
            properties: {
              domain: { type: "string" },
              complexity: { type: "string" },
              intent: { type: "string" },
              requiredContext: { type: "number" },
              requiresVision: { type: "boolean" },
              requiresTools: { type: "boolean" },
              priority: { type: "string" },
              estimatedOutputTokens: { type: "number" },
            },
            required: ["domain", "complexity", "intent", "requiredContext", "requiresVision", "requiresTools", "priority", "estimatedOutputTokens"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    return content ? JSON.parse(content as string) : getDefaultClassification();
  } catch {
    return getDefaultClassification();
  }
}

function getDefaultClassification(): TaskClassification {
  return {
    domain: "general",
    complexity: "moderate",
    intent: "question",
    requiredContext: 2048,
    requiresVision: false,
    requiresTools: false,
    priority: "normal",
    estimatedOutputTokens: 512,
  };
}

// ─── Resource Assessment ───────────────────────────────────────────

function assessResources(): ResourceFactors {
  const loads = Array.from(providerLoads.values());
  const localProviders = loads.filter(l => l.isLocal);
  const cloudProviders = loads.filter(l => !l.isLocal);

  // Global pressure calculations
  const cpuValues = loads.filter(l => l.cpuPercent !== null).map(l => l.cpuPercent!);
  const ramValues = loads.filter(l => l.ramUsedMb !== null && l.ramTotalMb !== null).map(l => l.ramUsedMb! / l.ramTotalMb!);
  const gpuValues = loads.filter(l => l.gpuUtilPercent !== null).map(l => l.gpuUtilPercent! / 100);

  const globalCpu = cpuValues.length > 0 ? cpuValues.reduce((a, b) => a + b, 0) / cpuValues.length / 100 : 0;
  const globalRam = ramValues.length > 0 ? ramValues.reduce((a, b) => a + b, 0) / ramValues.length : 0;
  const globalGpu = gpuValues.length > 0 ? gpuValues.reduce((a, b) => a + b, 0) / gpuValues.length : 0;

  const localCapacity = localProviders.some(l =>
    l.isHealthy && !l.isQuarantined && l.activeRequests < l.maxConcurrent
  );

  // Estimate remaining budget
  const hourlySpend = cloudProviders.reduce((sum, p) => {
    const avgTokens = 1000; // rough estimate per request
    return sum + p.activeRequests * (p.costPerInputToken + p.costPerOutputToken) * avgTokens;
  }, 0);

  const budgetRemaining = config.costBudgetPerHour
    ? Math.max(0, config.costBudgetPerHour - hourlySpend)
    : Infinity;

  // Peak hour detection (simple: 9am-6pm weekdays)
  const now = new Date();
  const hour = now.getHours();
  const day = now.getDay();
  const peakHour = day >= 1 && day <= 5 && hour >= 9 && hour <= 18;

  let recommendedStrategy = config.defaultStrategy;
  if (globalGpu > 0.9) recommendedStrategy = "cloud_first";
  else if (budgetRemaining < 1) recommendedStrategy = "local_first";
  else if (globalCpu > 0.8 && globalGpu > 0.7) recommendedStrategy = "overflow";

  return {
    globalCpuPressure: globalCpu,
    globalRamPressure: globalRam,
    globalGpuPressure: globalGpu,
    localCapacityAvailable: localCapacity,
    cloudBudgetRemaining: budgetRemaining === Infinity ? -1 : budgetRemaining,
    peakHourDetected: peakHour,
    recommendedStrategy,
  };
}

// ─── Core Distribution Logic ───────────────────────────────────────

/**
 * Score a provider for a specific task. Higher = better match.
 */
function scoreProvider(provider: ProviderLoad, task: TaskClassification, resources: ResourceFactors): number {
  if (!provider.isHealthy || provider.isQuarantined) return -1;
  if (provider.activeRequests >= provider.maxConcurrent) return -0.5;
  if (task.requiresVision && !provider.supportsVision) return -1;
  if (task.requiresTools && !provider.supportsFunctionCalling) return -1;
  if (task.requiredContext > provider.maxContextWindow) return -1;

  let score = 50; // baseline

  // Category match (±20)
  if (provider.strongCategories.includes(task.domain)) score += 20;
  if (provider.weakCategories.includes(task.domain)) score -= 15;

  // Quality (±15)
  score += (provider.recentAvgQuality / 9) * 15;

  // Load (±15) — prefer less loaded
  const loadRatio = provider.activeRequests / Math.max(provider.maxConcurrent, 1);
  score -= loadRatio * 15;

  // Latency (±10)
  if (provider.avgResponseTimeMs < 1000) score += 10;
  else if (provider.avgResponseTimeMs < 3000) score += 5;
  else if (provider.avgResponseTimeMs > 10000) score -= 10;

  // Error rate (±10)
  score -= provider.recentErrorRate * 10;

  // Cost preference (±10)
  if (config.preferLocal && provider.isLocal) score += 8;
  if (provider.costPerInputToken === 0) score += 5;

  // Resource pressure adjustments
  if (provider.isLocal) {
    if (provider.gpuUtilPercent && provider.gpuUtilPercent > config.maxLocalGpuUtilization * 100) score -= 20;
    if (provider.ramUsedMb && provider.ramTotalMb && provider.ramUsedMb / provider.ramTotalMb > config.maxLocalRamUtilization) score -= 15;
  }

  // Complexity matching — complex tasks to powerful models
  if (task.complexity === "expert" && provider.isLocal && provider.tokensPerSec < 10) score -= 10;
  if (task.complexity === "simple" && !provider.isLocal && provider.costPerInputToken > 0) score -= 5; // don't waste cloud on simple tasks

  // Speed bonus for high-throughput providers
  if (provider.tokensPerSec > 50) score += 5;

  // Apply AI-learned weights
  const weights = providerWeights.get(provider.providerId);
  if (weights) {
    score *= weights.weight;
    const catWeight = weights.categoryWeights[task.domain];
    if (catWeight !== undefined) score *= catWeight;
  }

  return score;
}

/**
 * Main distribution function — AI-driven provider selection.
 */
export async function distributeRequest(
  prompt: string,
  options?: {
    strategy?: DistributionStrategy;
    preferredProviderId?: number;
    excludeProviderIds?: number[];
    maxCostPerRequest?: number;
    maxLatencyMs?: number;
  }
): Promise<DistributionDecision> {
  const requestId = `dist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const strategy = options?.strategy || config.defaultStrategy;

  // 1. Classify the task
  const task = await classifyTask(prompt);

  // 2. Assess current resources
  const resources = assessResources();

  // 3. Get available providers
  let candidates = Array.from(providerLoads.values())
    .filter(p => p.isHealthy && !p.isQuarantined);

  if (options?.excludeProviderIds) {
    candidates = candidates.filter(p => !options.excludeProviderIds!.includes(p.providerId));
  }

  if (options?.maxCostPerRequest !== undefined) {
    candidates = candidates.filter(p =>
      p.costPerInputToken * task.requiredContext + p.costPerOutputToken * task.estimatedOutputTokens <= options.maxCostPerRequest!
    );
  }

  if (candidates.length === 0) {
    // Emergency: use any provider
    candidates = Array.from(providerLoads.values()).filter(p => p.isHealthy);
  }

  // 4. Score all candidates
  const scored = candidates.map(p => ({
    provider: p,
    score: scoreProvider(p, task, resources),
  })).filter(s => s.score > 0).sort((a, b) => b.score - a.score);

  // 5. Apply strategy modifiers
  let selected = scored[0]?.provider;
  let fallbacks = scored.slice(1, 4).map(s => s.provider.providerId);

  if (strategy === "fastest") {
    scored.sort((a, b) => a.provider.avgResponseTimeMs - b.provider.avgResponseTimeMs);
    selected = scored[0]?.provider;
  } else if (strategy === "cheapest") {
    scored.sort((a, b) =>
      (a.provider.costPerInputToken + a.provider.costPerOutputToken) -
      (b.provider.costPerInputToken + b.provider.costPerOutputToken)
    );
    selected = scored[0]?.provider;
  } else if (strategy === "highest_quality") {
    scored.sort((a, b) => b.provider.recentAvgQuality - a.provider.recentAvgQuality);
    selected = scored[0]?.provider;
  } else if (strategy === "local_first") {
    const localCandidates = scored.filter(s => s.provider.isLocal);
    if (localCandidates.length > 0) selected = localCandidates[0].provider;
  } else if (strategy === "cloud_first") {
    const cloudCandidates = scored.filter(s => !s.provider.isLocal);
    if (cloudCandidates.length > 0) selected = cloudCandidates[0].provider;
  } else if (strategy === "load_balance") {
    // Weighted random based on available capacity
    const totalCapacity = scored.reduce((sum, s) => sum + Math.max(0, s.provider.maxConcurrent - s.provider.activeRequests), 0);
    let random = Math.random() * totalCapacity;
    for (const s of scored) {
      random -= Math.max(0, s.provider.maxConcurrent - s.provider.activeRequests);
      if (random <= 0) { selected = s.provider; break; }
    }
  }

  // Preferred provider override
  if (options?.preferredProviderId) {
    const preferred = scored.find(s => s.provider.providerId === options.preferredProviderId);
    if (preferred && preferred.score > 0) selected = preferred.provider;
  }

  if (!selected) {
    selected = candidates[0] || Array.from(providerLoads.values())[0];
  }

  const decision: DistributionDecision = {
    requestId,
    selectedProviderId: selected.providerId,
    selectedProviderName: selected.providerName,
    fallbackProviderIds: fallbacks,
    strategy,
    reasoning: `Selected ${selected.providerName} (score: ${scored.find(s => s.provider.providerId === selected!.providerId)?.score.toFixed(1) || "N/A"}) for ${task.domain}/${task.complexity} task. ` +
      `Load: ${selected.activeRequests}/${selected.maxConcurrent}, Quality: ${selected.recentAvgQuality.toFixed(1)}/9, ` +
      `Latency: ${selected.avgResponseTimeMs.toFixed(0)}ms. ` +
      `Strategy: ${strategy}. ${candidates.length} candidates evaluated.`,
    confidence: scored.length > 0 ? Math.min(1, scored[0].score / 100) : 0.3,
    taskClassification: task,
    resourceFactors: resources,
    estimatedLatencyMs: selected.avgResponseTimeMs,
    estimatedCost: selected.costPerInputToken * task.requiredContext + selected.costPerOutputToken * task.estimatedOutputTokens,
    timestamp: new Date(),
  };

  // Track decision
  decisionHistory.push({ decision, outcome: null });
  if (decisionHistory.length > 10000) decisionHistory.splice(0, 5000);

  return decision;
}

/**
 * Record the actual outcome of a distribution decision for learning.
 */
export function recordDistributionOutcome(
  requestId: string,
  outcome: { actualLatencyMs: number; actualQuality: number; actualCost: number; wasSuccessful: boolean }
): void {
  const entry = decisionHistory.find(d => d.decision.requestId === requestId);
  if (entry) {
    entry.outcome = outcome;
  }
}

// ─── AI Rebalancing ────────────────────────────────────────────────

/**
 * AI periodically re-evaluates provider weights based on actual performance.
 */
async function aiRebalance(): Promise<void> {
  const loads = Array.from(providerLoads.values()).filter(l => l.isHealthy);
  if (loads.length < config.minProvidersForDistribution) return;

  // Collect recent outcomes
  const recentDecisions = decisionHistory
    .filter(d => d.outcome !== null)
    .slice(-200);

  if (recentDecisions.length < 10) return; // not enough data

  // Calculate per-provider performance
  const providerPerf: Record<number, { requests: number; avgQuality: number; avgLatency: number; successRate: number; avgCost: number }> = {};

  for (const { decision, outcome } of recentDecisions) {
    if (!outcome) continue;
    const pid = decision.selectedProviderId;
    if (!providerPerf[pid]) {
      providerPerf[pid] = { requests: 0, avgQuality: 0, avgLatency: 0, successRate: 0, avgCost: 0 };
    }
    const p = providerPerf[pid];
    p.requests++;
    p.avgQuality = (p.avgQuality * (p.requests - 1) + outcome.actualQuality) / p.requests;
    p.avgLatency = (p.avgLatency * (p.requests - 1) + outcome.actualLatencyMs) / p.requests;
    p.successRate = (p.successRate * (p.requests - 1) + (outcome.wasSuccessful ? 1 : 0)) / p.requests;
    p.avgCost = (p.avgCost * (p.requests - 1) + outcome.actualCost) / p.requests;
  }

  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are an AI Load Distribution Optimizer. Based on recent performance data, adjust provider routing weights.

Rules:
- Weights are 0.0 to 2.0 (1.0 = normal, >1 = prefer, <1 = deprioritize)
- Increase weight for providers with high quality and low latency
- Decrease weight for providers with high error rates
- Consider cost efficiency (quality per dollar)
- Don't completely zero out any healthy provider (min 0.1)
- Also provide per-category weight adjustments

Return JSON:
- "weights": { "providerId": number (weight) }
- "categoryWeights": { "providerId": { "category": weight } }
- "reasoning": string
- "significantChanges": string[] (notable adjustments made)`,
        },
        {
          role: "user",
          content: `PROVIDER PERFORMANCE (last ${recentDecisions.length} requests):
${JSON.stringify(providerPerf, null, 2)}

CURRENT LOADS:
${JSON.stringify(loads.map(l => ({
  id: l.providerId, name: l.providerName, type: l.providerType,
  active: l.activeRequests, max: l.maxConcurrent,
  gpu: l.gpuUtilPercent, quality: l.recentAvgQuality.toFixed(1),
  latency: l.avgResponseTimeMs.toFixed(0), errors: l.recentErrorRate.toFixed(2),
  local: l.isLocal, strong: l.strongCategories, weak: l.weakCategories,
})), null, 2)}

CURRENT WEIGHTS:
${JSON.stringify(Object.fromEntries(
  Array.from(providerWeights.entries()).map(([k, v]) => [k, { weight: v.weight, categories: v.categoryWeights }])
), null, 2)}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "rebalance_decision",
          strict: true,
          schema: {
            type: "object",
            properties: {
              weights: { type: "object", additionalProperties: { type: "number" } },
              categoryWeights: { type: "object", additionalProperties: { type: "object", additionalProperties: { type: "number" } } },
              reasoning: { type: "string" },
              significantChanges: { type: "array", items: { type: "string" } },
            },
            required: ["weights", "categoryWeights", "reasoning", "significantChanges"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    if (!content) return;

    const parsed = JSON.parse(content as string);

    // Save previous weights
    const previousWeights: Record<number, number> = {};
    for (const [id, w] of providerWeights) previousWeights[id] = w.weight;

    // Apply new weights
    const newWeights: Record<number, number> = {};
    for (const [idStr, weight] of Object.entries(parsed.weights || {})) {
      const id = parseInt(idStr);
      const clampedWeight = Math.max(0.1, Math.min(2.0, weight as number));
      newWeights[id] = clampedWeight;

      providerWeights.set(id, {
        weight: clampedWeight,
        categoryWeights: (parsed.categoryWeights || {})[idStr] || {},
        lastUpdated: new Date(),
        updateReason: parsed.reasoning,
      });
    }

    rebalanceHistory.push({
      timestamp: new Date(),
      previousWeights,
      newWeights,
      reasoning: parsed.reasoning,
      trigger: "periodic_ai_rebalance",
    });

    if (parsed.significantChanges?.length > 0) {
      logger.info("load-distributor", "rebalance.applied",
        `AI rebalanced weights: ${parsed.significantChanges.join("; ")}`);
    }

  } catch (error) {
    logger.error("load-distributor", "rebalance.failed", `AI rebalance failed: ${error}`);
  }
}

// ─── Predictive Scaling ────────────────────────────────────────────

/**
 * AI predicts upcoming load and suggests pre-warming or scaling actions.
 */
export async function predictiveScale(): Promise<{
  predictions: Array<{ hour: number; expectedLoad: string; action: string }>;
  immediateActions: string[];
  reasoning: string;
}> {
  // Collect hourly patterns from decision history
  const hourlyStats: Record<number, { count: number; avgQuality: number; avgLatency: number }> = {};
  for (const { decision } of decisionHistory) {
    const hour = decision.timestamp.getHours();
    if (!hourlyStats[hour]) hourlyStats[hour] = { count: 0, avgQuality: 0, avgLatency: 0 };
    hourlyStats[hour].count++;
  }

  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are a Predictive Load Scaling Engine. Based on historical patterns, predict upcoming load and suggest pre-warming actions.
Return JSON:
- "predictions": [{ "hour": number, "expectedLoad": "low"|"medium"|"high"|"peak", "action": string }]
- "immediateActions": string[] (actions to take right now)
- "reasoning": string`,
        },
        {
          role: "user",
          content: `Current hour: ${new Date().getHours()}
Hourly request counts: ${JSON.stringify(hourlyStats)}
Current providers: ${Array.from(providerLoads.values()).length}
Active requests: ${Array.from(providerLoads.values()).reduce((s, l) => s + l.activeRequests, 0)}`,
        },
      ],
    });

    const content = result.choices[0]?.message?.content;
    return content ? JSON.parse(content as string) : { predictions: [], immediateActions: [], reasoning: "No data" };
  } catch {
    return { predictions: [], immediateActions: [], reasoning: "Prediction failed" };
  }
}

// ─── Daemon Control ────────────────────────────────────────────────

export function startDistributor(customConfig?: Partial<LoadDistributorConfig>): void {
  if (customConfig) config = { ...config, ...customConfig };
  if (rebalanceLoop) clearInterval(rebalanceLoop);

  config.enabled = true;

  logger.info("load-distributor", "started",
    `AI Load Distributor started (strategy: ${config.defaultStrategy}, rebalance: ${config.rebalanceIntervalSec}s)`);

  rebalanceLoop = setInterval(() => {
    if (config.learningEnabled) {
      aiRebalance().catch(err =>
        logger.error("load-distributor", "rebalance.error", `${err}`)
      );
    }
  }, config.rebalanceIntervalSec * 1000);
}

export function stopDistributor(): void {
  if (rebalanceLoop) { clearInterval(rebalanceLoop); rebalanceLoop = null; }
  config.enabled = false;
  logger.info("load-distributor", "stopped", "AI Load Distributor stopped");
}

export function isDistributorRunning(): boolean {
  return config.enabled && rebalanceLoop !== null;
}

export function updateDistributorConfig(updates: Partial<LoadDistributorConfig>): LoadDistributorConfig {
  config = { ...config, ...updates };
  if (updates.rebalanceIntervalSec && rebalanceLoop) { stopDistributor(); startDistributor(); }
  return config;
}

export function getDistributorConfig(): LoadDistributorConfig {
  return { ...config };
}

// ─── Query APIs ────────────────────────────────────────────────────

export function getProviderLoads(): ProviderLoad[] {
  return Array.from(providerLoads.values());
}

export function getProviderWeights(): Array<{ providerId: number; weight: number; categoryWeights: Record<string, number>; lastUpdated: Date; reason: string }> {
  return Array.from(providerWeights.entries()).map(([id, w]) => ({
    providerId: id,
    weight: w.weight,
    categoryWeights: w.categoryWeights,
    lastUpdated: w.lastUpdated,
    reason: w.updateReason,
  }));
}

export function getRebalanceHistory(limit: number = 20): typeof rebalanceHistory {
  return rebalanceHistory.slice(-limit);
}

export function getDistributionHistory(limit: number = 50): typeof decisionHistory {
  return decisionHistory.slice(-limit);
}

export function getDistributorStats(): {
  running: boolean;
  totalDecisions: number;
  totalRebalances: number;
  providersTracked: number;
  avgDecisionQuality: number;
  avgDecisionLatency: number;
  successRate: number;
  strategyDistribution: Record<string, number>;
  categoryDistribution: Record<string, number>;
  localVsCloudRatio: { local: number; cloud: number };
  estimatedCostSaved: number;
} {
  const withOutcomes = decisionHistory.filter(d => d.outcome !== null);
  const avgQuality = withOutcomes.length > 0
    ? withOutcomes.reduce((s, d) => s + (d.outcome?.actualQuality || 0), 0) / withOutcomes.length
    : 0;
  const avgLatency = withOutcomes.length > 0
    ? withOutcomes.reduce((s, d) => s + (d.outcome?.actualLatencyMs || 0), 0) / withOutcomes.length
    : 0;
  const successRate = withOutcomes.length > 0
    ? withOutcomes.filter(d => d.outcome?.wasSuccessful).length / withOutcomes.length
    : 0;

  const strategyDist: Record<string, number> = {};
  const categoryDist: Record<string, number> = {};
  let localCount = 0, cloudCount = 0;

  for (const { decision } of decisionHistory) {
    strategyDist[decision.strategy] = (strategyDist[decision.strategy] || 0) + 1;
    categoryDist[decision.taskClassification.domain] = (categoryDist[decision.taskClassification.domain] || 0) + 1;
    const load = providerLoads.get(decision.selectedProviderId);
    if (load?.isLocal) localCount++; else cloudCount++;
  }

  // Estimate cost saved by routing to local
  const avgCloudCost = 0.002; // rough avg per request
  const estimatedSaved = localCount * avgCloudCost;

  return {
    running: isDistributorRunning(),
    totalDecisions: decisionHistory.length,
    totalRebalances: rebalanceHistory.length,
    providersTracked: providerLoads.size,
    avgDecisionQuality: avgQuality,
    avgDecisionLatency: avgLatency,
    successRate,
    strategyDistribution: strategyDist,
    categoryDistribution: categoryDist,
    localVsCloudRatio: { local: localCount, cloud: cloudCount },
    estimatedCostSaved: estimatedSaved,
  };
}
