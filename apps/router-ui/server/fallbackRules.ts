/**
 * Fallback Rules Engine — "Dumb" Mode for All AI Modules
 * 
 * When no LLM is configured or available, all AI-powered modules
 * fall back to deterministic rule-based logic. This ensures the
 * platform works out of the box without any external AI dependency.
 * 
 * Covers fallback logic for:
 * - Router Engine (provider selection)
 * - Signal Engine (signal extraction)
 * - HaluGuard (hallucination detection)
 * - Decision Engine (provider management)
 * - Quality Evaluator (response scoring)
 * - AI Analyzer (request analysis)
 * - Resource Intelligence (optimization decisions)
 * - Query Optimizer (prompt compression)
 * - Load Distributor (weight calculation)
 * - Provider Discovery (evaluation)
 * - Memory Engine (summarization)
 * - Multi-Channel Orchestrator (aggregation)
 */

// ============================================================
// Types
// ============================================================

export interface FallbackConfig {
  enabled: boolean;
  autoDetect: boolean;  // auto-switch to fallback when LLM unavailable
  logFallbackUsage: boolean;
  rules: {
    routing: RoutingRules;
    quality: QualityRules;
    hallucination: HallucinationRules;
    resource: ResourceRules;
    discovery: DiscoveryRules;
    loadDistribution: LoadDistributionRules;
    queryOptimization: QueryOptimizationRules;
    memory: MemoryRules;
    orchestration: OrchestrationRules;
  };
}

export interface RoutingRules {
  strategy: 'round-robin' | 'lowest-latency' | 'lowest-cost' | 'highest-score' | 'weighted-random';
  weights: Record<string, number>;  // providerId -> weight
  categoryPreferences: Record<string, string[]>;  // category -> preferred providerIds
  maxLatencyMs: number;
  maxCostPerToken: number;
  fallbackProviderId: string | null;
}

export interface QualityRules {
  minResponseLength: number;
  maxResponseLength: number;
  requiredKeywords: string[];
  bannedKeywords: string[];
  minWordCount: number;
  languageCheck: boolean;
  repetitionThreshold: number;  // max % of repeated n-grams
  defaultScore: number;  // 0-9 score when can't evaluate
}

export interface HallucinationRules {
  checkContradictions: boolean;
  checkNumericClaims: boolean;
  checkDateClaims: boolean;
  suspiciousPatterns: string[];  // regex patterns that indicate hallucination
  confidenceThreshold: number;  // 0-1
  maxClaimsWithoutEvidence: number;
}

export interface ResourceRules {
  cpuThresholdHigh: number;    // % — trigger optimization above this
  cpuThresholdCritical: number;
  memoryThresholdHigh: number;
  memoryThresholdCritical: number;
  gpuThresholdHigh: number;
  gpuThresholdCritical: number;
  actions: ResourceAction[];
}

export interface ResourceAction {
  trigger: 'cpu_high' | 'cpu_critical' | 'memory_high' | 'memory_critical' | 'gpu_high' | 'gpu_critical';
  action: 'switch_to_smaller_model' | 'enable_batching' | 'reduce_context' | 'offload_to_cloud' | 'pause_non_critical' | 'alert';
  priority: number;
}

export interface DiscoveryRules {
  autoConnect: boolean;
  minBenchmarkScore: number;  // 0-100
  requiredCapabilities: string[];
  maxLatencyMs: number;
  preferLocal: boolean;
  blacklistedModels: string[];
  whitelistedModels: string[];
}

export interface LoadDistributionRules {
  strategy: 'round-robin' | 'least-connections' | 'weighted' | 'latency-based' | 'cost-based';
  healthCheckInterval: number;  // seconds
  unhealthyThreshold: number;   // consecutive failures
  rebalanceInterval: number;    // seconds
  maxLoadPerProvider: number;   // concurrent requests
  stickySession: boolean;
}

export interface QueryOptimizationRules {
  enableCache: boolean;
  cacheTtlMs: number;
  exactMatchOnly: boolean;  // no semantic matching without LLM
  maxPromptTokens: number;
  truncateStrategy: 'head' | 'tail' | 'middle';
  removeSystemPromptDuplicates: boolean;
  collapseWhitespace: boolean;
  removeComments: boolean;
}

export interface MemoryRules {
  maxThreadLength: number;
  summaryStrategy: 'first-last' | 'keywords' | 'truncate';
  keywordExtractionMethod: 'tf-idf' | 'frequency' | 'none';
  maxKeywordsPerRequest: number;
  threadTimeoutMs: number;
}

export interface OrchestrationRules {
  raceMinResponses: number;
  raceTimeoutMs: number;
  consensusThreshold: number;  // % agreement needed
  mergeStrategy: 'longest' | 'first' | 'concatenate';
  validationMethod: 'length-check' | 'keyword-match' | 'none';
}

// ============================================================
// Fallback Status
// ============================================================

interface FallbackStatus {
  active: boolean;
  reason: 'no_llm_configured' | 'llm_unavailable' | 'manual' | 'cost_limit' | null;
  activeSince: Date | null;
  totalFallbackRequests: number;
  modulesFallback: Record<string, boolean>;
  lastLlmCheck: Date | null;
  llmAvailable: boolean;
}

// ============================================================
// Default Configuration
// ============================================================

