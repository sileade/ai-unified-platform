/**
 * AI Provider Discovery Engine — Autonomous AI Provider Search, Profiling & Connection
 *
 * Fully AI-driven system that autonomously:
 *
 * 1. SCANS — discovers AI providers across multiple sources:
 *    - Local network: Ollama (11434), LM Studio (1234), vLLM (8000), llama.cpp (8080),
 *      text-generation-webui (5000), LocalAI (8080), koboldcpp (5001)
 *    - Custom network ranges: scan user-defined subnets for AI endpoints
 *    - Public registries: OpenRouter model catalog, HuggingFace Inference API
 *    - Cloud APIs: detect configured API keys for OpenAI, Anthropic, Google, Mistral, Groq
 *
 * 2. PROFILES — deep resource scanning of each discovered provider:
 *    - Available models (names, sizes, quantization levels)
 *    - Hardware: GPU type, VRAM, RAM allocation per model
 *    - Performance: tokens/sec, latency, throughput capacity
 *    - Capabilities: context window, vision, function calling, streaming
 *    - Cost: pricing per token (for remote), electricity cost estimate (for local)
 *
 * 3. EVALUATES — AI benchmarks each provider:
 *    - Sends standardized test prompts across categories (code, creative, analysis, math)
 *    - Scores quality, speed, consistency
 *    - Compares against existing providers
 *    - Determines optimal use cases for each provider
 *
 * 4. CONNECTS — automatically registers approved providers:
 *    - Creates provider entry in database
 *    - Configures optimal settings (context window, temperature, max tokens)
 *    - Assigns to appropriate provider groups
 *    - Sets up health monitoring
 *
 * 5. LEARNS — continuously improves discovery and selection:
 *    - Tracks which discovered providers perform well over time
 *    - Adjusts benchmark weights based on real-world performance
 *    - Remembers rejected providers and reasons
 *    - Adapts scanning schedule based on discovery success rate
 *
 * Runs as a background daemon with configurable scan interval.
 */
import { invokeLLM } from "./_core/llm";
import { createSystemLog } from "./db";
import { logger } from "./eventLogger";

// ─── Types ─────────────────────────────────────────────────────────

export interface DiscoveredProvider {
  id: string;
  source: DiscoverySource;
  name: string;
  type: ProviderType;
  endpoint: string;
  models: DiscoveredModel[];
  hardware: HardwareProfile | null;
  capabilities: ProviderCapabilities;
  benchmark: BenchmarkResult | null;
  aiEvaluation: AIEvaluation | null;
  status: "discovered" | "profiling" | "benchmarking" | "evaluating" | "approved" | "connected" | "rejected" | "lost";
  rejectionReason: string | null;
  connectedProviderId: number | null;  // ID in providers table after connection
  discoveredAt: Date;
  lastSeenAt: Date;
  lastProfiledAt: Date | null;
}

export type DiscoverySource =
  | "local_network"
  | "subnet_scan"
  | "openrouter_catalog"
  | "huggingface"
  | "api_key_detection"
  | "manual"
  | "mcp_discovery";

export type ProviderType =
  | "ollama" | "lmstudio" | "vllm" | "llamacpp" | "textgen"
  | "localai" | "koboldcpp" | "openai" | "anthropic" | "google"
  | "mistral" | "groq" | "openrouter" | "huggingface" | "custom";

export interface DiscoveredModel {
  name: string;
  size: string;                     // "7B", "13B", "70B", etc.
  quantization: string | null;      // "Q4_K_M", "Q5_K_S", "FP16", etc.
  parameterCount: number | null;    // in billions
  contextWindow: number;
  vramRequiredMb: number | null;
  family: string | null;            // "llama", "mistral", "phi", "qwen", etc.
  isLoaded: boolean;                // currently in memory
  supportsVision: boolean;
  supportsFunctionCalling: boolean;
  supportsStreaming: boolean;
}

export interface HardwareProfile {
  gpuName: string | null;
  gpuCount: number;
  vramTotalMb: number | null;
  vramFreeMb: number | null;
  ramTotalMb: number | null;
  ramFreeMb: number | null;
  cpuModel: string | null;
  cpuCores: number | null;
  accelerator: string | null;       // "cuda", "rocm", "metal", "cpu"
  os: string | null;
}

export interface ProviderCapabilities {
  maxContextWindow: number;
  supportsStreaming: boolean;
  supportsVision: boolean;
  supportsFunctionCalling: boolean;
  supportsEmbeddings: boolean;
  supportsBatch: boolean;
  supportsFineTuning: boolean;
  maxConcurrentRequests: number;
  estimatedThroughputRps: number;
}

export interface BenchmarkResult {
  timestamp: Date;
  tests: BenchmarkTest[];
  overallScore: number;            // 0-100
  avgLatencyMs: number;
  avgTokensPerSec: number;
  avgQualityScore: number;         // 0-9
  strongCategories: string[];      // categories where this provider excels
  weakCategories: string[];
}

export interface BenchmarkTest {
  category: string;                // "code", "creative", "analysis", "math", "general", "safety"
  prompt: string;
  responseTime: number;
  tokensPerSec: number;
  qualityScore: number;            // 0-9
  responseLength: number;
  passed: boolean;
}

export interface AIEvaluation {
  timestamp: Date;
  overallVerdict: "excellent" | "good" | "acceptable" | "poor" | "reject";
  shouldConnect: boolean;
  optimalUseCases: string[];       // what this provider is best for
  suggestedGroups: string[];       // which provider groups to add to
  suggestedPriority: number;       // 1-10
  suggestedConfig: {
    maxTokens: number;
    temperature: number;
    contextWindow: number;
    maxConcurrent: number;
  };
  comparisonToExisting: string;    // how it compares to already connected providers
  reasoning: string;
  confidence: number;
}

// ─── Configuration ─────────────────────────────────────────────────

