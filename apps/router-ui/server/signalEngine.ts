/**
 * Signal-Decision Architecture — Extracts 6 types of signals from user queries
 * to make intelligent routing decisions.
 *
 * Signal Types:
 * 1. Domain Signals — classify query domain (coding, creative, analysis, etc.)
 * 2. Keyword Signals — fast regex-based pattern matching
 * 3. Embedding Signals — semantic similarity for routing decisions
 * 4. Factual Signals — detect if query requires factual accuracy
 * 5. Feedback Signals — user satisfaction indicators
 * 6. Preference Signals — user-defined routing preferences
 */
import { invokeLLM } from "./_core/llm";
import {
  getActiveProviders, getActiveRoutingRules, getProvider,
  getProviderPerformance, createSystemLog,
} from "./db";
import { logger } from "./eventLogger";
import type { Provider } from "../drizzle/schema";

// ─── Signal Types ──────────────────────────────────────────────────

export interface DomainSignal {
  type: "domain";
  domain: string;          // coding, creative, analysis, translation, math, general, medical, legal, etc.
  confidence: number;      // 0-1
  subDomain?: string;
}

export interface KeywordSignal {
  type: "keyword";
  matchedPatterns: string[];
  matchedRuleIds: number[];
  preferredProviderIds: number[];
}

export interface EmbeddingSignal {
  type: "embedding";
  queryVector: number[];     // simplified — in production use actual embeddings
  similarQueries: Array<{
    prompt: string;
    providerId: number;
    score: number;
  }>;
}

export interface FactualSignal {
  type: "factual";
  requiresFactCheck: boolean;
  factualDomain?: string;    // science, history, current_events, etc.
  confidence: number;
}

export interface FeedbackSignal {
  type: "feedback";
  providerScores: Map<number, { avgScore: number; totalRequests: number; recentTrend: "up" | "down" | "stable" }>;
}

export interface PreferenceSignal {
  type: "preference";
  preferredProviderIds: number[];
  avoidProviderIds: number[];
  maxLatencyMs?: number;
  maxCostPerToken?: number;
  requiresStreaming?: boolean;
}

export type Signal = DomainSignal | KeywordSignal | EmbeddingSignal | FactualSignal | FeedbackSignal | PreferenceSignal;

export interface SignalBundle {
  signals: Signal[];
  extractedAt: Date;
  processingTimeMs: number;
}

export interface RoutingDecision {
  selectedProvider: Provider;
  fallbackProviders: Provider[];
  reasoning: string;
  signalWeights: Record<string, number>;
  confidence: number;
  plugins: string[];       // which plugins to apply: semantic-cache, jailbreak, pii, hallucination
}

// ─── Signal Extractors ─────────────────────────────────────────────

/**
 * Extract domain signal using LLM classification
 */
