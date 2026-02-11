/**
 * ═══════════════════════════════════════════════════════════════════════
 *  Self-Learning Engine
 *  Analyzes historical requests/responses to discover patterns,
 *  automatically adjusts routing strategy, and continuously improves
 *  model selection based on accumulated experience.
 * ═══════════════════════════════════════════════════════════════════════
 */

import { getDb } from "./db";
import {
  selfLearningPatterns, selfLearningLog,
  requests, responses, providers,
  type SelfLearningPattern, type Provider,
} from "../drizzle/schema";
import { eq, desc, gte, sql, and } from "drizzle-orm";

// ─── Types ──────────────────────────────────────────────────────────

export interface LearningConfig {
  enabled: boolean;
  analysisIntervalMs: number;      // how often to run analysis (default: 1 hour)
  minSampleSize: number;           // minimum requests before creating a pattern (default: 10)
  confidenceThreshold: number;     // minimum confidence to apply a pattern (default: 0.7)
  maxPatternsPerCategory: number;  // max patterns per category (default: 5)
  autoApply: boolean;              // auto-apply learned patterns to routing
  decayFactor: number;             // how fast old patterns lose relevance (0-1, default: 0.95)
}

export interface PatternData {
  bestProviderId?: number;
  bestProviderName?: string;
  avgScore: number;
  avgLatency: number;
  avgCost: number;
  samplePrompts?: string[];
  conditions?: Record<string, unknown>;
  scoreDistribution?: Record<number, number>;
  timeOfDayPreference?: Record<string, number>;
}

export interface LearningImpact {
  costSaved: number;
  latencyReduced: number;
  qualityImproved: number;
}

// ─── State ──────────────────────────────────────────────────────────

let learningConfig: LearningConfig = {
  enabled: true,
  analysisIntervalMs: 3600000, // 1 hour
  minSampleSize: 10,
  confidenceThreshold: 0.7,
  maxPatternsPerCategory: 5,
  autoApply: true,
  decayFactor: 0.95,
};

let analysisTimer: ReturnType<typeof setInterval> | null = null;
let isAnalyzing = false;

// ─── Prompt Classification ──────────────────────────────────────────