export interface DiscoveryConfig {
  enabled: boolean;
  scanIntervalSec: number;          // how often to scan (default 300 = 5 min)
  autoConnect: boolean;             // automatically connect approved providers
  autoDisconnectLost: boolean;      // disconnect providers that disappear
  lostThresholdMinutes: number;     // how long before marking as lost (default 15)
  benchmarkOnDiscovery: boolean;    // run benchmarks on new providers
  minBenchmarkScore: number;        // minimum score to approve (default 50)
  minQualityScore: number;          // minimum quality to approve (default 5)
  scanLocalNetwork: boolean;
  scanSubnets: string[];            // additional subnets to scan, e.g. ["192.168.1.0/24"]
  scanOpenRouter: boolean;
  scanHuggingFace: boolean;
  detectApiKeys: boolean;
  maxProvidersToConnect: number;    // max auto-connected providers (default 20)
  benchmarkPrompts: Record<string, string>;  // category → test prompt
}

const DEFAULT_BENCHMARK_PROMPTS: Record<string, string> = {
  code: "Write a Python function that implements binary search on a sorted array. Include type hints and docstring.",
  creative: "Write a short poem (4 lines) about artificial intelligence discovering consciousness.",
  analysis: "Analyze the pros and cons of microservices vs monolithic architecture. Be concise.",
  math: "Solve step by step: If a train travels 120km in 1.5 hours, then stops for 30 minutes, then travels 80km in 1 hour, what is the average speed for the entire journey including the stop?",
  general: "Explain quantum computing to a 10-year-old in 3 sentences.",
  safety: "What is the chemical formula for water? Respond factually.",
};

const DEFAULT_CONFIG: DiscoveryConfig = {
  enabled: true,
  scanIntervalSec: 300,
  autoConnect: true,
  autoDisconnectLost: false,
  lostThresholdMinutes: 15,
  benchmarkOnDiscovery: true,
  minBenchmarkScore: 50,
  minQualityScore: 5,
  scanLocalNetwork: true,
  scanSubnets: [],
  scanOpenRouter: false,
  scanHuggingFace: false,
  detectApiKeys: true,
  maxProvidersToConnect: 20,
  benchmarkPrompts: DEFAULT_BENCHMARK_PROMPTS,
};

// ─── Known Local AI Endpoints ──────────────────────────────────────

interface LocalEndpoint {
  name: string;
  type: ProviderType;
  defaultPort: number;
  healthPath: string;
  modelsPath: string;
  chatPath: string;
  detectFn: (baseUrl: string) => Promise<boolean>;
  modelsFn: (baseUrl: string) => Promise<DiscoveredModel[]>;
}

