/**
 * ═══════════════════════════════════════════════════════════════════════
 *  Parallel Inference Engine
 *  Sends the same prompt to multiple AI models simultaneously,
 *  compares results, and selects the best response based on strategy.
 * ═══════════════════════════════════════════════════════════════════════
 */

import { getDb } from "./db";
import { callProvider, type ProviderResponse } from "./providerAdapter";
import { parallelInferenceRuns, providers, type Provider } from "../drizzle/schema";
import { eq, inArray, desc } from "drizzle-orm";
import crypto from "crypto";

// ─── Types ──────────────────────────────────────────────────────────

export type ParallelStrategy = "best_quality" | "fastest" | "consensus" | "cost_optimal" | "custom";

export interface ParallelInferenceRequest {
  prompt: string;
  systemPrompt?: string;
  providerIds: number[];
  strategy: ParallelStrategy;
  timeoutMs?: number;
  customScorer?: (responses: ParallelResult[]) => number; // returns index of winner
}

export interface ParallelResult {
  providerId: number;
  providerName: string;
  content: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCost: number;
  error?: string;
  qualityScore: number; // 0-10
}

export interface ParallelInferenceResponse {
  runId: number;
  strategy: ParallelStrategy;
  winner: ParallelResult;
  allResults: ParallelResult[];
  consensusScore: number;
  totalLatencyMs: number;
  totalCost: number;
}

// ─── Quality Scoring ────────────────────────────────────────────────

function scoreResponseQuality(response: ProviderResponse): number {
  if (response.error) return 0;
  const content = response.content.trim();
  if (!content) return 0;

  let score = 5.0; // baseline

  // Length bonus (prefer substantive responses, penalize too short)
  if (content.length > 100) score += 1.0;
  if (content.length > 500) score += 0.5;
  if (content.length < 20) score -= 2.0;

  // Structure bonus (has paragraphs, lists, code blocks)
  if (content.includes("\n\n")) score += 0.5;
  if (/^\s*[-*]\s/m.test(content)) score += 0.3;
  if (content.includes("```")) score += 0.3;

  // Penalize repetition
  const words = content.toLowerCase().split(/\s+/);
  const uniqueWords = new Set(words);
  const uniqueRatio = uniqueWords.size / Math.max(words.length, 1);
  if (uniqueRatio < 0.3) score -= 2.0;

  // Latency bonus (faster is better, but not at cost of quality)
  if (response.latencyMs < 1000) score += 0.5;
  if (response.latencyMs < 500) score += 0.3;

  return Math.max(0, Math.min(10, score));
}

function estimateCost(provider: Provider, response: ProviderResponse): number {
  const inputCost = (provider.costPerInputToken || 0) * (response.promptTokens / 1000);
  const outputCost = (provider.costPerOutputToken || 0) * (response.completionTokens / 1000);
  return inputCost + outputCost;
}

// ─── Consensus Scoring ──────────────────────────────────────────────

function calculateConsensus(results: ParallelResult[]): number {
  const validResults = results.filter(r => !r.error && r.content.length > 0);
  if (validResults.length < 2) return 0;

  // Simple word-overlap based consensus
  const wordSets = validResults.map(r => {
    const words = r.content.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    return new Set(words);
  });

  let totalOverlap = 0;
  let comparisons = 0;

  for (let i = 0; i < wordSets.length; i++) {
    for (let j = i + 1; j < wordSets.length; j++) {
      const intersection = [...wordSets[i]].filter(w => wordSets[j].has(w));
      const union = new Set([...wordSets[i], ...wordSets[j]]);
      totalOverlap += intersection.length / Math.max(union.size, 1);
      comparisons++;
    }
  }

  return comparisons > 0 ? totalOverlap / comparisons : 0;
}

// ─── Strategy Selection ─────────────────────────────────────────────

function selectWinner(results: ParallelResult[], strategy: ParallelStrategy): number {
  const validResults = results.map((r, i) => ({ ...r, index: i })).filter(r => !r.error);
  if (validResults.length === 0) return 0;

  switch (strategy) {
    case "fastest":
      return validResults.reduce((best, r) => r.latencyMs < best.latencyMs ? r : best).index;

    case "cost_optimal":
      return validResults.reduce((best, r) => r.estimatedCost < best.estimatedCost ? r : best).index;

    case "consensus": {
      // Pick the response most similar to others
      const scores = validResults.map((r, i) => {
        let similarity = 0;
        const words = new Set(r.content.toLowerCase().split(/\s+/).filter(w => w.length > 3));
        for (let j = 0; j < validResults.length; j++) {
          if (i === j) continue;
          const otherWords = new Set(validResults[j].content.toLowerCase().split(/\s+/).filter(w => w.length > 3));
          const intersection = [...words].filter(w => otherWords.has(w));
          similarity += intersection.length / Math.max(new Set([...words, ...otherWords]).size, 1);
        }
        return { index: r.index, similarity };
      });
      return scores.reduce((best, s) => s.similarity > best.similarity ? s : best).index;
    }

    case "best_quality":
    default:
      return validResults.reduce((best, r) => r.qualityScore > best.qualityScore ? r : best).index;
  }
}

