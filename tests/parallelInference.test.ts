/**
 * Unit Tests — Parallel Inference Engine
 * Tests pure functions without DB/provider dependencies
 */
import { describe, it, expect } from 'vitest';

// ─── Extracted pure functions for testing ──────────────────────────

function scoreResponseQuality(response: {
  error?: string;
  content: string;
  latencyMs: number;
}): number {
  if (response.error) return 0;
  const content = response.content.trim();
  if (!content) return 0;

  let score = 5.0;
  if (content.length > 100) score += 1.0;
  if (content.length > 500) score += 0.5;
  if (content.length < 20) score -= 2.0;

  if (content.includes("\n\n")) score += 0.5;
  if (/^\s*[-*]\s/m.test(content)) score += 0.3;
  if (content.includes("```")) score += 0.3;

  const words = content.toLowerCase().split(/\s+/);
  const uniqueWords = new Set(words);
  const uniqueRatio = uniqueWords.size / Math.max(words.length, 1);
  if (uniqueRatio < 0.3) score -= 2.0;

  if (response.latencyMs < 1000) score += 0.5;
  if (response.latencyMs < 500) score += 0.3;

  return Math.max(0, Math.min(10, score));
}

function calculateConsensus(results: Array<{ error?: string; content: string }>): number {
  const validResults = results.filter(r => !r.error && r.content.length > 0);
  if (validResults.length < 2) return 0;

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

type ParallelStrategy = "best_quality" | "fastest" | "consensus" | "cost_optimal" | "custom";

interface ParallelResult {
  providerId: number;
  providerName: string;
  content: string;
  latencyMs: number;
  estimatedCost: number;
  error?: string;
  qualityScore: number;
}

function selectWinner(results: ParallelResult[], strategy: ParallelStrategy): number {
  const validResults = results.map((r, i) => ({ ...r, index: i })).filter(r => !r.error);
  if (validResults.length === 0) return 0;

  switch (strategy) {
    case "fastest":
      return validResults.reduce((best, r) => r.latencyMs < best.latencyMs ? r : best).index;
    case "cost_optimal":
      return validResults.reduce((best, r) => r.estimatedCost < best.estimatedCost ? r : best).index;
    case "best_quality":
    default:
      return validResults.reduce((best, r) => r.qualityScore > best.qualityScore ? r : best).index;
  }
}

// ─── Tests ─────────────────────────────────────────────────────────

describe('scoreResponseQuality', () => {
  it('should return 0 for error responses', () => {
    expect(scoreResponseQuality({ error: 'timeout', content: 'some text', latencyMs: 100 })).toBe(0);
  });

  it('should return 0 for empty content', () => {
    expect(scoreResponseQuality({ content: '', latencyMs: 100 })).toBe(0);
    expect(scoreResponseQuality({ content: '   ', latencyMs: 100 })).toBe(0);
  });

  it('should penalize very short responses', () => {
    const shortScore = scoreResponseQuality({ content: 'Hello world', latencyMs: 100 });
    const longScore = scoreResponseQuality({ content: 'A'.repeat(150), latencyMs: 100 });
    expect(shortScore).toBeLessThan(longScore);
  });

  it('should give bonus for structured content', () => {
    const plain = scoreResponseQuality({ content: 'A'.repeat(150), latencyMs: 2000 });
    const structured = scoreResponseQuality({
      content: 'A'.repeat(100) + '\n\n' + '- item 1\n- item 2\n```code```',
      latencyMs: 2000,
    });
    expect(structured).toBeGreaterThan(plain);
  });

  it('should give bonus for fast responses', () => {
    const slow = scoreResponseQuality({ content: 'A'.repeat(150), latencyMs: 5000 });
    const fast = scoreResponseQuality({ content: 'A'.repeat(150), latencyMs: 300 });
    expect(fast).toBeGreaterThan(slow);
  });

  it('should penalize repetitive content', () => {
    const repetitive = scoreResponseQuality({
      content: 'word '.repeat(100),
      latencyMs: 1000,
    });
    const diverse = scoreResponseQuality({
      content: Array.from({ length: 100 }, (_, i) => `word${i}`).join(' '),
      latencyMs: 1000,
    });
    expect(diverse).toBeGreaterThan(repetitive);
  });

  it('should clamp score between 0 and 10', () => {
    const score = scoreResponseQuality({
      content: 'A'.repeat(1000) + '\n\n- list\n```code```',
      latencyMs: 100,
    });
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(10);
  });
});

describe('calculateConsensus', () => {
  it('should return 0 for less than 2 valid results', () => {
    expect(calculateConsensus([])).toBe(0);
    expect(calculateConsensus([{ content: 'hello world', error: undefined }])).toBe(0);
  });

  it('should return 0 if all results have errors', () => {
    expect(calculateConsensus([
      { content: 'hello', error: 'fail' },
      { content: 'world', error: 'fail' },
    ])).toBe(0);
  });

  it('should return high consensus for identical responses', () => {
    const consensus = calculateConsensus([
      { content: 'The quick brown fox jumps over the lazy dog' },
      { content: 'The quick brown fox jumps over the lazy dog' },
    ]);
    expect(consensus).toBe(1);
  });

  it('should return low consensus for completely different responses', () => {
    const consensus = calculateConsensus([
      { content: 'alpha beta gamma delta epsilon' },
      { content: 'zeta theta iota kappa lambda' },
    ]);
    expect(consensus).toBeLessThan(0.1);
  });

  it('should return moderate consensus for partially overlapping responses', () => {
    const consensus = calculateConsensus([
      { content: 'machine learning artificial intelligence neural network' },
      { content: 'machine learning deep learning neural architecture' },
    ]);
    expect(consensus).toBeGreaterThan(0.2);
    expect(consensus).toBeLessThan(0.9);
  });
});

describe('selectWinner', () => {
  const results: ParallelResult[] = [
    { providerId: 1, providerName: 'A', content: 'resp1', latencyMs: 500, estimatedCost: 0.01, qualityScore: 7 },
    { providerId: 2, providerName: 'B', content: 'resp2', latencyMs: 200, estimatedCost: 0.05, qualityScore: 9 },
    { providerId: 3, providerName: 'C', content: 'resp3', latencyMs: 800, estimatedCost: 0.002, qualityScore: 6 },
  ];

  it('should select highest quality for best_quality strategy', () => {
    expect(selectWinner(results, 'best_quality')).toBe(1); // B has score 9
  });

  it('should select fastest for fastest strategy', () => {
    expect(selectWinner(results, 'fastest')).toBe(1); // B has 200ms
  });

  it('should select cheapest for cost_optimal strategy', () => {
    expect(selectWinner(results, 'cost_optimal')).toBe(2); // C has $0.002
  });

  it('should return 0 if all results have errors', () => {
    const errorResults: ParallelResult[] = [
      { providerId: 1, providerName: 'A', content: '', latencyMs: 0, estimatedCost: 0, qualityScore: 0, error: 'fail' },
    ];
    expect(selectWinner(errorResults, 'best_quality')).toBe(0);
  });

  it('should skip errored results', () => {
    const mixedResults: ParallelResult[] = [
      { providerId: 1, providerName: 'A', content: '', latencyMs: 0, estimatedCost: 0, qualityScore: 0, error: 'fail' },
      { providerId: 2, providerName: 'B', content: 'ok', latencyMs: 100, estimatedCost: 0.01, qualityScore: 5 },
    ];
    expect(selectWinner(mixedResults, 'best_quality')).toBe(1);
  });
});