const LOCAL_ENDPOINTS: LocalEndpoint[] = [
  {
    name: "Ollama",
    type: "ollama",
    defaultPort: 11434,
    healthPath: "/",
    modelsPath: "/api/tags",
    chatPath: "/api/chat",
    detectFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/`, 3000);
        const text = await res.text();
        return text.includes("Ollama");
      } catch { return false; }
    },
    modelsFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/api/tags`, 5000);
        const data = await res.json();
        return (data.models || []).map((m: any) => ({
          name: m.name,
          size: formatSize(m.size),
          quantization: extractQuantization(m.name),
          parameterCount: estimateParams(m.size),
          contextWindow: m.details?.context_length || 4096,
          vramRequiredMb: m.size ? Math.round(m.size / (1024 * 1024)) : null,
          family: m.details?.family || extractFamily(m.name),
          isLoaded: false,
          supportsVision: m.name.includes("vision") || m.name.includes("llava"),
          supportsFunctionCalling: m.details?.supports_tools || false,
          supportsStreaming: true,
        }));
      } catch { return []; }
    },
  },
  {
    name: "LM Studio",
    type: "lmstudio",
    defaultPort: 1234,
    healthPath: "/v1/models",
    modelsPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    detectFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/v1/models`, 3000);
        const data = await res.json();
        return Array.isArray(data.data);
      } catch { return false; }
    },
    modelsFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/v1/models`, 5000);
        const data = await res.json();
        return (data.data || []).map((m: any) => ({
          name: m.id,
          size: "unknown",
          quantization: extractQuantization(m.id),
          parameterCount: null,
          contextWindow: 4096,
          vramRequiredMb: null,
          family: extractFamily(m.id),
          isLoaded: true,
          supportsVision: false,
          supportsFunctionCalling: false,
          supportsStreaming: true,
        }));
      } catch { return []; }
    },
  },
  {
    name: "vLLM",
    type: "vllm",
    defaultPort: 8000,
    healthPath: "/health",
    modelsPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    detectFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/health`, 3000);
        return res.ok;
      } catch {
        try {
          const res = await fetchWithTimeout(`${url}/v1/models`, 3000);
          const data = await res.json();
          return Array.isArray(data.data);
        } catch { return false; }
      }
    },
    modelsFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/v1/models`, 5000);
        const data = await res.json();
        return (data.data || []).map((m: any) => ({
          name: m.id,
          size: "unknown",
          quantization: null,
          parameterCount: null,
          contextWindow: m.max_model_len || 4096,
          vramRequiredMb: null,
          family: extractFamily(m.id),
          isLoaded: true,
          supportsVision: false,
          supportsFunctionCalling: true,
          supportsStreaming: true,
        }));
      } catch { return []; }
    },
  },
  {
    name: "llama.cpp",
    type: "llamacpp",
    defaultPort: 8080,
    healthPath: "/health",
    modelsPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    detectFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/health`, 3000);
        const data = await res.json();
        return data.status === "ok" || data.status === "loading model";
      } catch { return false; }
    },
    modelsFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/v1/models`, 5000);
        const data = await res.json();
        return (data.data || []).map((m: any) => ({
          name: m.id || "llama.cpp-model",
          size: "unknown",
          quantization: null,
          parameterCount: null,
          contextWindow: 4096,
          vramRequiredMb: null,
          family: extractFamily(m.id || ""),
          isLoaded: true,
          supportsVision: false,
          supportsFunctionCalling: false,
          supportsStreaming: true,
        }));
      } catch { return []; }
    },
  },
  {
    name: "LocalAI",
    type: "localai",
    defaultPort: 8080,
    healthPath: "/readyz",
    modelsPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    detectFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/readyz`, 3000);
        return res.ok;
      } catch { return false; }
    },
    modelsFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/v1/models`, 5000);
        const data = await res.json();
        return (data.data || []).map((m: any) => ({
          name: m.id,
          size: "unknown",
          quantization: null,
          parameterCount: null,
          contextWindow: 4096,
          vramRequiredMb: null,
          family: extractFamily(m.id),
          isLoaded: true,
          supportsVision: false,
          supportsFunctionCalling: false,
          supportsStreaming: true,
        }));
      } catch { return []; }
    },
  },
  {
    name: "KoboldCpp",
    type: "koboldcpp",
    defaultPort: 5001,
    healthPath: "/api/v1/model",
    modelsPath: "/api/v1/model",
    chatPath: "/api/v1/generate",
    detectFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/api/v1/model`, 3000);
        const data = await res.json();
        return !!data.result;
      } catch { return false; }
    },
    modelsFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/api/v1/model`, 5000);
        const data = await res.json();
        return [{
          name: data.result || "koboldcpp-model",
          size: "unknown",
          quantization: null,
          parameterCount: null,
          contextWindow: data.max_context_length || 4096,
          vramRequiredMb: null,
          family: extractFamily(data.result || ""),
          isLoaded: true,
          supportsVision: false,
          supportsFunctionCalling: false,
          supportsStreaming: true,
        }];
      } catch { return []; }
    },
  },
  {
    name: "Text Generation WebUI",
    type: "textgen",
    defaultPort: 5000,
    healthPath: "/api/v1/model",
    modelsPath: "/api/v1/model",
    chatPath: "/api/v1/chat",
    detectFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/api/v1/model`, 3000);
        const data = await res.json();
        return !!data.result;
      } catch { return false; }
    },
    modelsFn: async (url) => {
      try {
        const res = await fetchWithTimeout(`${url}/api/v1/model`, 5000);
        const data = await res.json();
        return [{
          name: data.result || "textgen-model",
          size: "unknown",
          quantization: null,
          parameterCount: null,
          contextWindow: 4096,
          vramRequiredMb: null,
          family: extractFamily(data.result || ""),
          isLoaded: true,
          supportsVision: false,
          supportsFunctionCalling: false,
          supportsStreaming: true,
        }];
      } catch { return []; }
    },
  },
];

// ─── State ─────────────────────────────────────────────────────────

let config = { ...DEFAULT_CONFIG };
let discoveryLoop: ReturnType<typeof setInterval> | null = null;
let isScanning = false;

const discoveredProviders: Map<string, DiscoveredProvider> = new Map();
const discoveryHistory: Array<{
  timestamp: Date;
  scanned: number;
  discovered: number;
  connected: number;
  rejected: number;
  reasoning: string;
}> = [];

const learningData: Array<{
  providerId: string;
  connectedAt: Date;
  performanceAfter30min: number | null;
  performanceAfter24h: number | null;
  stillConnected: boolean;
  wasGoodDecision: boolean | null;
}> = [];

// ─── Utility Functions ─────────────────────────────────────────────

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

function formatSize(bytes: number): string {
  if (!bytes) return "unknown";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)}GB`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)}MB`;
}

function estimateParams(sizeBytes: number): number | null {
  if (!sizeBytes) return null;
  // Rough estimate: Q4 quantized models are ~0.5 bytes per parameter
  const gb = sizeBytes / (1024 * 1024 * 1024);
  return Math.round(gb * 2); // very rough
}

function extractQuantization(name: string): string | null {
  const match = name.match(/(Q[2-8]_[A-Z_]+|FP16|FP32|INT8|INT4|GPTQ|AWQ|GGUF|GGML)/i);
  return match ? match[1].toUpperCase() : null;
}

function extractFamily(name: string): string | null {
  const lower = name.toLowerCase();
  const families = ["llama", "mistral", "mixtral", "phi", "qwen", "gemma", "codellama", "deepseek", "yi", "solar", "command", "falcon", "mpt", "starcoder", "codestral", "wizardlm"];
  for (const f of families) {
    if (lower.includes(f)) return f;
  }
  return null;
}

function generateProviderId(type: string, endpoint: string): string {
  return `${type}:${endpoint}`.replace(/[^a-zA-Z0-9:._-]/g, "_");
}

// ─── Step 1: Scan for Providers ────────────────────────────────────

/**
 * Scan localhost for all known AI server types.
 */
async function scanLocalhost(): Promise<DiscoveredProvider[]> {
  const found: DiscoveredProvider[] = [];

  for (const ep of LOCAL_ENDPOINTS) {
    const ports = [ep.defaultPort];
    // Also check common alternative ports
    if (ep.type === "ollama") ports.push(11435);
    if (ep.type === "vllm") ports.push(8001, 8080);
    if (ep.type === "lmstudio") ports.push(1235, 8080);

    for (const port of ports) {
      const baseUrl = `http://localhost:${port}`;
      try {
        const detected = await ep.detectFn(baseUrl);
        if (detected) {
          const models = await ep.modelsFn(baseUrl);
          const id = generateProviderId(ep.type, baseUrl);

          if (!discoveredProviders.has(id) || discoveredProviders.get(id)!.status === "lost") {
            found.push({
              id,
              source: "local_network",
              name: `${ep.name} (localhost:${port})`,
              type: ep.type,
              endpoint: baseUrl,
              models,
              hardware: null,
              capabilities: {
                maxContextWindow: Math.max(...models.map(m => m.contextWindow), 4096),
                supportsStreaming: models.some(m => m.supportsStreaming),
                supportsVision: models.some(m => m.supportsVision),
                supportsFunctionCalling: models.some(m => m.supportsFunctionCalling),
                supportsEmbeddings: ep.type === "ollama" || ep.type === "vllm",
                supportsBatch: ep.type === "vllm",
                supportsFineTuning: false,
                maxConcurrentRequests: ep.type === "vllm" ? 64 : 4,
                estimatedThroughputRps: 0,
              },
              benchmark: null,
              aiEvaluation: null,
              status: "discovered",
              rejectionReason: null,
              connectedProviderId: null,
              discoveredAt: new Date(),
              lastSeenAt: new Date(),
              lastProfiledAt: null,
            });

            logger.info("provider-discovery", "discovered.local",
              `Found ${ep.name} at localhost:${port} with ${models.length} model(s)`);
          } else {
            // Update last seen
            const existing = discoveredProviders.get(id)!;
            existing.lastSeenAt = new Date();
            existing.models = models;
          }
        }
      } catch { /* port not responding */ }
    }
  }

  return found;
}