const DEFAULT_CONFIG: FallbackConfig = {
  enabled: true,
  autoDetect: true,
  logFallbackUsage: true,
  rules: {
    routing: {
      strategy: 'lowest-latency',
      weights: {},
      categoryPreferences: {
        'code': [],
        'creative': [],
        'analysis': [],
        'translation': [],
        'general': [],
      },
      maxLatencyMs: 30000,
      maxCostPerToken: 0.001,
      fallbackProviderId: null,
    },
    quality: {
      minResponseLength: 10,
      maxResponseLength: 100000,
      requiredKeywords: [],
      bannedKeywords: [],
      minWordCount: 3,
      languageCheck: false,
      repetitionThreshold: 0.4,
      defaultScore: 5,
    },
    hallucination: {
      checkContradictions: true,
      checkNumericClaims: true,
      checkDateClaims: true,
      suspiciousPatterns: [
        'as an ai',
        'i cannot verify',
        'i made that up',
        'hypothetically speaking',
        'i\'m not sure but',
      ],
      confidenceThreshold: 0.5,
      maxClaimsWithoutEvidence: 5,
    },
    resource: {
      cpuThresholdHigh: 80,
      cpuThresholdCritical: 95,
      memoryThresholdHigh: 85,
      memoryThresholdCritical: 95,
      gpuThresholdHigh: 85,
      gpuThresholdCritical: 95,
      actions: [
        { trigger: 'cpu_critical', action: 'pause_non_critical', priority: 1 },
        { trigger: 'cpu_critical', action: 'switch_to_smaller_model', priority: 2 },
        { trigger: 'memory_critical', action: 'reduce_context', priority: 1 },
        { trigger: 'memory_critical', action: 'offload_to_cloud', priority: 2 },
        { trigger: 'gpu_critical', action: 'switch_to_smaller_model', priority: 1 },
        { trigger: 'cpu_high', action: 'enable_batching', priority: 3 },
        { trigger: 'memory_high', action: 'reduce_context', priority: 3 },
        { trigger: 'gpu_high', action: 'enable_batching', priority: 3 },
      ],
    },
    discovery: {
      autoConnect: true,
      minBenchmarkScore: 30,
      requiredCapabilities: [],
      maxLatencyMs: 10000,
      preferLocal: true,
      blacklistedModels: [],
      whitelistedModels: [],
    },
    loadDistribution: {
      strategy: 'least-connections',
      healthCheckInterval: 30,
      unhealthyThreshold: 3,
      rebalanceInterval: 60,
      maxLoadPerProvider: 50,
      stickySession: false,
    },
    queryOptimization: {
      enableCache: true,
      cacheTtlMs: 300000,  // 5 minutes
      exactMatchOnly: true,  // no semantic matching without LLM
      maxPromptTokens: 8000,
      truncateStrategy: 'tail',
      removeSystemPromptDuplicates: true,
      collapseWhitespace: true,
      removeComments: true,
    },
    memory: {
      maxThreadLength: 20,
      summaryStrategy: 'first-last',
      keywordExtractionMethod: 'frequency',
      maxKeywordsPerRequest: 10,
      threadTimeoutMs: 1800000,  // 30 minutes
    },
    orchestration: {
      raceMinResponses: 1,
      raceTimeoutMs: 15000,
      consensusThreshold: 66,
      mergeStrategy: 'longest',
      validationMethod: 'length-check',
    },
  },
};

// ============================================================
// Fallback Rules Engine
// ============================================================

export class FallbackRulesEngine {
  private config: FallbackConfig;
  private status: FallbackStatus;
  private llmCheckInterval: ReturnType<typeof setInterval> | null = null;
  private providerStats: Map<string, ProviderStats> = new Map();
  private requestCounter: number = 0;
  private fallbackLog: FallbackLogEntry[] = [];

  constructor(config?: Partial<FallbackConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.status = {
      active: false,
      reason: null,
      activeSince: null,
      totalFallbackRequests: 0,
      modulesFallback: {},
      lastLlmCheck: null,
      llmAvailable: false,
    };
  }

  // ----------------------------------------------------------
  // Lifecycle
  // ----------------------------------------------------------

  async start(checkLlmFn?: () => Promise<boolean>): Promise<void> {
    if (this.config.autoDetect && checkLlmFn) {
      const available = await checkLlmFn();
      this.status.llmAvailable = available;
      this.status.lastLlmCheck = new Date();

      if (!available) {
        this.activate('no_llm_configured');
      }

      // Periodic LLM availability check
      this.llmCheckInterval = setInterval(async () => {
        try {
          const isAvailable = await checkLlmFn();
          this.status.llmAvailable = isAvailable;
          this.status.lastLlmCheck = new Date();

          if (isAvailable && this.status.active && this.status.reason !== 'manual') {
            this.deactivate();
          } else if (!isAvailable && !this.status.active) {
            this.activate('llm_unavailable');
          }
        } catch {
          if (!this.status.active) {
            this.activate('llm_unavailable');
          }
        }
      }, 30000);  // check every 30s
    }
  }

  stop(): void {
    if (this.llmCheckInterval) {
      clearInterval(this.llmCheckInterval);
      this.llmCheckInterval = null;
    }
  }

  activate(reason: FallbackStatus['reason']): void {
    this.status.active = true;
    this.status.reason = reason;
    this.status.activeSince = new Date();
    this.log('system', 'fallback_activated', { reason });
  }

  deactivate(): void {
    this.log('system', 'fallback_deactivated', {
      wasActive: this.status.activeSince,
      totalRequests: this.status.totalFallbackRequests,
    });
    this.status.active = false;
    this.status.reason = null;
    this.status.activeSince = null;
  }

  isActive(): boolean {
    return this.status.active;
  }

  getStatus(): FallbackStatus {
    return { ...this.status };
  }