function classifyPrompt(prompt: string): { category: string; subcategory: string; complexity: string } {
  const lower = prompt.toLowerCase();
  const length = prompt.length;

  // Category detection
  let category = "general";
  let subcategory = "conversation";

  if (/\b(code|function|class|import|export|const|let|var|def |return |if\s*\(|for\s*\()\b/.test(lower)) {
    category = "code_generation";
    if (/\b(python|py)\b/.test(lower)) subcategory = "python";
    else if (/\b(javascript|typescript|js|ts|react|node)\b/.test(lower)) subcategory = "javascript";
    else if (/\b(go|golang|rust|java|c\+\+|csharp)\b/.test(lower)) subcategory = "systems";
    else if (/\b(sql|query|database|select|insert)\b/.test(lower)) subcategory = "database";
    else if (/\b(html|css|tailwind|frontend|ui)\b/.test(lower)) subcategory = "frontend";
    else subcategory = "general_code";
  } else if (/\b(translate|перевод|translation|переведи)\b/.test(lower)) {
    category = "translation";
    subcategory = "text";
  } else if (/\b(summarize|summary|summarise|краткое|резюме|итог)\b/.test(lower)) {
    category = "summarization";
    subcategory = "text";
  } else if (/\b(analyze|analysis|анализ|разбор|evaluate)\b/.test(lower)) {
    category = "analysis";
    subcategory = "text";
  } else if (/\b(write|essay|article|blog|story|статья|напиши)\b/.test(lower)) {
    category = "content_creation";
    subcategory = "writing";
  } else if (/\b(explain|what is|how does|почему|как|зачем|что такое)\b/.test(lower)) {
    category = "explanation";
    subcategory = "educational";
  } else if (/\b(fix|debug|error|bug|issue|ошибка|исправ)\b/.test(lower)) {
    category = "debugging";
    subcategory = "troubleshooting";
  } else if (/\b(math|calculate|equation|формула|вычисл)\b/.test(lower)) {
    category = "math";
    subcategory = "calculation";
  }

  // Complexity detection
  let complexity = "moderate";
  if (length < 50) complexity = "simple";
  else if (length < 200) complexity = "moderate";
  else if (length < 1000) complexity = "complex";
  else complexity = "expert";

  return { category, subcategory, complexity };
}

// ─── Pattern Analysis ───────────────────────────────────────────────

async function analyzeModelPreferences(): Promise<void> {
  const db = await getDb();
  if (!db) return;

  // Get recent requests with responses
  const recentRequests = await db.select().from(requests)
    .orderBy(desc(requests.createdAt))
    .limit(1000);

  if (recentRequests.length < learningConfig.minSampleSize) return;

  // Group by category
  const categoryStats: Record<string, Array<{
    providerId: number;
    score: number;
    latency: number;
    cost: number;
    prompt: string;
  }>> = {};

  for (const req of recentRequests) {
    const classification = classifyPrompt(req.prompt || "");
    const key = classification.category;

    if (!categoryStats[key]) categoryStats[key] = [];

    const reqResponses = await db.select().from(responses)
      .where(eq(responses.requestId, req.id))
      .limit(5);

    for (const resp of reqResponses) {
      categoryStats[key].push({
        providerId: resp.providerId || 0,
        score: (resp as any).qualityScore || 5,
        latency: resp.latencyMs || 0,
        cost: (resp as any).cost || 0,
        prompt: (req.prompt || "").slice(0, 100),
      });
    }
  }

  // Create/update patterns for each category
  for (const [category, stats] of Object.entries(categoryStats)) {
    if (stats.length < learningConfig.minSampleSize) continue;

    // Find best provider for this category
    const providerScores: Record<number, { totalScore: number; count: number; totalLatency: number; totalCost: number }> = {};

    for (const s of stats) {
      if (!providerScores[s.providerId]) {
        providerScores[s.providerId] = { totalScore: 0, count: 0, totalLatency: 0, totalCost: 0 };
      }
      providerScores[s.providerId].totalScore += s.score;
      providerScores[s.providerId].count += 1;
      providerScores[s.providerId].totalLatency += s.latency;
      providerScores[s.providerId].totalCost += s.cost;
    }

    let bestProviderId = 0;
    let bestAvgScore = 0;

    for (const [pid, data] of Object.entries(providerScores)) {
      const avgScore = data.totalScore / data.count;
      if (avgScore > bestAvgScore) {
        bestAvgScore = avgScore;
        bestProviderId = Number(pid);
      }
    }

    if (bestProviderId === 0) continue;

    const bestData = providerScores[bestProviderId];
    const confidence = Math.min(1, bestData.count / 50) * (bestAvgScore / 10);

    // Get provider name
    const providerRows = await db.select().from(providers).where(eq(providers.id, bestProviderId));
    const providerName = providerRows[0]?.name || `Provider #${bestProviderId}`;

    const patternData: PatternData = {
      bestProviderId,
      bestProviderName: providerName,
      avgScore: bestAvgScore,
      avgLatency: bestData.totalLatency / bestData.count,
      avgCost: bestData.totalCost / bestData.count,
      samplePrompts: stats.slice(0, 5).map(s => s.prompt),
    };

    // Check if pattern already exists
    const existing = await db.select().from(selfLearningPatterns)
      .where(and(
        eq(selfLearningPatterns.patternType, "model_preference"),
        eq(selfLearningPatterns.category, category)
      ));

    if (existing.length > 0) {
      // Update existing pattern
      await db.update(selfLearningPatterns)
        .set({
          providerId: bestProviderId,
          confidence,
          sampleSize: stats.length,
          patternData,
          recommendation: `For "${category}" tasks, ${providerName} performs best with avg score ${bestAvgScore.toFixed(1)}/10`,
        })
        .where(eq(selfLearningPatterns.id, existing[0].id));

      await logLearningAction(existing[0].id, "pattern_updated", { category, confidence }, null);
    } else {
      // Create new pattern
      const [inserted] = await db.insert(selfLearningPatterns).values({
        patternType: "model_preference",
        category,
        providerId: bestProviderId,
        confidence,
        sampleSize: stats.length,
        patternData,
        recommendation: `For "${category}" tasks, ${providerName} performs best with avg score ${bestAvgScore.toFixed(1)}/10`,
        isActive: confidence >= learningConfig.confidenceThreshold,
      });

      await logLearningAction(inserted.insertId, "pattern_created", { category, confidence }, null);
    }
  }
}

async function analyzeCostOptimization(): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const recentRequests = await db.select().from(requests)
    .orderBy(desc(requests.createdAt))
    .limit(500);

  // Find cases where cheaper providers gave similar quality
  const providerCostQuality: Record<number, { avgCost: number; avgScore: number; count: number }> = {};

  for (const req of recentRequests) {
    const reqResponses = await db.select().from(responses)
      .where(eq(responses.requestId, req.id));

    for (const resp of reqResponses) {
      const pid = resp.providerId || 0;
      if (!providerCostQuality[pid]) {
        providerCostQuality[pid] = { avgCost: 0, avgScore: 0, count: 0 };
      }
      providerCostQuality[pid].avgCost += (resp as any).cost || 0;
      providerCostQuality[pid].avgScore += (resp as any).qualityScore || 5;
      providerCostQuality[pid].count += 1;
    }
  }

  // Normalize
  for (const data of Object.values(providerCostQuality)) {
    if (data.count > 0) {
      data.avgCost /= data.count;
      data.avgScore /= data.count;
    }
  }

  // Find cost-optimal providers (good quality at lower cost)
  const entries = Object.entries(providerCostQuality).filter(([_, d]) => d.count >= learningConfig.minSampleSize);
  if (entries.length < 2) return;

  entries.sort((a, b) => {
    // Score efficiency: quality per unit cost
    const effA = a[1].avgCost > 0 ? a[1].avgScore / a[1].avgCost : a[1].avgScore * 100;
    const effB = b[1].avgCost > 0 ? b[1].avgScore / b[1].avgCost : b[1].avgScore * 100;
    return effB - effA;
  });

  const bestEfficiency = entries[0];
  const providerId = Number(bestEfficiency[0]);

  const providerRows = await db.select().from(providers).where(eq(providers.id, providerId));
  const providerName = providerRows[0]?.name || `Provider #${providerId}`;

  const existing = await db.select().from(selfLearningPatterns)
    .where(eq(selfLearningPatterns.patternType, "cost_optimization"));

  const patternData: PatternData = {
    bestProviderId: providerId,
    bestProviderName: providerName,
    avgScore: bestEfficiency[1].avgScore,
    avgLatency: 0,
    avgCost: bestEfficiency[1].avgCost,
  };

  if (existing.length > 0) {
    await db.update(selfLearningPatterns)
      .set({
        providerId,
        confidence: Math.min(1, bestEfficiency[1].count / 100),
        sampleSize: bestEfficiency[1].count,
        patternData,
        recommendation: `${providerName} offers best cost efficiency: ${bestEfficiency[1].avgScore.toFixed(1)}/10 quality at $${bestEfficiency[1].avgCost.toFixed(4)}/req`,
      })
      .where(eq(selfLearningPatterns.id, existing[0].id));
  } else {
    await db.insert(selfLearningPatterns).values({
      patternType: "cost_optimization",
      category: "global",
      providerId,
      confidence: Math.min(1, bestEfficiency[1].count / 100),
      sampleSize: bestEfficiency[1].count,
      patternData,
      recommendation: `${providerName} offers best cost efficiency: ${bestEfficiency[1].avgScore.toFixed(1)}/10 quality at $${bestEfficiency[1].avgCost.toFixed(4)}/req`,
      isActive: true,
    });
  }
}

async function analyzeErrorPatterns(): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const recentResponses = await db.select().from(responses)
    .orderBy(desc(responses.createdAt))
    .limit(1000);

  const errorsByProvider: Record<number, { errors: number; total: number; errorTypes: Record<string, number> }> = {};

  for (const resp of recentResponses) {
    const pid = resp.providerId || 0;
    if (!errorsByProvider[pid]) {
      errorsByProvider[pid] = { errors: 0, total: 0, errorTypes: {} };
    }
    errorsByProvider[pid].total += 1;
    if (resp.error) {
      errorsByProvider[pid].errors += 1;
      const errorType = resp.error.includes("timeout") ? "timeout"
        : resp.error.includes("rate") ? "rate_limit"
        : resp.error.includes("auth") ? "auth"
        : "other";
      errorsByProvider[pid].errorTypes[errorType] = (errorsByProvider[pid].errorTypes[errorType] || 0) + 1;
    }
  }

  for (const [pid, data] of Object.entries(errorsByProvider)) {
    if (data.total < learningConfig.minSampleSize) continue;
    const errorRate = data.errors / data.total;
    if (errorRate < 0.1) continue; // only flag if >10% error rate

    const providerId = Number(pid);
    const providerRows = await db.select().from(providers).where(eq(providers.id, providerId));
    const providerName = providerRows[0]?.name || `Provider #${providerId}`;

    const existing = await db.select().from(selfLearningPatterns)
      .where(and(
        eq(selfLearningPatterns.patternType, "error_pattern"),
        eq(selfLearningPatterns.providerId, providerId)
      ));

    const patternData = {
      bestProviderId: providerId,
      bestProviderName: providerName,
      avgScore: 0,
      avgLatency: 0,
      avgCost: 0,
      errorRate,
      errorTypes: data.errorTypes,
    };

    if (existing.length > 0) {
      await db.update(selfLearningPatterns)
        .set({
          confidence: errorRate,
          sampleSize: data.total,
          patternData,
          recommendation: `${providerName} has ${(errorRate * 100).toFixed(1)}% error rate. Consider reducing priority or investigating.`,
        })
        .where(eq(selfLearningPatterns.id, existing[0].id));
    } else {
      await db.insert(selfLearningPatterns).values({
        patternType: "error_pattern",
        category: "reliability",
        providerId,
        confidence: errorRate,
        sampleSize: data.total,
        patternData,
        recommendation: `${providerName} has ${(errorRate * 100).toFixed(1)}% error rate. Consider reducing priority or investigating.`,
        isActive: true,
      });
    }
  }
}