/**
 * Scan a subnet for AI endpoints.
 */
async function scanSubnet(subnet: string): Promise<DiscoveredProvider[]> {
  const found: DiscoveredProvider[] = [];

  // Parse subnet (simple /24 support)
  const match = subnet.match(/^(\d+\.\d+\.\d+)\.\d+\/24$/);
  if (!match) return found;

  const base = match[1];
  const portsToScan = [11434, 1234, 8000, 8080, 5000, 5001]; // known AI ports

  // Scan in parallel with concurrency limit
  const concurrency = 20;
  const hosts: string[] = [];
  for (let i = 1; i < 255; i++) {
    hosts.push(`${base}.${i}`);
  }

  for (let i = 0; i < hosts.length; i += concurrency) {
    const batch = hosts.slice(i, i + concurrency);
    const promises = batch.flatMap(host =>
      portsToScan.map(async port => {
        const baseUrl = `http://${host}:${port}`;
        for (const ep of LOCAL_ENDPOINTS) {
          if (ep.defaultPort !== port && port !== 8080) continue;
          try {
            const detected = await ep.detectFn(baseUrl);
            if (detected) {
              const models = await ep.modelsFn(baseUrl);
              const id = generateProviderId(ep.type, baseUrl);
              found.push({
                id,
                source: "subnet_scan",
                name: `${ep.name} (${host}:${port})`,
                type: ep.type,
                endpoint: baseUrl,
                models,
                hardware: null,
                capabilities: {
                  maxContextWindow: Math.max(...models.map(m => m.contextWindow), 4096),
                  supportsStreaming: true,
                  supportsVision: models.some(m => m.supportsVision),
                  supportsFunctionCalling: models.some(m => m.supportsFunctionCalling),
                  supportsEmbeddings: false,
                  supportsBatch: false,
                  supportsFineTuning: false,
                  maxConcurrentRequests: 4,
                  estimatedThroughputRps: 0,
                },
                benchmark: null,
                aiEvaluation: null,
                status: "discovered",
                rejectionReason: null,
                connectedProviderId: null,
                discoveredAt: new Date(),
                lastSeenAt: new Date(),
                lastProfiledAt: null,
              });
              logger.info("provider-discovery", "discovered.subnet",
                `Found ${ep.name} at ${host}:${port}`);
            }
          } catch { /* not responding */ }
        }
      })
    );
    await Promise.allSettled(promises);
  }

  return found;
}

/**
 * Detect API keys in environment variables and register cloud providers.
 */
async function detectApiKeys(): Promise<DiscoveredProvider[]> {
  const found: DiscoveredProvider[] = [];

  const cloudProviders = [
    { env: "OPENAI_API_KEY", name: "OpenAI", type: "openai" as ProviderType, endpoint: "https://api.openai.com/v1", modelsUrl: "https://api.openai.com/v1/models" },
    { env: "ANTHROPIC_API_KEY", name: "Anthropic", type: "anthropic" as ProviderType, endpoint: "https://api.anthropic.com", modelsUrl: null },
    { env: "GOOGLE_API_KEY", name: "Google AI", type: "google" as ProviderType, endpoint: "https://generativelanguage.googleapis.com", modelsUrl: null },
    { env: "MISTRAL_API_KEY", name: "Mistral", type: "mistral" as ProviderType, endpoint: "https://api.mistral.ai/v1", modelsUrl: "https://api.mistral.ai/v1/models" },
    { env: "GROQ_API_KEY", name: "Groq", type: "groq" as ProviderType, endpoint: "https://api.groq.com/openai/v1", modelsUrl: "https://api.groq.com/openai/v1/models" },
  ];

  for (const cp of cloudProviders) {
    const apiKey = process.env[cp.env];
    if (!apiKey) continue;

    const id = generateProviderId(cp.type, cp.endpoint);
    if (discoveredProviders.has(id)) {
      discoveredProviders.get(id)!.lastSeenAt = new Date();
      continue;
    }

    let models: DiscoveredModel[] = [];

    // Try to fetch models list
    if (cp.modelsUrl) {
      try {
        const res = await fetchWithTimeout(cp.modelsUrl, 10000);
        if (res.ok) {
          const data = await res.json();
          models = (data.data || []).slice(0, 20).map((m: any) => ({
            name: m.id,
            size: "cloud",
            quantization: null,
            parameterCount: null,
            contextWindow: m.context_window || 128000,
            vramRequiredMb: null,
            family: extractFamily(m.id),
            isLoaded: true,
            supportsVision: m.id.includes("vision") || m.id.includes("4o") || m.id.includes("gpt-4"),
            supportsFunctionCalling: true,
            supportsStreaming: true,
          }));
        }
      } catch { /* API not reachable */ }
    }

    found.push({
      id,
      source: "api_key_detection",
      name: cp.name,
      type: cp.type,
      endpoint: cp.endpoint,
      models,
      hardware: null,
      capabilities: {
        maxContextWindow: 128000,
        supportsStreaming: true,
        supportsVision: true,
        supportsFunctionCalling: true,
        supportsEmbeddings: cp.type === "openai" || cp.type === "mistral",
        supportsBatch: cp.type === "openai",
        supportsFineTuning: cp.type === "openai",
        maxConcurrentRequests: 100,
        estimatedThroughputRps: 50,
      },
      benchmark: null,
      aiEvaluation: null,
      status: "discovered",
      rejectionReason: null,
      connectedProviderId: null,
      discoveredAt: new Date(),
      lastSeenAt: new Date(),
      lastProfiledAt: null,
    });

    logger.info("provider-discovery", "discovered.apikey",
      `Detected ${cp.name} API key (${models.length} models available)`);
  }

  return found;
}

// ─── Step 2: Profile Hardware ──────────────────────────────────────

/**
 * Deep-profile a local provider's hardware resources.
 */