async function extractDomainSignal(prompt: string): Promise<DomainSignal> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `Classify the user query into one domain. Return JSON with:
- "domain": one of [coding, creative, analysis, translation, math, general, medical, legal, science, business, education]
- "subDomain": more specific category (optional)
- "confidence": 0.0-1.0

Return ONLY valid JSON.`,
        },
        { role: "user", content: prompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "domain_classification",
          strict: true,
          schema: {
            type: "object",
            properties: {
              domain: { type: "string" },
              subDomain: { type: "string" },
              confidence: { type: "number" },
            },
            required: ["domain", "confidence", "subDomain"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    return {
      type: "domain",
      domain: parsed?.domain || "general",
      confidence: parsed?.confidence || 0.5,
      subDomain: parsed?.subDomain,
    };
  } catch {
    return { type: "domain", domain: "general", confidence: 0.3 };
  }
}

/**
 * Extract keyword signals using routing rules regex patterns
 */
async function extractKeywordSignal(prompt: string): Promise<KeywordSignal> {
  const rules = await getActiveRoutingRules();
  const matchedPatterns: string[] = [];
  const matchedRuleIds: number[] = [];
  const preferredProviderIds: number[] = [];

  for (const rule of rules) {
    if (rule.pattern) {
      try {
        const regex = new RegExp(rule.pattern, "i");
        if (regex.test(prompt)) {
          matchedPatterns.push(rule.pattern);
          matchedRuleIds.push(rule.id);
          if (rule.preferredProviderId) preferredProviderIds.push(rule.preferredProviderId);
        }
      } catch {
        // Invalid regex, skip
      }
    }
  }

  return { type: "keyword", matchedPatterns, matchedRuleIds, preferredProviderIds };
}

/**
 * Extract embedding signal — simplified version using keyword similarity
 * In production, this would use actual vector embeddings (e.g., OpenAI embeddings API)
 */
async function extractEmbeddingSignal(prompt: string): Promise<EmbeddingSignal> {
  // Simplified: generate a pseudo-vector from prompt characteristics
  const words = prompt.toLowerCase().split(/\s+/);
  const queryVector = [
    words.length,
    prompt.length,
    (prompt.match(/\?/g) || []).length,
    (prompt.match(/[A-Z]/g) || []).length / Math.max(prompt.length, 1),
    words.filter(w => w.length > 8).length / Math.max(words.length, 1),
  ];

  return {
    type: "embedding",
    queryVector,
    similarQueries: [], // Would be populated from vector DB in production
  };
}

/**
 * Extract factual signal — determine if query requires factual accuracy
 */
async function extractFactualSignal(prompt: string): Promise<FactualSignal> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `Determine if this query requires factual accuracy verification. Return JSON:
- "requiresFactCheck": boolean (true for factual queries, false for creative/opinion)
- "factualDomain": string or null (science, history, current_events, technical, medical, legal, financial)
- "confidence": 0.0-1.0

Creative writing, code generation, brainstorming = false. Facts, dates, numbers, claims = true.`,
        },
        { role: "user", content: prompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "factual_classification",
          strict: true,
          schema: {
            type: "object",
            properties: {
              requiresFactCheck: { type: "boolean" },
              factualDomain: { type: "string" },
              confidence: { type: "number" },
            },
            required: ["requiresFactCheck", "factualDomain", "confidence"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    return {
      type: "factual",
      requiresFactCheck: parsed?.requiresFactCheck ?? false,
      factualDomain: parsed?.factualDomain || undefined,
      confidence: parsed?.confidence || 0.5,
    };
  } catch {
    return { type: "factual", requiresFactCheck: false, confidence: 0.3 };
  }
}

/**
 * Extract feedback signal from historical provider performance
 */
async function extractFeedbackSignal(): Promise<FeedbackSignal> {
  const performance = await getProviderPerformance();
  const providerScores = new Map<number, { avgScore: number; totalRequests: number; recentTrend: "up" | "down" | "stable" }>();

  for (const p of performance) {
    providerScores.set(p.id, {
      avgScore: p.avgScore || 0,
      totalRequests: p.totalRequests || 0,
      recentTrend: (p.avgScore || 0) > 7 ? "up" : (p.avgScore || 0) < 4 ? "down" : "stable",
    });
  }

  return { type: "feedback", providerScores };
}

/**
 * Extract preference signal from user/system settings
 */
function extractPreferenceSignal(userPreferences?: {
  preferredProviderIds?: number[];
  avoidProviderIds?: number[];
  maxLatencyMs?: number;
  maxCostPerToken?: number;
  requiresStreaming?: boolean;
}): PreferenceSignal {
  return {
    type: "preference",
    preferredProviderIds: userPreferences?.preferredProviderIds || [],
    avoidProviderIds: userPreferences?.avoidProviderIds || [],
    maxLatencyMs: userPreferences?.maxLatencyMs,
    maxCostPerToken: userPreferences?.maxCostPerToken,
    requiresStreaming: userPreferences?.requiresStreaming,
  };
}

// ─── Signal Extraction Pipeline ────────────────────────────────────

/**
 * Extract all signals from a prompt in parallel
 */
export async function extractSignals(
  prompt: string,
  userPreferences?: any
): Promise<SignalBundle> {
  const startTime = Date.now();

  // Run all signal extractors in parallel
  const [domain, keyword, embedding, factual, feedback, preference] = await Promise.all([
    extractDomainSignal(prompt),
    extractKeywordSignal(prompt),
    extractEmbeddingSignal(prompt),
    extractFactualSignal(prompt),
    extractFeedbackSignal(),
    Promise.resolve(extractPreferenceSignal(userPreferences)),
  ]);

  const processingTimeMs = Date.now() - startTime;

  return {
    signals: [domain, keyword, embedding, factual, feedback, preference],
    extractedAt: new Date(),
    processingTimeMs,
  };
}

// ─── Decision Engine (Signal-Based) ────────────────────────────────

/**
 * Determine which plugins should be applied based on signals
 */
function determinePlugins(signals: Signal[]): string[] {
  const plugins: string[] = [];

  const factualSignal = signals.find(s => s.type === "factual") as FactualSignal | undefined;
  if (factualSignal?.requiresFactCheck) {
    plugins.push("hallucination");  // Enable hallucination detection for factual queries
  }

  // Always enable PII and jailbreak detection
  plugins.push("pii", "jailbreak");

  // Enable semantic cache for non-creative queries
  const domainSignal = signals.find(s => s.type === "domain") as DomainSignal | undefined;
  if (domainSignal?.domain !== "creative") {
    plugins.push("semantic-cache");
  }

  return plugins;
}

/**
 * Make a routing decision based on extracted signals
 */
export async function makeRoutingDecision(
  signals: Signal[],
  availableProviders: Provider[]
): Promise<RoutingDecision | null> {
  if (availableProviders.length === 0) return null;

  const domainSignal = signals.find(s => s.type === "domain") as DomainSignal | undefined;
  const keywordSignal = signals.find(s => s.type === "keyword") as KeywordSignal | undefined;
  const factualSignal = signals.find(s => s.type === "factual") as FactualSignal | undefined;
  const feedbackSignal = signals.find(s => s.type === "feedback") as FeedbackSignal | undefined;
  const preferenceSignal = signals.find(s => s.type === "preference") as PreferenceSignal | undefined;

  // Filter out avoided providers
  let candidates = availableProviders.filter(
    p => !preferenceSignal?.avoidProviderIds.includes(p.id)
  );
  if (candidates.length === 0) candidates = availableProviders;

  // Score each provider based on all signals
  const scoredProviders = candidates.map(provider => {
    let score = 0;
    const weights: Record<string, number> = {};

    // 1. Keyword signal (highest priority — explicit rule match)
    if (keywordSignal?.preferredProviderIds.includes(provider.id)) {
      score += 30;
      weights.keyword = 30;
    }

    // 2. Preference signal (user preference)
    if (preferenceSignal?.preferredProviderIds.includes(provider.id)) {
      score += 25;
      weights.preference = 25;
    }

    // 3. Feedback signal (historical performance)
    const feedback = feedbackSignal?.providerScores.get(provider.id);
    if (feedback) {
      const feedbackScore = (feedback.avgScore / 9) * 20;
      score += feedbackScore;
      weights.feedback = feedbackScore;

      // Bonus for upward trend
      if (feedback.recentTrend === "up") {
        score += 5;
        weights.feedbackTrend = 5;
      } else if (feedback.recentTrend === "down") {
        score -= 5;
        weights.feedbackTrend = -5;
      }
    }

    // 4. Domain signal — match provider's task type to query domain
    if (domainSignal && provider.groupId) {
      // Providers in domain-specific groups get a bonus
      score += 10 * domainSignal.confidence;
      weights.domain = 10 * domainSignal.confidence;
    }

    // 5. Factual signal — prefer high-accuracy providers for factual queries
    if (factualSignal?.requiresFactCheck && feedback && feedback.avgScore >= 7) {
      score += 15 * factualSignal.confidence;
      weights.factual = 15 * factualSignal.confidence;
    }

    // 6. Latency preference
    if (preferenceSignal?.maxLatencyMs && provider.avgLatency) {
      if (provider.avgLatency <= preferenceSignal.maxLatencyMs) {
        score += 5;
        weights.latency = 5;
      } else {
        score -= 10;
        weights.latency = -10;
      }
    }

    // 7. Cost preference
    if (preferenceSignal?.maxCostPerToken && provider.costPerInputToken) {
      if (provider.costPerInputToken <= preferenceSignal.maxCostPerToken) {
        score += 5;
        weights.cost = 5;
      }
    }

    // 8. Provider priority (baseline)
    score += (provider.priority || 5) * 2;
    weights.priority = (provider.priority || 5) * 2;

    return { provider, score, weights };
  });

  // Sort by score descending
  scoredProviders.sort((a, b) => b.score - a.score);

  const selected = scoredProviders[0];
  const fallbacks = scoredProviders.slice(1, 4).map(s => s.provider);
  const plugins = determinePlugins(signals);

  const totalScore = Math.max(...scoredProviders.map(s => s.score), 1);

  return {
    selectedProvider: selected.provider,
    fallbackProviders: fallbacks,
    reasoning: buildDecisionReasoning(selected, signals),
    signalWeights: selected.weights,
    confidence: Math.min(selected.score / totalScore, 1),
    plugins,
  };
}

function buildDecisionReasoning(
  selected: { provider: Provider; score: number; weights: Record<string, number> },
  signals: Signal[]
): string {
  const parts: string[] = [];
  parts.push(`Selected "${selected.provider.name}" (score: ${selected.score.toFixed(1)})`);

  const domainSignal = signals.find(s => s.type === "domain") as DomainSignal | undefined;
  if (domainSignal) {
    parts.push(`Domain: ${domainSignal.domain} (${(domainSignal.confidence * 100).toFixed(0)}% confidence)`);
  }

  const factualSignal = signals.find(s => s.type === "factual") as FactualSignal | undefined;
  if (factualSignal?.requiresFactCheck) {
    parts.push(`Factual query detected — hallucination detection enabled`);
  }

  const topWeights = Object.entries(selected.weights)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${v.toFixed(1)}`);

  parts.push(`Top signal weights: ${topWeights.join(", ")}`);

  return parts.join(". ");
}

// ─── Enhanced Route Selection (replaces old selectBestProvider) ─────

/**
 * Signal-aware provider selection — the new intelligent routing entry point
 */
export async function selectProviderWithSignals(
  prompt: string,
  userPreferences?: any
): Promise<{ provider: Provider; decision: RoutingDecision } | null> {
  const signalBundle = await extractSignals(prompt, userPreferences);
  const activeProviders = await getActiveProviders();

  if (activeProviders.length === 0) return null;

  const decision = await makeRoutingDecision(signalBundle.signals, activeProviders);
  if (!decision) return null;

  await createSystemLog({
    level: "info",
    source: "signal-engine",
    event: "routing.decision",
    message: decision.reasoning,
    details: {
      selectedProviderId: decision.selectedProvider.id,
      signalWeights: decision.signalWeights,
      confidence: decision.confidence,
      plugins: decision.plugins,
      processingTimeMs: signalBundle.processingTimeMs,
    },
  });

  return { provider: decision.selectedProvider, decision };
}