  getConfig(): FallbackConfig {
    return { ...this.config };
  }

  updateConfig(update: Partial<FallbackConfig>): void {
    this.config = { ...this.config, ...update };
  }

  // ----------------------------------------------------------
  // 1. Routing Fallback (replaces AI in routerEngine)
  // ----------------------------------------------------------

  selectProvider(
    providers: ProviderInfo[],
    request: { prompt: string; category?: string }
  ): ProviderInfo | null {
    this.status.totalFallbackRequests++;
    const rules = this.config.rules.routing;
    
    // Filter healthy providers
    let candidates = providers.filter(p => p.isHealthy && p.latencyMs < rules.maxLatencyMs);
    
    if (candidates.length === 0) {
      // Try fallback provider
      if (rules.fallbackProviderId) {
        const fallback = providers.find(p => p.id === rules.fallbackProviderId);
        if (fallback) return fallback;
      }
      return providers[0] || null;  // last resort
    }

    // Category preferences
    if (request.category && rules.categoryPreferences[request.category]?.length) {
      const preferred = rules.categoryPreferences[request.category];
      const categoryMatch = candidates.filter(p => preferred.includes(p.id));
      if (categoryMatch.length > 0) candidates = categoryMatch;
    }

    // Apply strategy
    switch (rules.strategy) {
      case 'lowest-latency':
        candidates.sort((a, b) => a.latencyMs - b.latencyMs);
        return candidates[0];

      case 'lowest-cost':
        candidates.sort((a, b) => a.costPerToken - b.costPerToken);
        return candidates[0];

      case 'highest-score':
        candidates.sort((a, b) => b.avgScore - a.avgScore);
        return candidates[0];

      case 'weighted-random': {
        const totalWeight = candidates.reduce((sum, p) => sum + (rules.weights[p.id] || 1), 0);
        let random = Math.random() * totalWeight;
        for (const p of candidates) {
          random -= (rules.weights[p.id] || 1);
          if (random <= 0) return p;
        }
        return candidates[0];
      }

      case 'round-robin':
      default:
        return candidates[this.requestCounter++ % candidates.length];
    }
  }

  // ----------------------------------------------------------
  // 2. Quality Evaluation Fallback (replaces LLM-as-Judge)
  // ----------------------------------------------------------

  evaluateQuality(response: string, prompt: string): QualityResult {
    const rules = this.config.rules.quality;
    let score = rules.defaultScore;
    const issues: string[] = [];

    // Length checks
    if (response.length < rules.minResponseLength) {
      score -= 3;
      issues.push('response_too_short');
    }
    if (response.length > rules.maxResponseLength) {
      score -= 1;
      issues.push('response_too_long');
    }

    // Word count
    const wordCount = response.split(/\s+/).filter(w => w.length > 0).length;
    if (wordCount < rules.minWordCount) {
      score -= 2;
      issues.push('too_few_words');
    }

    // Banned keywords
    const lowerResponse = response.toLowerCase();
    for (const keyword of rules.bannedKeywords) {
      if (lowerResponse.includes(keyword.toLowerCase())) {
        score -= 2;
        issues.push(`banned_keyword: ${keyword}`);
      }
    }

    // Required keywords (if specified)
    if (rules.requiredKeywords.length > 0) {
      const found = rules.requiredKeywords.filter(k => lowerResponse.includes(k.toLowerCase()));
      if (found.length === 0) {
        score -= 1;
        issues.push('missing_required_keywords');
      }
    }

    // Repetition check
    const sentences = response.split(/[.!?]+/).filter(s => s.trim().length > 0);
    if (sentences.length > 3) {
      const uniqueSentences = new Set(sentences.map(s => s.trim().toLowerCase()));
      const repetitionRatio = 1 - (uniqueSentences.size / sentences.length);
      if (repetitionRatio > rules.repetitionThreshold) {
        score -= 2;
        issues.push(`high_repetition: ${(repetitionRatio * 100).toFixed(0)}%`);
      }
    }

    // Relevance check — simple keyword overlap between prompt and response
    const promptWords = new Set(prompt.toLowerCase().split(/\s+/).filter(w => w.length > 3));
    const responseWords = new Set(lowerResponse.split(/\s+/).filter(w => w.length > 3));
    const overlap = [...promptWords].filter(w => responseWords.has(w)).length;
    const relevance = promptWords.size > 0 ? overlap / promptWords.size : 0;
    if (relevance < 0.1 && promptWords.size > 5) {
      score -= 1;
      issues.push('low_relevance');
    }

    // Clamp score
    score = Math.max(0, Math.min(9, score));

    this.log('quality', 'rule_based_evaluation', { score, issues: issues.length });

    return {
      score,
      method: 'rule-based',
      issues,
      relevanceScore: relevance,
      wordCount,
      repetitionRatio: sentences.length > 3
        ? 1 - (new Set(sentences.map(s => s.trim().toLowerCase())).size / sentences.length)
        : 0,
    };
  }

  // ----------------------------------------------------------
  // 3. Hallucination Detection Fallback (replaces HaluGuard)
  // ----------------------------------------------------------