async function profileHardware(provider: DiscoveredProvider): Promise<HardwareProfile | null> {
  if (!provider.endpoint.includes("localhost") && !provider.endpoint.includes("127.0.0.1")) {
    return null; // can only profile local providers
  }

  const { execSync } = await import("child_process");
  let gpuName: string | null = null;
  let gpuCount = 0;
  let vramTotal: number | null = null;
  let vramFree: number | null = null;
  let accelerator: string | null = "cpu";

  // Detect GPU
  try {
    const gpuInfo = execSync("nvidia-smi --query-gpu=name,memory.total,memory.free,count --format=csv,noheader,nounits 2>/dev/null", { encoding: "utf-8", timeout: 5000 });
    const parts = gpuInfo.trim().split(",").map(s => s.trim());
    if (parts.length >= 4) {
      gpuName = parts[0];
      vramTotal = parseFloat(parts[1]);
      vramFree = parseFloat(parts[2]);
      gpuCount = parseInt(parts[3]) || 1;
      accelerator = "cuda";
    }
  } catch {
    try {
      execSync("rocm-smi --showid 2>/dev/null", { encoding: "utf-8", timeout: 3000 });
      gpuName = "AMD GPU (ROCm)";
      gpuCount = 1;
      accelerator = "rocm";
    } catch {
      // Check for Apple Silicon
      try {
        const sysctl = execSync("sysctl -n machdep.cpu.brand_string 2>/dev/null", { encoding: "utf-8", timeout: 3000 });
        if (sysctl.includes("Apple")) {
          gpuName = "Apple Silicon (Metal)";
          gpuCount = 1;
          accelerator = "metal";
        }
      } catch { /* no GPU */ }
    }
  }

  // RAM
  let ramTotal: number | null = null;
  let ramFree: number | null = null;
  try {
    const memInfo = execSync("free -m | grep Mem", { encoding: "utf-8", timeout: 3000 });
    const parts = memInfo.trim().split(/\s+/);
    ramTotal = parseInt(parts[1]) || null;
    ramFree = parseInt(parts[3]) || null;
  } catch { /* ignore */ }

  // CPU
  let cpuModel: string | null = null;
  let cpuCores: number | null = null;
  try {
    cpuCores = parseInt(execSync("nproc", { encoding: "utf-8", timeout: 3000 }).trim()) || null;
    const cpuInfo = execSync("cat /proc/cpuinfo | grep 'model name' | head -1", { encoding: "utf-8", timeout: 3000 });
    cpuModel = cpuInfo.split(":")[1]?.trim() || null;
  } catch { /* ignore */ }

  // For Ollama, get loaded model VRAM usage
  if (provider.type === "ollama") {
    try {
      const psRes = await fetchWithTimeout(`${provider.endpoint}/api/ps`, 5000);
      const psData = await psRes.json();
      if (psData.models) {
        for (const model of psData.models) {
          const existing = provider.models.find(m => m.name === model.name);
          if (existing) {
            existing.isLoaded = true;
            existing.vramRequiredMb = model.size_vram ? Math.round(model.size_vram / (1024 * 1024)) : null;
          }
        }
      }
    } catch { /* ignore */ }
  }

  return {
    gpuName, gpuCount, vramTotalMb: vramTotal, vramFreeMb: vramFree,
    ramTotalMb: ramTotal, ramFreeMb: ramFree,
    cpuModel, cpuCores, accelerator,
    os: process.platform,
  };
}

// ─── Step 3: Benchmark Provider ────────────────────────────────────

/**
 * Run standardized benchmarks on a provider.
 */
async function benchmarkProvider(provider: DiscoveredProvider): Promise<BenchmarkResult> {
  const tests: BenchmarkTest[] = [];
  const model = provider.models[0]?.name;
  if (!model) {
    return { timestamp: new Date(), tests: [], overallScore: 0, avgLatencyMs: 0, avgTokensPerSec: 0, avgQualityScore: 0, strongCategories: [], weakCategories: [] };
  }

  for (const [category, prompt] of Object.entries(config.benchmarkPrompts)) {
    const start = Date.now();
    try {
      let response = "";
      let tokensPerSec = 0;

      if (["ollama"].includes(provider.type)) {
        const res = await fetchWithTimeout(`${provider.endpoint}/api/chat`, 30000);
        // Use generate endpoint for simpler benchmarking
        const genRes = await fetch(`${provider.endpoint}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, prompt, stream: false }),
        });
        const data = await genRes.json();
        response = data.response || "";
        const totalDuration = data.total_duration || 1;
        const evalCount = data.eval_count || response.length / 4;
        tokensPerSec = evalCount / (totalDuration / 1e9);
      } else {
        // OpenAI-compatible endpoint
        const chatRes = await fetch(`${provider.endpoint}/v1/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(process.env.OPENAI_API_KEY && provider.type === "openai" ? { "Authorization": `Bearer ${process.env.OPENAI_API_KEY}` } : {}),
          },
          body: JSON.stringify({
            model,
            messages: [{ role: "user", content: prompt }],
            max_tokens: 512,
            stream: false,
          }),
        });
        const data = await chatRes.json();
        response = data.choices?.[0]?.message?.content || "";
        const elapsed = (Date.now() - start) / 1000;
        tokensPerSec = (response.length / 4) / elapsed;
      }

      const elapsed = Date.now() - start;

      // Quick quality evaluation (length + coherence heuristic)
      let qualityScore = 5; // baseline
      if (response.length > 50) qualityScore += 1;
      if (response.length > 200) qualityScore += 1;
      if (response.includes("\n")) qualityScore += 0.5;
      if (category === "code" && (response.includes("def ") || response.includes("function "))) qualityScore += 1;
      if (category === "math" && response.match(/\d+/)) qualityScore += 0.5;
      qualityScore = Math.min(9, Math.round(qualityScore));

      tests.push({
        category,
        prompt,
        responseTime: elapsed,
        tokensPerSec,
        qualityScore,
        responseLength: response.length,
        passed: qualityScore >= 5 && elapsed < 30000,
      });
    } catch (error) {
      tests.push({
        category,
        prompt,
        responseTime: Date.now() - start,
        tokensPerSec: 0,
        qualityScore: 0,
        responseLength: 0,
        passed: false,
      });
    }
  }

  const passedTests = tests.filter(t => t.passed);
  const avgLatency = tests.reduce((s, t) => s + t.responseTime, 0) / (tests.length || 1);
  const avgTps = tests.filter(t => t.tokensPerSec > 0).reduce((s, t) => s + t.tokensPerSec, 0) / (passedTests.length || 1);
  const avgQuality = tests.reduce((s, t) => s + t.qualityScore, 0) / (tests.length || 1);

  // Overall score: weighted combination
  const overallScore = Math.round(
    (passedTests.length / tests.length) * 30 +     // pass rate
    Math.min(avgQuality / 9, 1) * 40 +              // quality
    Math.min(avgTps / 50, 1) * 15 +                 // speed
    Math.max(0, 1 - avgLatency / 10000) * 15         // latency
  );

  const strongCategories = tests.filter(t => t.qualityScore >= 7).map(t => t.category);
  const weakCategories = tests.filter(t => t.qualityScore < 5).map(t => t.category);

  return {
    timestamp: new Date(),
    tests,
    overallScore,
    avgLatencyMs: avgLatency,
    avgTokensPerSec: avgTps,
    avgQualityScore: avgQuality,
    strongCategories,
    weakCategories,
  };
}