// ─── Learning Action Logger ─────────────────────────────────────────

async function logLearningAction(
  patternId: number | null,
  action: string,
  details: Record<string, unknown>,
  impact: LearningImpact | null
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db.insert(selfLearningLog).values({
    patternId,
    action: action as any,
    details,
    impact,
  });
}

// ─── Main Analysis Cycle ────────────────────────────────────────────

export async function runAnalysisCycle(): Promise<{ patternsCreated: number; patternsUpdated: number }> {
  if (isAnalyzing) return { patternsCreated: 0, patternsUpdated: 0 };
  isAnalyzing = true;

  try {
    const db = await getDb();
    if (!db) return { patternsCreated: 0, patternsUpdated: 0 };

    const beforeCount = (await db.select().from(selfLearningPatterns)).length;

    await analyzeModelPreferences();
    await analyzeCostOptimization();
    await analyzeErrorPatterns();

    const afterCount = (await db.select().from(selfLearningPatterns)).length;

    return {
      patternsCreated: Math.max(0, afterCount - beforeCount),
      patternsUpdated: beforeCount,
    };
  } finally {
    isAnalyzing = false;
  }
}

// ─── Routing Recommendation ─────────────────────────────────────────

export async function getRoutingRecommendation(prompt: string): Promise<{
  recommendedProviderId: number | null;
  confidence: number;
  reason: string;
  pattern: SelfLearningPattern | null;
}> {
  const db = await getDb();
  if (!db) return { recommendedProviderId: null, confidence: 0, reason: "Database not available", pattern: null };

  const classification = classifyPrompt(prompt);

  // Look for active pattern matching this category
  const patterns = await db.select().from(selfLearningPatterns)
    .where(and(
      eq(selfLearningPatterns.patternType, "model_preference"),
      eq(selfLearningPatterns.category, classification.category),
      eq(selfLearningPatterns.isActive, true)
    ))
    .orderBy(desc(selfLearningPatterns.confidence))
    .limit(1);

  if (patterns.length > 0 && patterns[0].confidence >= learningConfig.confidenceThreshold) {
    const pattern = patterns[0];
    const data = pattern.patternData as PatternData;

    // Increment applied count
    await db.update(selfLearningPatterns)
      .set({ appliedCount: sql`${selfLearningPatterns.appliedCount} + 1` })
      .where(eq(selfLearningPatterns.id, pattern.id));

    return {
      recommendedProviderId: data.bestProviderId || null,
      confidence: pattern.confidence,
      reason: pattern.recommendation || `Best for ${classification.category}`,
      pattern,
    };
  }

  return {
    recommendedProviderId: null,
    confidence: 0,
    reason: `No learned pattern for category "${classification.category}" yet`,
    pattern: null,
  };
}