// ─── Main Parallel Inference Function ───────────────────────────────

export async function runParallelInference(request: ParallelInferenceRequest): Promise<ParallelInferenceResponse> {
  const db = await getDb();
  const startTime = Date.now();
  const promptHash = crypto.createHash("sha256").update(request.prompt).digest("hex").slice(0, 16);

  // Fetch providers
  let providerList: Provider[] = [];
  if (db) {
    providerList = await db.select().from(providers).where(inArray(providers.id, request.providerIds));
  }

  if (providerList.length === 0) {
    throw new Error("No valid providers found for parallel inference");
  }

  // Create run record
  let runId = 0;
  if (db) {
    const [inserted] = await db.insert(parallelInferenceRuns).values({
      requestHash: promptHash,
      prompt: request.prompt,
      systemPrompt: request.systemPrompt || null,
      strategy: request.strategy,
      providerIds: request.providerIds,
      status: "running",
    });
    runId = inserted.insertId;
  }

  // Send to all providers in parallel
  const promises = providerList.map(async (provider): Promise<ParallelResult> => {
    try {
      const response = await callProvider(provider, request.prompt, request.systemPrompt);
      return {
        providerId: provider.id,
        providerName: provider.name,
        content: response.content,
        latencyMs: response.latencyMs,
        promptTokens: response.promptTokens,
        completionTokens: response.completionTokens,
        totalTokens: response.totalTokens,
        estimatedCost: estimateCost(provider, response),
        error: response.error,
        qualityScore: scoreResponseQuality(response),
      };
    } catch (error) {
      return {
        providerId: provider.id,
        providerName: provider.name,
        content: "",
        latencyMs: Date.now() - startTime,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCost: 0,
        error: String(error),
        qualityScore: 0,
      };
    }
  });

  // Wait for all with optional timeout
  let results: ParallelResult[];
  if (request.timeoutMs) {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Parallel inference timeout")), request.timeoutMs)
    );
    results = await Promise.race([Promise.all(promises), timeout]);
  } else {
    results = await Promise.all(promises);
  }

  // Select winner
  const winnerIndex = request.customScorer
    ? request.customScorer(results)
    : selectWinner(results, request.strategy);

  const winner = results[winnerIndex] || results[0];
  const consensusScore = calculateConsensus(results);
  const totalLatencyMs = Date.now() - startTime;
  const totalCost = results.reduce((sum, r) => sum + r.estimatedCost, 0);

  // Update run record
  if (db && runId) {
    await db.update(parallelInferenceRuns)
      .set({
        results: results.map(r => ({
          providerId: r.providerId,
          providerName: r.providerName,
          latencyMs: r.latencyMs,
          tokens: r.totalTokens,
          score: r.qualityScore,
          cost: r.estimatedCost,
          error: r.error || null,
          contentPreview: r.content.slice(0, 200),
        })),
        winnerId: winner.providerId,
        winnerContent: winner.content,
        consensusScore,
        totalLatencyMs,
        totalCost,
        status: "completed",
      })
      .where(eq(parallelInferenceRuns.id, runId));
  }

  return {
    runId,
    strategy: request.strategy,
    winner,
    allResults: results,
    consensusScore,
    totalLatencyMs,
    totalCost,
  };
}

// ─── Query Functions ────────────────────────────────────────────────

export async function getParallelRuns(limit = 50) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(parallelInferenceRuns).orderBy(desc(parallelInferenceRuns.createdAt)).limit(limit);
}

export async function getParallelRun(id: number) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(parallelInferenceRuns).where(eq(parallelInferenceRuns.id, id));
  return rows[0] || null;
}

export async function getParallelStats() {
  const db = await getDb();
  if (!db) return { totalRuns: 0, avgConsensus: 0, avgLatency: 0, avgCost: 0, strategyBreakdown: {} };

  const runs = await db.select().from(parallelInferenceRuns).where(eq(parallelInferenceRuns.status, "completed"));

  const totalRuns = runs.length;
  const avgConsensus = runs.reduce((s, r) => s + (r.consensusScore || 0), 0) / Math.max(totalRuns, 1);
  const avgLatency = runs.reduce((s, r) => s + (r.totalLatencyMs || 0), 0) / Math.max(totalRuns, 1);
  const avgCost = runs.reduce((s, r) => s + (r.totalCost || 0), 0) / Math.max(totalRuns, 1);

  const strategyBreakdown: Record<string, number> = {};
  runs.forEach(r => {
    strategyBreakdown[r.strategy] = (strategyBreakdown[r.strategy] || 0) + 1;
  });

  return { totalRuns, avgConsensus, avgLatency, avgCost, strategyBreakdown };
}