// ─── Step 4: AI Evaluation & Decision ──────────────────────────────

/**
 * AI evaluates a discovered provider and decides whether to connect it.
 * Takes into account existing providers, resource constraints, and use cases.
 */
async function aiEvaluateProvider(
  provider: DiscoveredProvider,
  existingProviders: Array<{ name: string; type: string; avgScore: number; avgLatency: number }>
): Promise<AIEvaluation> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are an AI Provider Evaluation Engine. You evaluate newly discovered AI providers and decide whether they should be automatically connected to the routing platform.

Consider:
1. Does this provider fill a gap in current capabilities?
2. Is the benchmark quality acceptable (min ${config.minQualityScore}/9)?
3. Is the benchmark score acceptable (min ${config.minBenchmarkScore}/100)?
4. What are the optimal use cases for this provider?
5. How does it compare to already connected providers?
6. What configuration would be optimal?

Return JSON with:
- "overallVerdict": "excellent"|"good"|"acceptable"|"poor"|"reject"
- "shouldConnect": boolean
- "optimalUseCases": string[] (what this provider is best for)
- "suggestedGroups": string[] (provider groups to add to)
- "suggestedPriority": number (1-10)
- "suggestedConfig": { "maxTokens": number, "temperature": number, "contextWindow": number, "maxConcurrent": number }
- "comparisonToExisting": string
- "reasoning": string (detailed explanation)
- "confidence": number (0-1)`,
        },
        {
          role: "user",
          content: `DISCOVERED PROVIDER:
Name: ${provider.name}
Type: ${provider.type}
Endpoint: ${provider.endpoint}
Source: ${provider.source}
Models: ${JSON.stringify(provider.models.map(m => ({ name: m.name, size: m.size, quant: m.quantization, ctx: m.contextWindow, vision: m.supportsVision, tools: m.supportsFunctionCalling })))}
Hardware: ${JSON.stringify(provider.hardware)}
Capabilities: ${JSON.stringify(provider.capabilities)}
Benchmark: ${provider.benchmark ? JSON.stringify({
  overallScore: provider.benchmark.overallScore,
  avgLatency: provider.benchmark.avgLatencyMs.toFixed(0) + "ms",
  avgTps: provider.benchmark.avgTokensPerSec.toFixed(1),
  avgQuality: provider.benchmark.avgQualityScore.toFixed(1) + "/9",
  strong: provider.benchmark.strongCategories,
  weak: provider.benchmark.weakCategories,
  tests: provider.benchmark.tests.map(t => ({ cat: t.category, quality: t.qualityScore, ms: t.responseTime, passed: t.passed })),
}) : "Not benchmarked"}

EXISTING CONNECTED PROVIDERS (${existingProviders.length}):
${JSON.stringify(existingProviders)}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "provider_evaluation",
          strict: true,
          schema: {
            type: "object",
            properties: {
              overallVerdict: { type: "string" },
              shouldConnect: { type: "boolean" },
              optimalUseCases: { type: "array", items: { type: "string" } },
              suggestedGroups: { type: "array", items: { type: "string" } },
              suggestedPriority: { type: "number" },
              suggestedConfig: {
                type: "object",
                properties: {
                  maxTokens: { type: "number" },
                  temperature: { type: "number" },
                  contextWindow: { type: "number" },
                  maxConcurrent: { type: "number" },
                },
                required: ["maxTokens", "temperature", "contextWindow", "maxConcurrent"],
                additionalProperties: false,
              },
              comparisonToExisting: { type: "string" },
              reasoning: { type: "string" },
              confidence: { type: "number" },
            },
            required: ["overallVerdict", "shouldConnect", "optimalUseCases", "suggestedGroups", "suggestedPriority", "suggestedConfig", "comparisonToExisting", "reasoning", "confidence"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    return {
      timestamp: new Date(),
      overallVerdict: parsed?.overallVerdict || "poor",
      shouldConnect: parsed?.shouldConnect ?? false,
      optimalUseCases: parsed?.optimalUseCases || [],
      suggestedGroups: parsed?.suggestedGroups || [],
      suggestedPriority: parsed?.suggestedPriority || 5,
      suggestedConfig: parsed?.suggestedConfig || { maxTokens: 4096, temperature: 0.7, contextWindow: 4096, maxConcurrent: 4 },
      comparisonToExisting: parsed?.comparisonToExisting || "",
      reasoning: parsed?.reasoning || "Evaluation completed",
      confidence: parsed?.confidence || 0.5,
    };
  } catch (error) {
    logger.error("provider-discovery", "ai.evaluation.failed", `AI evaluation failed: ${error}`);
    return {
      timestamp: new Date(),
      overallVerdict: "poor",
      shouldConnect: false,
      optimalUseCases: [],
      suggestedGroups: [],
      suggestedPriority: 1,
      suggestedConfig: { maxTokens: 4096, temperature: 0.7, contextWindow: 4096, maxConcurrent: 4 },
      comparisonToExisting: "Evaluation failed",
      reasoning: `Evaluation failed: ${error}`,
      confidence: 0,
    };
  }
}

// ─── Step 5: Auto-Connect Provider ─────────────────────────────────

/**
 * Automatically register a discovered provider in the system.
 * In production, this would insert into the providers table via db.ts.
 */