// ─── Record Feedback ────────────────────────────────────────────────

export async function recordFeedback(requestId: number, providerId: number, score: number, feedback?: string): Promise<void> {
  const db = await getDb();
  if (!db) return;

  // Find related pattern
  const req = await db.select().from(requests).where(eq(requests.id, requestId));
  if (req.length === 0) return;

  const classification = classifyPrompt(req[0].prompt || "");

  const patterns = await db.select().from(selfLearningPatterns)
    .where(and(
      eq(selfLearningPatterns.category, classification.category),
      eq(selfLearningPatterns.providerId, providerId)
    ));

  if (patterns.length > 0) {
    const pattern = patterns[0];
    const newSuccessRate = (pattern.successRate * pattern.appliedCount + (score >= 7 ? 1 : 0)) / (pattern.appliedCount + 1);

    await db.update(selfLearningPatterns)
      .set({ successRate: newSuccessRate })
      .where(eq(selfLearningPatterns.id, pattern.id));

    await logLearningAction(pattern.id, "feedback_applied", { requestId, providerId, score, feedback }, null);
  }
}

// ─── Lifecycle ──────────────────────────────────────────────────────

export function startSelfLearning(): void {
  if (analysisTimer) return;
  analysisTimer = setInterval(() => {
    runAnalysisCycle().catch(err => console.error("[SelfLearning] Analysis cycle error:", err));
  }, learningConfig.analysisIntervalMs);
  console.log(`[SelfLearning] Started with interval ${learningConfig.analysisIntervalMs}ms`);
}