  detectHallucinations(response: string, prompt: string): HallucinationResult {
    const rules = this.config.rules.hallucination;
    const flags: HallucinationFlag[] = [];
    let riskScore = 0;

    const lowerResponse = response.toLowerCase();

    // Check suspicious patterns
    for (const pattern of rules.suspiciousPatterns) {
      if (lowerResponse.includes(pattern.toLowerCase())) {
        flags.push({
          type: 'suspicious_pattern',
          detail: `Found pattern: "${pattern}"`,
          severity: 'medium',
        });
        riskScore += 0.15;
      }
    }

    // Check numeric claims (dates, percentages, large numbers)
    if (rules.checkNumericClaims) {
      const numberPattern = /\b\d{1,3}(,\d{3})*(\.\d+)?\s*(million|billion|trillion|percent|%)\b/gi;
      const numericClaims = response.match(numberPattern) || [];
      if (numericClaims.length > rules.maxClaimsWithoutEvidence) {
        flags.push({
          type: 'excessive_numeric_claims',
          detail: `${numericClaims.length} unverifiable numeric claims`,
          severity: 'high',
        });
        riskScore += 0.2;
      }
    }

    // Check date claims
    if (rules.checkDateClaims) {
      const datePattern = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2},?\s+\d{4}\b/gi;
      const dateClaims = response.match(datePattern) || [];
      if (dateClaims.length > 3) {
        flags.push({
          type: 'excessive_date_claims',
          detail: `${dateClaims.length} specific date claims`,
          severity: 'medium',
        });
        riskScore += 0.1;
      }
    }

    // Check for self-contradictions (simple heuristic)
    if (rules.checkContradictions) {
      const sentences = response.split(/[.!?]+/).map(s => s.trim()).filter(s => s.length > 10);
      for (let i = 0; i < sentences.length; i++) {
        for (let j = i + 1; j < sentences.length; j++) {
          if (this.sentencesContradict(sentences[i], sentences[j])) {
            flags.push({
              type: 'self_contradiction',
              detail: `Potential contradiction between sentences ${i + 1} and ${j + 1}`,
              severity: 'high',
            });
            riskScore += 0.25;
            break;
          }
        }
        if (flags.some(f => f.type === 'self_contradiction')) break;
      }
    }

    // Check for overly confident language about uncertain topics
    const overconfidentPatterns = [
      /definitely\s+(will|is|was|has)/gi,
      /there is no doubt/gi,
      /it is certain that/gi,
      /everyone knows that/gi,
      /it has been proven that/gi,
    ];
    for (const pattern of overconfidentPatterns) {
      if (pattern.test(response)) {
        flags.push({
          type: 'overconfident_language',
          detail: `Overconfident claim detected`,
          severity: 'low',
        });
        riskScore += 0.05;
      }
    }

    riskScore = Math.min(1, riskScore);
    const isHallucination = riskScore > rules.confidenceThreshold;

    this.log('hallucination', 'rule_based_detection', { riskScore, flags: flags.length, isHallucination });