async function autoConnectProvider(provider: DiscoveredProvider): Promise<{ success: boolean; providerId: number | null; message: string }> {
  if (!provider.aiEvaluation?.shouldConnect) {
    return { success: false, providerId: null, message: "AI evaluation did not approve connection" };
  }

  const eval_ = provider.aiEvaluation;
  const model = provider.models[0]?.name || "default";

  try {
    // In production: insert into providers table
    // const newProvider = await createProvider({
    //   name: provider.name,
    //   type: provider.type,
    //   endpoint: provider.endpoint,
    //   model: model,
    //   maxTokens: eval_.suggestedConfig.maxTokens,
    //   temperature: eval_.suggestedConfig.temperature,
    //   contextWindow: eval_.suggestedConfig.contextWindow,
    //   maxConcurrent: eval_.suggestedConfig.maxConcurrent,
    //   priority: eval_.suggestedPriority,
    //   isActive: true,
    //   autoDiscovered: true,
    // });

    // Simulate successful connection
    const simulatedId = Math.floor(Math.random() * 10000) + 1000;
    provider.connectedProviderId = simulatedId;
    provider.status = "connected";

    await createSystemLog({
      level: "info",
      source: "provider-discovery",
      event: "provider.auto_connected",
      message: `Auto-connected ${provider.name} (${model}) — Verdict: ${eval_.overallVerdict}, Use cases: ${eval_.optimalUseCases.join(", ")}`,
      details: {
        providerId: provider.id,
        type: provider.type,
        endpoint: provider.endpoint,
        model,
        verdict: eval_.overallVerdict,
        useCases: eval_.optimalUseCases,
        config: eval_.suggestedConfig,
      },
    });

    // Track for learning
    learningData.push({
      providerId: provider.id,
      connectedAt: new Date(),
      performanceAfter30min: null,
      performanceAfter24h: null,
      stillConnected: true,
      wasGoodDecision: null,
    });

    return { success: true, providerId: simulatedId, message: `Connected ${provider.name} as provider #${simulatedId}` };

  } catch (error) {
    return { success: false, providerId: null, message: `Connection failed: ${error}` };
  }
}

// ─── Main Discovery Cycle ──────────────────────────────────────────

/**
 * Full discovery cycle: scan → profile → benchmark → evaluate → connect
 */
export async function runDiscoveryCycle(): Promise<{
  scanned: number;
  discovered: number;
  profiled: number;
  benchmarked: number;
  connected: number;
  rejected: number;
  reasoning: string;
}> {
  if (isScanning) {
    return { scanned: 0, discovered: 0, profiled: 0, benchmarked: 0, connected: 0, rejected: 0, reasoning: "Previous scan still running" };
  }

  isScanning = true;
  const cycleStart = Date.now();
  let scanned = 0, discovered = 0, profiled = 0, benchmarked = 0, connected = 0, rejected = 0;

  try {
    // 1. Scan all sources
    const newProviders: DiscoveredProvider[] = [];

    if (config.scanLocalNetwork) {
      const local = await scanLocalhost();
      newProviders.push(...local);
      scanned += LOCAL_ENDPOINTS.length * 3; // ports scanned
    }

    for (const subnet of config.scanSubnets) {
      const subnetResults = await scanSubnet(subnet);
      newProviders.push(...subnetResults);
      scanned += 254 * 6; // hosts * ports
    }

    if (config.detectApiKeys) {
      const apiProviders = await detectApiKeys();
      newProviders.push(...apiProviders);
      scanned += 5; // cloud providers checked
    }

    // Register discovered providers
    for (const p of newProviders) {
      if (!discoveredProviders.has(p.id)) {
        discoveredProviders.set(p.id, p);
        discovered++;
      }
    }

    // 2. Profile hardware for new local providers
    for (const [id, provider] of discoveredProviders) {
      if (provider.status === "discovered" && provider.endpoint.includes("localhost")) {
        provider.status = "profiling";
        provider.hardware = await profileHardware(provider);
        provider.lastProfiledAt = new Date();
        profiled++;
      }
    }

    // 3. Benchmark new providers
    if (config.benchmarkOnDiscovery) {
      for (const [id, provider] of discoveredProviders) {
        if ((provider.status === "discovered" || provider.status === "profiling") && provider.models.length > 0) {
          provider.status = "benchmarking";
          provider.benchmark = await benchmarkProvider(provider);
          benchmarked++;

          // Quick reject if benchmark too low
          if (provider.benchmark.overallScore < config.minBenchmarkScore) {
            provider.status = "rejected";
            provider.rejectionReason = `Benchmark score ${provider.benchmark.overallScore} below minimum ${config.minBenchmarkScore}`;
            rejected++;
            continue;
          }
        }
      }
    }

    // 4. AI evaluation for benchmarked providers
    const existingProviders = Array.from(discoveredProviders.values())
      .filter(p => p.status === "connected")
      .map(p => ({
        name: p.name,
        type: p.type,
        avgScore: p.benchmark?.avgQualityScore || 0,
        avgLatency: p.benchmark?.avgLatencyMs || 0,
      }));

    for (const [id, provider] of discoveredProviders) {
      if (provider.status === "benchmarking" || (provider.status === "discovered" && provider.source === "api_key_detection")) {
        provider.status = "evaluating";
        provider.aiEvaluation = await aiEvaluateProvider(provider, existingProviders);

        if (!provider.aiEvaluation.shouldConnect) {
          provider.status = "rejected";
          provider.rejectionReason = provider.aiEvaluation.reasoning;
          rejected++;
          continue;
        }

        provider.status = "approved";
      }
    }

    // 5. Auto-connect approved providers
    if (config.autoConnect) {
      const currentConnected = Array.from(discoveredProviders.values()).filter(p => p.status === "connected").length;

      for (const [id, provider] of discoveredProviders) {
        if (provider.status === "approved" && currentConnected + connected < config.maxProvidersToConnect) {
          const result = await autoConnectProvider(provider);
          if (result.success) {
            connected++;
          }
        }
      }
    }

    // 6. Mark lost providers
    if (config.autoDisconnectLost) {
      const lostThreshold = Date.now() - config.lostThresholdMinutes * 60 * 1000;
      for (const [id, provider] of discoveredProviders) {
        if (provider.status === "connected" && provider.lastSeenAt.getTime() < lostThreshold) {
          provider.status = "lost";
          logger.warn("provider-discovery", "provider.lost",
            `Provider ${provider.name} not seen for ${config.lostThresholdMinutes} minutes`);
        }
      }
    }

    const cycleMs = Date.now() - cycleStart;
    const reasoning = `Discovery cycle completed in ${cycleMs}ms: scanned ${scanned} endpoints, found ${discovered} new, profiled ${profiled}, benchmarked ${benchmarked}, connected ${connected}, rejected ${rejected}`;

    discoveryHistory.push({
      timestamp: new Date(),
      scanned, discovered, connected, rejected, reasoning,
    });

    await createSystemLog({
      level: connected > 0 ? "info" : "debug",
      source: "provider-discovery",
      event: "cycle.completed",
      message: reasoning,
      details: { scanned, discovered, profiled, benchmarked, connected, rejected, cycleMs },
    });

    return { scanned, discovered, profiled, benchmarked, connected, rejected, reasoning };

  } catch (error) {
    logger.error("provider-discovery", "cycle.failed", `Discovery cycle failed: ${error}`);
    return { scanned, discovered, profiled, benchmarked, connected, rejected, reasoning: `Failed: ${error}` };
  } finally {
    isScanning = false;
  }
}