export function stopSelfLearning(): void {
  if (analysisTimer) {
    clearInterval(analysisTimer);
    analysisTimer = null;
  }
  console.log("[SelfLearning] Stopped");
}

export function isSelfLearningRunning(): boolean {
  return analysisTimer !== null;
}

export function getSelfLearningConfig(): LearningConfig {
  return { ...learningConfig };
}

export function updateSelfLearningConfig(config: Partial<LearningConfig>): LearningConfig {
  learningConfig = { ...learningConfig, ...config };
  if (analysisTimer) {
    stopSelfLearning();
    startSelfLearning();
  }
  return { ...learningConfig };
}

// ─── Query Functions ────────────────────────────────────────────────

export async function getPatterns(limit = 50) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(selfLearningPatterns).orderBy(desc(selfLearningPatterns.lastUpdated)).limit(limit);
}

export async function getPattern(id: number) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(selfLearningPatterns).where(eq(selfLearningPatterns.id, id));
  return rows[0] || null;
}

export async function getLearningLog(limit = 100) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(selfLearningLog).orderBy(desc(selfLearningLog.createdAt)).limit(limit);
}

export async function getSelfLearningStats() {
  const db = await getDb();
  if (!db) return {
    totalPatterns: 0, activePatterns: 0, totalApplied: 0,
    avgConfidence: 0, avgSuccessRate: 0, isRunning: isSelfLearningRunning(),
  };

  const patterns = await db.select().from(selfLearningPatterns);
  const active = patterns.filter(p => p.isActive);
  const totalApplied = patterns.reduce((s, p) => s + p.appliedCount, 0);
  const avgConfidence = patterns.reduce((s, p) => s + p.confidence, 0) / Math.max(patterns.length, 1);
  const avgSuccessRate = active.reduce((s, p) => s + p.successRate, 0) / Math.max(active.length, 1);

  return {
    totalPatterns: patterns.length,
    activePatterns: active.length,
    totalApplied,
    avgConfidence,
    avgSuccessRate,
    isRunning: isSelfLearningRunning(),
  };
}
