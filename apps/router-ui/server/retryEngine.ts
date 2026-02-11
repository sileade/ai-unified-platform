/**
 * AI Neural Router v2.4 — Retry Engine & Fallback Chains
 * 
 * Intelligent retry logic with exponential backoff, jitter, circuit breakers,
 * and configurable fallback chains for automatic provider failover.
 * Features: per-provider retry policies, model fallback chains, automatic
 *           degradation, health-aware routing, retry budgets.
 */

// ============ Types ============

export interface RetryPolicy {
  maxRetries: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
  jitterFactor: number;         // 0-1, randomness added to delay
  retryableErrors: string[];    // error codes/messages to retry
  nonRetryableErrors: string[]; // errors that should NOT be retried
  timeoutMs: number;            // per-attempt timeout
}

export interface FallbackChain {
  id: string;
  name: string;
  description: string;
  steps: FallbackStep[];
  createdAt: Date;
  updatedAt: Date;
  enabled: boolean;
  triggerConditions: string[];  // e.g. ["timeout", "rate_limit", "server_error", "quality_low"]
}

export interface FallbackStep {
  order: number;
  providerId: number | null;    // null = any available
  providerName: string;
  model: string;
  retryPolicy: RetryPolicy;
  conditions: {
    maxLatencyMs?: number;
    minQualityScore?: number;
    maxCostUsd?: number;
  };
}

export interface RetryAttempt {
  attemptNumber: number;
  providerId: number;
  providerName: string;
  model: string;
  startedAt: Date;
  completedAt: Date | null;
  status: "success" | "failed" | "timeout" | "skipped";
  error: string | null;
  latencyMs: number | null;
  delayBeforeMs: number;
}

export interface FallbackExecution {
  id: string;
  chainId: string;
  chainName: string;
  requestId: string;
  trigger: string;
  startedAt: Date;
  completedAt: Date | null;
  status: "running" | "success" | "exhausted";
  attempts: RetryAttempt[];
  finalProviderId: number | null;
  finalProviderName: string | null;
  totalLatencyMs: number;
}

export interface RetryStats {
  totalExecutions: number;
  successRate: number;
  avgRetriesBeforeSuccess: number;
  avgTotalLatencyMs: number;
  mostCommonTrigger: string;
  mostReliableProvider: string;
  chainSuccessRates: Record<string, number>;
}

// ============ Default Policies ============

const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 3,
  initialDelayMs: 500,
  maxDelayMs: 30000,
  backoffMultiplier: 2,
  jitterFactor: 0.25,
  retryableErrors: [
    "ECONNRESET", "ETIMEDOUT", "ECONNREFUSED", "ENOTFOUND",
    "429", "500", "502", "503", "504",
    "rate_limit", "overloaded", "capacity",
  ],
  nonRetryableErrors: [
    "401", "403", "invalid_api_key", "insufficient_quota",
    "content_policy_violation", "invalid_model",
  ],
  timeoutMs: 60000,
};

const AGGRESSIVE_RETRY_POLICY: RetryPolicy = {
  ...DEFAULT_RETRY_POLICY,
  maxRetries: 5,
  initialDelayMs: 200,
  backoffMultiplier: 1.5,
};

const CONSERVATIVE_RETRY_POLICY: RetryPolicy = {
  ...DEFAULT_RETRY_POLICY,
  maxRetries: 2,
  initialDelayMs: 1000,
  backoffMultiplier: 3,
};

// ============ State ============

const fallbackChains = new Map<string, FallbackChain>();
const executionHistory: FallbackExecution[] = [];
const MAX_HISTORY = 500;

// Circuit breaker state per provider
const circuitBreakers = new Map<number, {
  failures: number;
  lastFailure: Date | null;
  state: "closed" | "open" | "half-open";
  openedAt: Date | null;
  cooldownMs: number;
}>();

const CIRCUIT_BREAKER_THRESHOLD = 5;
const CIRCUIT_BREAKER_COOLDOWN = 60000; // 1 min

// ============ Built-in Fallback Chains ============