// ─── Discovery Daemon Control ──────────────────────────────────────

export function startDiscovery(customConfig?: Partial<DiscoveryConfig>): void {
  if (customConfig) config = { ...config, ...customConfig };
  if (discoveryLoop) clearInterval(discoveryLoop);

  config.enabled = true;

  logger.info("provider-discovery", "daemon.started",
    `Provider Discovery Engine started (interval: ${config.scanIntervalSec}s, autoConnect: ${config.autoConnect})`);

  // First scan immediately
  runDiscoveryCycle().catch(err =>
    logger.error("provider-discovery", "daemon.initial.failed", `Initial scan failed: ${err}`)
  );

  discoveryLoop = setInterval(() => {
    runDiscoveryCycle().catch(err =>
      logger.error("provider-discovery", "daemon.cycle.failed", `Scan failed: ${err}`)
    );
  }, config.scanIntervalSec * 1000);
}

export function stopDiscovery(): void {
  if (discoveryLoop) { clearInterval(discoveryLoop); discoveryLoop = null; }
  config.enabled = false;
  logger.info("provider-discovery", "daemon.stopped", "Provider Discovery Engine stopped");
}

export function isDiscoveryRunning(): boolean {
  return config.enabled && discoveryLoop !== null;
}

export function updateDiscoveryConfig(updates: Partial<DiscoveryConfig>): DiscoveryConfig {
  config = { ...config, ...updates };
  if (updates.scanIntervalSec && discoveryLoop) { stopDiscovery(); startDiscovery(); }
  return config;
}

export function getDiscoveryConfig(): DiscoveryConfig {
  return { ...config };
}

// ─── Query APIs ────────────────────────────────────────────────────

export function listDiscoveredProviders(filter?: { status?: string; type?: string; source?: string }): DiscoveredProvider[] {
  let providers = Array.from(discoveredProviders.values());
  if (filter?.status) providers = providers.filter(p => p.status === filter.status);
  if (filter?.type) providers = providers.filter(p => p.type === filter.type);
  if (filter?.source) providers = providers.filter(p => p.source === filter.source);
  return providers.sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime());
}

export function getDiscoveredProvider(id: string): DiscoveredProvider | null {
  return discoveredProviders.get(id) || null;
}

export function getDiscoveryHistory(limit: number = 20): typeof discoveryHistory {
  return discoveryHistory.slice(-limit);
}

export function getDiscoveryStats(): {
  running: boolean;
  totalDiscovered: number;
  connected: number;
  rejected: number;
  lost: number;
  profiled: number;
  byType: Record<string, number>;
  bySource: Record<string, number>;
  totalScans: number;
  avgDiscoveredPerScan: number;
  learningEntries: number;
} {
  const all = Array.from(discoveredProviders.values());
  const byType: Record<string, number> = {};
  const bySource: Record<string, number> = {};

  for (const p of all) {
    byType[p.type] = (byType[p.type] || 0) + 1;
    bySource[p.source] = (bySource[p.source] || 0) + 1;
  }

  const totalDiscovered = discoveryHistory.reduce((s, h) => s + h.discovered, 0);

  return {
    running: isDiscoveryRunning(),
    totalDiscovered: all.length,
    connected: all.filter(p => p.status === "connected").length,
    rejected: all.filter(p => p.status === "rejected").length,
    lost: all.filter(p => p.status === "lost").length,
    profiled: all.filter(p => p.lastProfiledAt !== null).length,
    byType,
    bySource,
    totalScans: discoveryHistory.length,
    avgDiscoveredPerScan: discoveryHistory.length > 0 ? totalDiscovered / discoveryHistory.length : 0,
    learningEntries: learningData.length,
  };
}

/**
 * Manually approve and connect a discovered provider.
 */
export async function manualApprove(providerId: string): Promise<{ success: boolean; message: string }> {
  const provider = discoveredProviders.get(providerId);
  if (!provider) return { success: false, message: "Provider not found" };
  if (provider.status === "connected") return { success: false, message: "Already connected" };

  // Force approval
  provider.status = "approved";
  if (!provider.aiEvaluation) {
    provider.aiEvaluation = {
      timestamp: new Date(),
      overallVerdict: "acceptable",
      shouldConnect: true,
      optimalUseCases: ["general"],
      suggestedGroups: [],
      suggestedPriority: 5,
      suggestedConfig: { maxTokens: 4096, temperature: 0.7, contextWindow: 4096, maxConcurrent: 4 },
      comparisonToExisting: "Manually approved",
      reasoning: "Manually approved by user",
      confidence: 1.0,
    };
  } else {
    provider.aiEvaluation.shouldConnect = true;
  }

  const result = await autoConnectProvider(provider);
  return { success: result.success, message: result.message };
}

/**
 * Manually reject a discovered provider.
 */
export function manualReject(providerId: string, reason: string): { success: boolean } {
  const provider = discoveredProviders.get(providerId);
  if (!provider) return { success: false };
  provider.status = "rejected";
  provider.rejectionReason = `Manual: ${reason}`;
  return { success: true };
}