    return {
      isHallucination,
      riskScore,
      method: 'rule-based',
      flags,
      recommendation: isHallucination ? 'review_required' : 'likely_safe',
    };
  }

  private sentencesContradict(s1: string, s2: string): boolean {
    const negationPairs = [
      ['is', 'is not'], ['was', 'was not'], ['can', 'cannot'],
      ['will', 'will not'], ['has', 'has not'], ['does', 'does not'],
      ['always', 'never'], ['all', 'none'], ['true', 'false'],
      ['increase', 'decrease'], ['more', 'less'], ['above', 'below'],
    ];

    const lower1 = s1.toLowerCase();
    const lower2 = s2.toLowerCase();

    // Check if same subject but opposite predicate
    const words1 = new Set(lower1.split(/\s+/));
    const words2 = new Set(lower2.split(/\s+/));
    const commonWords = [...words1].filter(w => words2.has(w) && w.length > 3);

    if (commonWords.length < 2) return false;  // not about the same thing

    for (const [pos, neg] of negationPairs) {
      if ((lower1.includes(pos) && lower2.includes(neg)) ||
          (lower1.includes(neg) && lower2.includes(pos))) {
        return true;
      }
    }
    return false;
  }

  // ----------------------------------------------------------
  // 4. Resource Optimization Fallback (replaces AI Autopilot)
  // ----------------------------------------------------------

  getResourceActions(metrics: ResourceMetrics): ResourceActionResult[] {
    const rules = this.config.rules.resource;
    const actions: ResourceActionResult[] = [];

    // CPU checks
    if (metrics.cpuPercent >= rules.cpuThresholdCritical) {
      const cpuActions = rules.actions
        .filter(a => a.trigger === 'cpu_critical')
        .sort((a, b) => a.priority - b.priority);
      actions.push(...cpuActions.map(a => ({
        action: a.action,
        reason: `CPU at ${metrics.cpuPercent}% (critical threshold: ${rules.cpuThresholdCritical}%)`,
        priority: a.priority,
        method: 'rule-based' as const,
      })));
    } else if (metrics.cpuPercent >= rules.cpuThresholdHigh) {
      const cpuActions = rules.actions
        .filter(a => a.trigger === 'cpu_high')
        .sort((a, b) => a.priority - b.priority);
      actions.push(...cpuActions.map(a => ({
        action: a.action,
        reason: `CPU at ${metrics.cpuPercent}% (high threshold: ${rules.cpuThresholdHigh}%)`,
        priority: a.priority,
        method: 'rule-based' as const,
      })));
    }

    // Memory checks
    if (metrics.memoryPercent >= rules.memoryThresholdCritical) {
      const memActions = rules.actions
        .filter(a => a.trigger === 'memory_critical')
        .sort((a, b) => a.priority - b.priority);
      actions.push(...memActions.map(a => ({
        action: a.action,
        reason: `Memory at ${metrics.memoryPercent}% (critical: ${rules.memoryThresholdCritical}%)`,
        priority: a.priority,
        method: 'rule-based' as const,
      })));
    } else if (metrics.memoryPercent >= rules.memoryThresholdHigh) {
      const memActions = rules.actions
        .filter(a => a.trigger === 'memory_high')
        .sort((a, b) => a.priority - b.priority);
      actions.push(...memActions.map(a => ({
        action: a.action,
        reason: `Memory at ${metrics.memoryPercent}% (high: ${rules.memoryThresholdHigh}%)`,
        priority: a.priority,
        method: 'rule-based' as const,
      })));
    }

    // GPU checks
    if (metrics.gpuPercent !== undefined) {
      if (metrics.gpuPercent >= rules.gpuThresholdCritical) {
        const gpuActions = rules.actions
          .filter(a => a.trigger === 'gpu_critical')
          .sort((a, b) => a.priority - b.priority);
        actions.push(...gpuActions.map(a => ({
          action: a.action,
          reason: `GPU at ${metrics.gpuPercent}% (critical: ${rules.gpuThresholdCritical}%)`,
          priority: a.priority,
          method: 'rule-based' as const,
        })));
      } else if (metrics.gpuPercent >= rules.gpuThresholdHigh) {
        const gpuActions = rules.actions
          .filter(a => a.trigger === 'gpu_high')
          .sort((a, b) => a.priority - b.priority);
        actions.push(...gpuActions.map(a => ({
          action: a.action,
          reason: `GPU at ${metrics.gpuPercent}% (high: ${rules.gpuThresholdHigh}%)`,
          priority: a.priority,
          method: 'rule-based' as const,
        })));
      }
    }

    this.log('resource', 'rule_based_optimization', { actions: actions.length, metrics });

    return actions.sort((a, b) => a.priority - b.priority);
  }

  // ----------------------------------------------------------
  // 5. Query Optimization Fallback (replaces AI compression)
  // ----------------------------------------------------------

  optimizeQuery(prompt: string, systemPrompt?: string): QueryOptResult {
    const rules = this.config.rules.queryOptimization;
    let optimized = prompt;
    const optimizations: string[] = [];

    // Collapse whitespace
    if (rules.collapseWhitespace) {
      const before = optimized.length;
      optimized = optimized.replace(/\s+/g, ' ').trim();
      if (optimized.length < before) {
        optimizations.push(`collapsed_whitespace: saved ${before - optimized.length} chars`);
      }
    }

    // Remove code comments if present
    if (rules.removeComments) {
      const before = optimized.length;
      optimized = optimized
        .replace(/\/\/.*$/gm, '')       // single-line comments
        .replace(/\/\*[\s\S]*?\*\//g, '') // multi-line comments
        .replace(/#.*$/gm, '')           // Python comments
        .trim();
      if (optimized.length < before) {
        optimizations.push(`removed_comments: saved ${before - optimized.length} chars`);
      }
    }

    // Remove duplicate system prompt if it appears in user prompt
    if (rules.removeSystemPromptDuplicates && systemPrompt) {
      if (optimized.includes(systemPrompt)) {
        optimized = optimized.replace(systemPrompt, '').trim();
        optimizations.push('removed_duplicate_system_prompt');
      }
    }

    // Truncate if too long (rough token estimate: 1 token ≈ 4 chars)
    const estimatedTokens = Math.ceil(optimized.length / 4);
    if (estimatedTokens > rules.maxPromptTokens) {
      const maxChars = rules.maxPromptTokens * 4;
      switch (rules.truncateStrategy) {
        case 'tail':
          optimized = optimized.slice(0, maxChars) + '...';
          break;
        case 'head':
          optimized = '...' + optimized.slice(-maxChars);
          break;
        case 'middle': {
          const half = Math.floor(maxChars / 2);
          optimized = optimized.slice(0, half) + '\n...\n' + optimized.slice(-half);
          break;
        }
      }
      optimizations.push(`truncated_${rules.truncateStrategy}: ${estimatedTokens} -> ${rules.maxPromptTokens} tokens`);
    }

    // Cache check (exact match only in fallback mode)
    const cacheKey = rules.exactMatchOnly ? this.hashString(optimized) : null;

    this.log('query', 'rule_based_optimization', { optimizations: optimizations.length });

    return {
      original: prompt,
      optimized,
      method: 'rule-based',
      optimizations,
      estimatedTokensSaved: Math.ceil((prompt.length - optimized.length) / 4),
      cacheKey,
      cacheable: rules.enableCache,
    };
  }

  // ----------------------------------------------------------
  // 6. Load Distribution Fallback (replaces AI distributor)
  // ----------------------------------------------------------

  distributeLoad(
    providers: ProviderInfo[],
    currentLoad: Record<string, number>
  ): Record<string, number> {
    const rules = this.config.rules.loadDistribution;
    const healthy = providers.filter(p => p.isHealthy);
    const weights: Record<string, number> = {};

    if (healthy.length === 0) {
      providers.forEach(p => { weights[p.id] = 1 / providers.length; });
      return weights;
    }

    switch (rules.strategy) {
      case 'round-robin':
        healthy.forEach(p => { weights[p.id] = 1 / healthy.length; });
        break;

      case 'least-connections':
        {
          const totalInverse = healthy.reduce((sum, p) => {
            const load = currentLoad[p.id] || 0;
            return sum + (1 / (load + 1));
          }, 0);
          healthy.forEach(p => {
            const load = currentLoad[p.id] || 0;
            weights[p.id] = (1 / (load + 1)) / totalInverse;
          });
        }
        break;

      case 'latency-based':
        {
          const totalInverse = healthy.reduce((sum, p) => sum + (1 / (p.latencyMs + 1)), 0);
          healthy.forEach(p => {
            weights[p.id] = (1 / (p.latencyMs + 1)) / totalInverse;
          });
        }
        break;

      case 'cost-based':
        {
          const totalInverse = healthy.reduce((sum, p) => sum + (1 / (p.costPerToken + 0.0001)), 0);
          healthy.forEach(p => {
            weights[p.id] = (1 / (p.costPerToken + 0.0001)) / totalInverse;
          });
        }
        break;

      case 'weighted':
      default:
        {
          const totalWeight = healthy.reduce((sum, p) => {
            return sum + (this.config.rules.routing.weights[p.id] || 1);
          }, 0);
          healthy.forEach(p => {
            weights[p.id] = (this.config.rules.routing.weights[p.id] || 1) / totalWeight;
          });
        }
        break;
    }

    this.log('load', 'rule_based_distribution', { strategy: rules.strategy, providers: healthy.length });

    return weights;
  }

  // ----------------------------------------------------------
  // 7. Memory Fallback (replaces AI summarization)
  // ----------------------------------------------------------

  summarizeThread(messages: ThreadMessage[]): MemorySummary {
    const rules = this.config.rules.memory;

    // Truncate to max thread length
    const relevant = messages.slice(-rules.maxThreadLength);

    let summary: string;
    switch (rules.summaryStrategy) {
      case 'first-last':
        {
          const first = relevant[0]?.content.slice(0, 200) || '';
          const last = relevant[relevant.length - 1]?.content.slice(0, 200) || '';
          summary = `Thread started with: "${first}..." | Latest: "${last}..."`;
        }
        break;

      case 'keywords':
        {
          const allText = relevant.map(m => m.content).join(' ');
          const keywords = this.extractKeywords(allText, rules.maxKeywordsPerRequest);
          summary = `Key topics: ${keywords.join(', ')}`;
        }
        break;

      case 'truncate':
      default:
        summary = relevant.map(m => `[${m.role}]: ${m.content.slice(0, 100)}`).join(' | ');
        break;
    }

    // Extract keywords for comparison
    const allText = relevant.map(m => m.content).join(' ');
    const keywords = this.extractKeywords(allText, rules.maxKeywordsPerRequest);

    this.log('memory', 'rule_based_summary', { messages: relevant.length, keywords: keywords.length });

    return {
      summary,
      keywords,
      messageCount: relevant.length,
      method: 'rule-based',
    };
  }

  // ----------------------------------------------------------
  // 8. Discovery Evaluation Fallback (replaces AI evaluation)
  // ----------------------------------------------------------

  evaluateProvider(provider: DiscoveredProvider): ProviderEvaluation {
    const rules = this.config.rules.discovery;
    let score = 50;  // base score
    const reasons: string[] = [];

    // Latency check
    if (provider.latencyMs < 500) {
      score += 20;
      reasons.push('excellent_latency');
    } else if (provider.latencyMs < 2000) {
      score += 10;
      reasons.push('good_latency');
    } else if (provider.latencyMs > rules.maxLatencyMs) {
      score -= 30;
      reasons.push('high_latency');
    }

    // Local preference
    if (rules.preferLocal && provider.isLocal) {
      score += 15;
      reasons.push('local_preferred');
    }

    // Model checks
    if (rules.blacklistedModels.some(m => provider.models.includes(m))) {
      score -= 50;
      reasons.push('blacklisted_model');
    }
    if (rules.whitelistedModels.length > 0) {
      if (rules.whitelistedModels.some(m => provider.models.includes(m))) {
        score += 20;
        reasons.push('whitelisted_model');
      }
    }

    // Capabilities
    if (rules.requiredCapabilities.length > 0) {
      const hasAll = rules.requiredCapabilities.every(c => provider.capabilities.includes(c));
      if (!hasAll) {
        score -= 20;
        reasons.push('missing_capabilities');
      }
    }

    // Benchmark score
    if (provider.benchmarkScore !== undefined) {
      if (provider.benchmarkScore >= 70) score += 15;
      else if (provider.benchmarkScore >= 50) score += 5;
      else score -= 10;
    }

    score = Math.max(0, Math.min(100, score));
    const shouldConnect = rules.autoConnect && score >= rules.minBenchmarkScore;

    this.log('discovery', 'rule_based_evaluation', { score, shouldConnect, provider: provider.name });

    return {
      score,
      shouldConnect,
      reasons,
      method: 'rule-based',
      recommendedUseCases: this.inferUseCases(provider),
    };
  }

  private inferUseCases(provider: DiscoveredProvider): string[] {
    const useCases: string[] = [];
    if (provider.models.some(m => m.toLowerCase().includes('code'))) useCases.push('code');
    if (provider.models.some(m => m.toLowerCase().includes('chat'))) useCases.push('chat');
    if (provider.models.some(m => m.toLowerCase().includes('instruct'))) useCases.push('instruction');
    if (provider.isLocal) useCases.push('low-latency');
    if (provider.costPerToken === 0) useCases.push('cost-free');
    if (useCases.length === 0) useCases.push('general');
    return useCases;
  }

  // ----------------------------------------------------------
  // 9. Orchestration Fallback (replaces AI aggregation)
  // ----------------------------------------------------------

  aggregateResponses(
    responses: OrchestratorResponse[],
    mode: string
  ): AggregatedResult {
    const rules = this.config.rules.orchestration;

    switch (mode) {
      case 'race': {
        // Pick first response that meets quality threshold
        const sorted = responses
          .filter(r => r.success)
          .sort((a, b) => a.latencyMs - b.latencyMs);
        const winner = sorted[0];
        return {
          response: winner?.content || '',
          selectedProvider: winner?.providerId || '',
          method: 'rule-based',
          reason: 'fastest_successful_response',
        };
      }

      case 'consensus': {
        // Simple majority — pick the most common response length range
        const successful = responses.filter(r => r.success);
        if (successful.length === 0) return { response: '', selectedProvider: '', method: 'rule-based', reason: 'no_responses' };
        
        // Group by similarity (rough: word count buckets)
        const buckets = new Map<string, OrchestratorResponse[]>();
        for (const r of successful) {
          const wc = r.content.split(/\s+/).length;
          const bucket = wc < 50 ? 'short' : wc < 200 ? 'medium' : 'long';
          if (!buckets.has(bucket)) buckets.set(bucket, []);
          buckets.get(bucket)!.push(r);
        }
        
        // Pick largest bucket, then longest response in it
        let bestBucket: OrchestratorResponse[] = [];
        for (const [, group] of buckets) {
          if (group.length > bestBucket.length) bestBucket = group;
        }
        bestBucket.sort((a, b) => b.content.length - a.content.length);
        const winner = bestBucket[0];
        
        const agreementPercent = (bestBucket.length / successful.length) * 100;
        return {
          response: winner?.content || '',
          selectedProvider: winner?.providerId || '',
          method: 'rule-based',
          reason: `consensus_${agreementPercent.toFixed(0)}%_agreement`,
          consensusScore: agreementPercent,
        };
      }

      case 'merge': {
        // Concatenate unique sentences from all responses
        const successful = responses.filter(r => r.success);
        if (successful.length === 0) return { response: '', selectedProvider: 'merged', method: 'rule-based', reason: 'no_responses' };

        switch (rules.mergeStrategy) {
          case 'longest':
            successful.sort((a, b) => b.content.length - a.content.length);
            return {
              response: successful[0].content,
              selectedProvider: successful[0].providerId,
              method: 'rule-based',
              reason: 'longest_response',
            };
          case 'concatenate': {
            const merged = successful.map(r => `[${r.providerId}]: ${r.content}`).join('\n\n---\n\n');
            return {
              response: merged,
              selectedProvider: 'merged',
              method: 'rule-based',
              reason: 'concatenated_all',
            };
          }
          case 'first':
          default:
            return {
              response: successful[0].content,
              selectedProvider: successful[0].providerId,
              method: 'rule-based',
              reason: 'first_response',
            };
        }
      }

      case 'validation': {
        const successful = responses.filter(r => r.success);
        if (successful.length < 2) {
          return {
            response: successful[0]?.content || '',
            selectedProvider: successful[0]?.providerId || '',
            method: 'rule-based',
            reason: 'insufficient_responses_for_validation',
          };
        }
        // Simple validation: check if responses are similar in length
        const primary = successful[0];
        const validator = successful[1];
        const lengthRatio = Math.min(primary.content.length, validator.content.length) /
                           Math.max(primary.content.length, validator.content.length);
        
        return {
          response: primary.content,
          selectedProvider: primary.providerId,
          method: 'rule-based',
          reason: lengthRatio > 0.5 ? 'validated_similar_length' : 'validation_mismatch',
          validationScore: lengthRatio,
        };
      }

      default:
        return {
          response: responses.find(r => r.success)?.content || '',
          selectedProvider: responses.find(r => r.success)?.providerId || '',
          method: 'rule-based',
          reason: 'default_first_success',
        };
    }
  }

  // ----------------------------------------------------------
  // 10. Signal Extraction Fallback (replaces AI signal analysis)
  // ----------------------------------------------------------

  extractSignals(prompt: string): SignalResult {
    const words = prompt.toLowerCase().split(/\s+/);
    const wordCount = words.length;

    // Complexity signal (based on length and vocabulary)
    const uniqueWords = new Set(words);
    const vocabularyRichness = uniqueWords.size / Math.max(wordCount, 1);
    const complexity = wordCount > 500 ? 'high' : wordCount > 100 ? 'medium' : 'low';

    // Category signal (keyword-based)
    const categoryKeywords: Record<string, string[]> = {
      code: ['code', 'function', 'class', 'api', 'debug', 'error', 'programming', 'algorithm', 'typescript', 'python', 'javascript'],
      creative: ['write', 'story', 'poem', 'creative', 'imagine', 'fiction', 'narrative', 'character'],
      analysis: ['analyze', 'compare', 'evaluate', 'assess', 'review', 'data', 'statistics', 'trend'],
      translation: ['translate', 'translation', 'language', 'convert', 'localize'],
      math: ['calculate', 'equation', 'formula', 'math', 'solve', 'compute'],
      general: [],
    };

    let detectedCategory = 'general';
    let maxMatches = 0;
    for (const [category, keywords] of Object.entries(categoryKeywords)) {
      const matches = keywords.filter(k => words.includes(k)).length;
      if (matches > maxMatches) {
        maxMatches = matches;
        detectedCategory = category;
      }
    }

    // Urgency signal
    const urgencyKeywords = ['urgent', 'asap', 'immediately', 'critical', 'emergency', 'now', 'quick'];
    const urgency = urgencyKeywords.some(k => words.includes(k)) ? 'high' : 'normal';

    // Language signal
    const hasNonLatin = /[^\x00-\x7F]/.test(prompt);
    const language = hasNonLatin ? 'non-english' : 'english';

    this.log('signal', 'rule_based_extraction', { category: detectedCategory, complexity });

    return {
      category: detectedCategory,
      complexity,
      urgency,
      language,
      vocabularyRichness,
      wordCount,
      method: 'rule-based',
    };
  }

  // ----------------------------------------------------------
  // Utility Methods
  // ----------------------------------------------------------

  private extractKeywords(text: string, maxKeywords: number): string[] {
    const stopWords = new Set([
      'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
      'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
      'should', 'may', 'might', 'shall', 'can', 'to', 'of', 'in', 'for',
      'on', 'with', 'at', 'by', 'from', 'as', 'into', 'through', 'during',
      'before', 'after', 'above', 'below', 'between', 'out', 'off', 'over',
      'under', 'again', 'further', 'then', 'once', 'and', 'but', 'or',
      'nor', 'not', 'so', 'yet', 'both', 'either', 'neither', 'each',
      'every', 'all', 'any', 'few', 'more', 'most', 'other', 'some',
      'such', 'no', 'only', 'own', 'same', 'than', 'too', 'very',
      'just', 'because', 'if', 'when', 'where', 'how', 'what', 'which',
      'who', 'whom', 'this', 'that', 'these', 'those', 'i', 'me', 'my',
      'we', 'our', 'you', 'your', 'he', 'him', 'his', 'she', 'her',
      'it', 'its', 'they', 'them', 'their',
    ]);

    const words = text.toLowerCase().split(/\s+/).filter(w => w.length > 3 && !stopWords.has(w));
    const freq = new Map<string, number>();
    for (const word of words) {
      const clean = word.replace(/[^a-z0-9]/g, '');
      if (clean.length > 3) {
        freq.set(clean, (freq.get(clean) || 0) + 1);
      }
    }

    return [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, maxKeywords)
      .map(([word]) => word);
  }

  private hashString(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash |= 0;
    }
    return `fb_${Math.abs(hash).toString(36)}`;
  }

  private log(module: string, action: string, data: Record<string, unknown>): void {
    if (!this.config.logFallbackUsage) return;
    this.fallbackLog.push({
      timestamp: new Date(),
      module,
      action,
      data,
    });
    // Keep last 1000 entries
    if (this.fallbackLog.length > 1000) {
      this.fallbackLog = this.fallbackLog.slice(-500);
    }
  }

  getLog(limit: number = 100): FallbackLogEntry[] {
    return this.fallbackLog.slice(-limit);
  }

  getStats(): FallbackStats {
    const moduleCounts: Record<string, number> = {};
    for (const entry of this.fallbackLog) {
      moduleCounts[entry.module] = (moduleCounts[entry.module] || 0) + 1;
    }
    return {
      active: this.status.active,
      reason: this.status.reason,
      activeSince: this.status.activeSince,
      totalFallbackRequests: this.status.totalFallbackRequests,
      logEntries: this.fallbackLog.length,
      moduleCounts,
      llmAvailable: this.status.llmAvailable,
      lastLlmCheck: this.status.lastLlmCheck,
    };
  }
}