function initDefaultChains(): void {
  const defaultChain: FallbackChain = {
    id: "default",
    name: "Default Fallback Chain",
    description: "OpenAI → Anthropic → Google → Groq → Local",
    steps: [
      { order: 1, providerId: null, providerName: "openai", model: "gpt-4o-mini", retryPolicy: DEFAULT_RETRY_POLICY, conditions: {} },
      { order: 2, providerId: null, providerName: "anthropic", model: "claude-3-5-haiku-20241022", retryPolicy: DEFAULT_RETRY_POLICY, conditions: {} },
      { order: 3, providerId: null, providerName: "google", model: "gemini-2.0-flash", retryPolicy: DEFAULT_RETRY_POLICY, conditions: {} },
      { order: 4, providerId: null, providerName: "groq", model: "llama-3.1-8b-instant", retryPolicy: AGGRESSIVE_RETRY_POLICY, conditions: {} },
      { order: 5, providerId: null, providerName: "ollama", model: "phi-3-mini", retryPolicy: AGGRESSIVE_RETRY_POLICY, conditions: {} },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
    enabled: true,
    triggerConditions: ["timeout", "rate_limit", "server_error"],
  };

  const cheapChain: FallbackChain = {
    id: "cheap",
    name: "Cost-Optimized Chain",
    description: "Local → Groq → Google Flash → OpenAI Mini",
    steps: [
      { order: 1, providerId: null, providerName: "ollama", model: "phi-3-mini", retryPolicy: AGGRESSIVE_RETRY_POLICY, conditions: { maxCostUsd: 0 } },
      { order: 2, providerId: null, providerName: "groq", model: "llama-3.1-8b-instant", retryPolicy: DEFAULT_RETRY_POLICY, conditions: { maxCostUsd: 0.001 } },
      { order: 3, providerId: null, providerName: "google", model: "gemini-1.5-flash", retryPolicy: DEFAULT_RETRY_POLICY, conditions: { maxCostUsd: 0.005 } },
      { order: 4, providerId: null, providerName: "openai", model: "gpt-4o-mini", retryPolicy: CONSERVATIVE_RETRY_POLICY, conditions: {} },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
    enabled: true,
    triggerConditions: ["timeout", "rate_limit", "server_error", "budget_exceeded"],
  };

  const qualityChain: FallbackChain = {
    id: "quality",
    name: "Quality-First Chain",
    description: "Claude Opus → GPT-4o → Gemini Pro → Claude Sonnet",
    steps: [
      { order: 1, providerId: null, providerName: "anthropic", model: "claude-3-opus-20240229", retryPolicy: DEFAULT_RETRY_POLICY, conditions: { minQualityScore: 8 } },
      { order: 2, providerId: null, providerName: "openai", model: "gpt-4o", retryPolicy: DEFAULT_RETRY_POLICY, conditions: { minQualityScore: 7 } },
      { order: 3, providerId: null, providerName: "google", model: "gemini-2.0-pro", retryPolicy: DEFAULT_RETRY_POLICY, conditions: { minQualityScore: 7 } },
      { order: 4, providerId: null, providerName: "anthropic", model: "claude-3-5-sonnet-20241022", retryPolicy: AGGRESSIVE_RETRY_POLICY, conditions: {} },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
    enabled: true,
    triggerConditions: ["quality_low", "timeout", "server_error"],
  };

  const speedChain: FallbackChain = {
    id: "speed",
    name: "Speed-First Chain",
    description: "Groq → Local → Google Flash → OpenAI Mini",
    steps: [
      { order: 1, providerId: null, providerName: "groq", model: "llama-3.3-70b-versatile", retryPolicy: { ...DEFAULT_RETRY_POLICY, timeoutMs: 10000 }, conditions: { maxLatencyMs: 2000 } },
      { order: 2, providerId: null, providerName: "ollama", model: "phi-3-mini", retryPolicy: AGGRESSIVE_RETRY_POLICY, conditions: { maxLatencyMs: 5000 } },
      { order: 3, providerId: null, providerName: "google", model: "gemini-2.0-flash", retryPolicy: DEFAULT_RETRY_POLICY, conditions: { maxLatencyMs: 10000 } },
      { order: 4, providerId: null, providerName: "openai", model: "gpt-4o-mini", retryPolicy: DEFAULT_RETRY_POLICY, conditions: {} },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
    enabled: true,
    triggerConditions: ["timeout", "slow_response"],
  };

  fallbackChains.set("default", defaultChain);
  fallbackChains.set("cheap", cheapChain);
  fallbackChains.set("quality", qualityChain);
  fallbackChains.set("speed", speedChain);
}

initDefaultChains();

// ============ Core Functions ============

function calculateDelay(policy: RetryPolicy, attempt: number): number {
  const baseDelay = Math.min(
    policy.initialDelayMs * Math.pow(policy.backoffMultiplier, attempt),
    policy.maxDelayMs
  );
  const jitter = baseDelay * policy.jitterFactor * (Math.random() * 2 - 1);
  return Math.max(0, Math.round(baseDelay + jitter));
}

function isRetryable(error: string, policy: RetryPolicy): boolean {
  if (policy.nonRetryableErrors.some(e => error.toLowerCase().includes(e.toLowerCase()))) {
    return false;
  }
  return policy.retryableErrors.some(e => error.toLowerCase().includes(e.toLowerCase()));
}

function getCircuitBreaker(providerId: number) {
  if (!circuitBreakers.has(providerId)) {
    circuitBreakers.set(providerId, {
      failures: 0,
      lastFailure: null,
      state: "closed",
      openedAt: null,
      cooldownMs: CIRCUIT_BREAKER_COOLDOWN,
    });
  }
  return circuitBreakers.get(providerId)!;
}

function isCircuitOpen(providerId: number): boolean {
  const cb = getCircuitBreaker(providerId);
  if (cb.state === "open") {
    if (cb.openedAt && Date.now() - cb.openedAt.getTime() > cb.cooldownMs) {
      cb.state = "half-open";
      return false;
    }
    return true;
  }
  return false;
}

function recordFailure(providerId: number): void {
  const cb = getCircuitBreaker(providerId);
  cb.failures++;
  cb.lastFailure = new Date();
  if (cb.failures >= CIRCUIT_BREAKER_THRESHOLD) {
    cb.state = "open";
    cb.openedAt = new Date();
  }
}

function recordSuccess(providerId: number): void {
  const cb = getCircuitBreaker(providerId);
  cb.failures = 0;
  cb.state = "closed";
  cb.openedAt = null;
}

export async function executeWithRetry<T>(
  fn: () => Promise<T>,
  policy: RetryPolicy = DEFAULT_RETRY_POLICY,
  providerId: number = 0,
): Promise<{ result: T; attempts: number; totalDelayMs: number }> {
  let lastError: Error | null = null;
  let totalDelay = 0;

  for (let attempt = 0; attempt <= policy.maxRetries; attempt++) {
    if (attempt > 0) {
      const delay = calculateDelay(policy, attempt - 1);
      totalDelay += delay;
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    try {
      const result = await Promise.race([
        fn(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("TIMEOUT")), policy.timeoutMs)
        ),
      ]);
      recordSuccess(providerId);
      return { result, attempts: attempt + 1, totalDelayMs: totalDelay };
    } catch (error: any) {
      lastError = error;
      if (!isRetryable(error.message || "", policy)) {
        throw error;
      }
      recordFailure(providerId);
    }
  }

  throw lastError || new Error("Max retries exceeded");
}

export async function executeFallbackChain(
  chainId: string,
  trigger: string,
  requestFn: (providerName: string, model: string) => Promise<any>,
  requestId?: string,
): Promise<{ result: any; execution: FallbackExecution }> {
  const chain = fallbackChains.get(chainId);
  if (!chain || !chain.enabled) {
    throw new Error(`Fallback chain '${chainId}' not found or disabled`);
  }

  const execution: FallbackExecution = {
    id: `exec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    chainId,
    chainName: chain.name,
    requestId: requestId || `req-${Date.now()}`,
    trigger,
    startedAt: new Date(),
    completedAt: null,
    status: "running",
    attempts: [],
    finalProviderId: null,
    finalProviderName: null,
    totalLatencyMs: 0,
  };

  const startTime = Date.now();

  for (const step of chain.steps.sort((a, b) => a.order - b.order)) {
    const providerId = step.providerId || step.order;

    // Skip if circuit breaker is open
    if (isCircuitOpen(providerId)) {
      execution.attempts.push({
        attemptNumber: execution.attempts.length + 1,
        providerId,
        providerName: step.providerName,
        model: step.model,
        startedAt: new Date(),
        completedAt: new Date(),
        status: "skipped",
        error: "Circuit breaker open",
        latencyMs: 0,
        delayBeforeMs: 0,
      });
      continue;
    }

    try {
      const { result, attempts, totalDelayMs } = await executeWithRetry(
        () => requestFn(step.providerName, step.model),
        step.retryPolicy,
        providerId,
      );

      execution.attempts.push({
        attemptNumber: execution.attempts.length + 1,
        providerId,
        providerName: step.providerName,
        model: step.model,
        startedAt: new Date(Date.now() - totalDelayMs),
        completedAt: new Date(),
        status: "success",
        error: null,
        latencyMs: Date.now() - startTime,
        delayBeforeMs: totalDelayMs,
      });

      execution.status = "success";
      execution.completedAt = new Date();
      execution.finalProviderId = providerId;
      execution.finalProviderName = step.providerName;
      execution.totalLatencyMs = Date.now() - startTime;

      executionHistory.unshift(execution);
      if (executionHistory.length > MAX_HISTORY) executionHistory.pop();

      return { result, execution };
    } catch (error: any) {
      execution.attempts.push({
        attemptNumber: execution.attempts.length + 1,
        providerId,
        providerName: step.providerName,
        model: step.model,
        startedAt: new Date(),
        completedAt: new Date(),
        status: "failed",
        error: error.message,
        latencyMs: null,
        delayBeforeMs: 0,
      });
    }
  }

  // All steps exhausted
  execution.status = "exhausted";
  execution.completedAt = new Date();
  execution.totalLatencyMs = Date.now() - startTime;

  executionHistory.unshift(execution);
  if (executionHistory.length > MAX_HISTORY) executionHistory.pop();

  throw new Error(`Fallback chain '${chain.name}' exhausted: all ${chain.steps.length} providers failed`);
}

// ============ Chain Management ============

export function createFallbackChain(chain: Omit<FallbackChain, "id" | "createdAt" | "updatedAt">): FallbackChain {
  const id = `chain-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const fullChain: FallbackChain = {
    ...chain,
    id,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  fallbackChains.set(id, fullChain);
  return fullChain;
}

export function updateFallbackChain(id: string, updates: Partial<FallbackChain>): FallbackChain | null {
  const chain = fallbackChains.get(id);
  if (!chain) return null;
  const updated = { ...chain, ...updates, updatedAt: new Date() };
  fallbackChains.set(id, updated);
  return updated;
}

export function deleteFallbackChain(id: string): boolean {
  return fallbackChains.delete(id);
}

export function listFallbackChains(): FallbackChain[] {
  return Array.from(fallbackChains.values());
}

export function getFallbackChain(id: string): FallbackChain | null {
  return fallbackChains.get(id) || null;
}

// ============ Stats ============

export function getRetryStats(): RetryStats {
  const successful = executionHistory.filter(e => e.status === "success");
  const total = executionHistory.length;

  const triggerCounts = new Map<string, number>();
  const providerSuccessCounts = new Map<string, number>();
  const chainSuccessCounts = new Map<string, { success: number; total: number }>();

  executionHistory.forEach(e => {
    triggerCounts.set(e.trigger, (triggerCounts.get(e.trigger) || 0) + 1);
    
    if (e.finalProviderName) {
      providerSuccessCounts.set(e.finalProviderName, (providerSuccessCounts.get(e.finalProviderName) || 0) + 1);
    }

    if (!chainSuccessCounts.has(e.chainId)) {
      chainSuccessCounts.set(e.chainId, { success: 0, total: 0 });
    }
    const cs = chainSuccessCounts.get(e.chainId)!;
    cs.total++;
    if (e.status === "success") cs.success++;
  });

  const mostCommonTrigger = Array.from(triggerCounts.entries())
    .sort((a, b) => b[1] - a[1])[0]?.[0] || "none";

  const mostReliableProvider = Array.from(providerSuccessCounts.entries())
    .sort((a, b) => b[1] - a[1])[0]?.[0] || "none";

  const chainSuccessRates: Record<string, number> = {};
  chainSuccessCounts.forEach((v, k) => {
    chainSuccessRates[k] = v.total > 0 ? Math.round((v.success / v.total) * 10000) / 100 : 0;
  });

  return {
    totalExecutions: total,
    successRate: total > 0 ? Math.round((successful.length / total) * 10000) / 100 : 0,
    avgRetriesBeforeSuccess: successful.length > 0
      ? Math.round((successful.reduce((sum, e) => sum + e.attempts.length, 0) / successful.length) * 100) / 100
      : 0,
    avgTotalLatencyMs: successful.length > 0
      ? Math.round(successful.reduce((sum, e) => sum + e.totalLatencyMs, 0) / successful.length)
      : 0,
    mostCommonTrigger,
    mostReliableProvider,
    chainSuccessRates,
  };
}

export function getExecutionHistory(limit = 50): FallbackExecution[] {
  return executionHistory.slice(0, limit);
}

export function getCircuitBreakerStates(): Array<{ providerId: number; state: string; failures: number }> {
  return Array.from(circuitBreakers.entries()).map(([id, cb]) => ({
    providerId: id,
    state: cb.state,
    failures: cb.failures,
  }));
}

export function resetCircuitBreaker(providerId: number): boolean {
  const cb = circuitBreakers.get(providerId);
  if (!cb) return false;
  cb.failures = 0;
  cb.state = "closed";
  cb.openedAt = null;
  return true;
}

export { DEFAULT_RETRY_POLICY, AGGRESSIVE_RETRY_POLICY, CONSERVATIVE_RETRY_POLICY };