// ============================================================
// Supporting Types
// ============================================================

interface ProviderInfo {
  id: string;
  name: string;
  isHealthy: boolean;
  latencyMs: number;
  costPerToken: number;
  avgScore: number;
}

interface ProviderStats {
  totalRequests: number;
  successRate: number;
  avgLatency: number;
}

interface FallbackLogEntry {
  timestamp: Date;
  module: string;
  action: string;
  data: Record<string, unknown>;
}

interface QualityResult {
  score: number;
  method: string;
  issues: string[];
  relevanceScore: number;
  wordCount: number;
  repetitionRatio: number;
}

interface HallucinationFlag {
  type: string;
  detail: string;
  severity: 'low' | 'medium' | 'high';
}

interface HallucinationResult {
  isHallucination: boolean;
  riskScore: number;
  method: string;
  flags: HallucinationFlag[];
  recommendation: string;
}

interface ResourceMetrics {
  cpuPercent: number;
  memoryPercent: number;
  gpuPercent?: number;
}

interface ResourceActionResult {
  action: string;
  reason: string;
  priority: number;
  method: string;
}

interface QueryOptResult {
  original: string;
  optimized: string;
  method: string;
  optimizations: string[];
  estimatedTokensSaved: number;
  cacheKey: string | null;
  cacheable: boolean;
}

interface ThreadMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface MemorySummary {
  summary: string;
  keywords: string[];
  messageCount: number;
  method: string;
}

interface DiscoveredProvider {
  name: string;
  models: string[];
  capabilities: string[];
  latencyMs: number;
  costPerToken: number;
  isLocal: boolean;
  benchmarkScore?: number;
}

interface ProviderEvaluation {
  score: number;
  shouldConnect: boolean;
  reasons: string[];
  method: string;
  recommendedUseCases: string[];
}

interface OrchestratorResponse {
  providerId: string;
  content: string;
  success: boolean;
  latencyMs: number;
}

interface AggregatedResult {
  response: string;
  selectedProvider: string;
  method: string;
  reason: string;
  consensusScore?: number;
  validationScore?: number;
}

interface SignalResult {
  category: string;
  complexity: string;
  urgency: string;
  language: string;
  vocabularyRichness: number;
  wordCount: number;
  method: string;
}

interface FallbackStats {
  active: boolean;
  reason: string | null;
  activeSince: Date | null;
  totalFallbackRequests: number;
  logEntries: number;
  moduleCounts: Record<string, number>;
  llmAvailable: boolean;
  lastLlmCheck: Date | null;
}
