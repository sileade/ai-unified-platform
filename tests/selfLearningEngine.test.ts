/**
 * Unit Tests — Self-Learning Engine
 * Tests pure functions: pattern detection, scoring, recommendations
 */
import { describe, it, expect } from 'vitest';

// ─── Extracted pure functions ──────────────────────────────────────

function classifyRequestPattern(prompt: string): {
  category: string;
  complexity: "simple" | "moderate" | "complex";
  estimatedTokens: number;
} {
  const lower = prompt.toLowerCase();
  let category = "general";
  let complexity: "simple" | "moderate" | "complex" = "moderate";

  if (/\b(code|function|class|implement|debug|fix|refactor)\b/.test(lower)) category = "coding";
  else if (/(translate|перевод|переведи)/.test(lower)) category = "translation";
  else if (/(summarize|summary|кратко|краткое|резюме)/.test(lower)) category = "summarization";
  else if (/(analyze|analysis|анализ|разбор)/.test(lower)) category = "analysis";
  else if (/(write|essay|article|blog|статья|напиши)/.test(lower)) category = "writing";
  else if (/(explain|what is|how does|почему|как работает)/.test(lower)) category = "explanation";
  else if (/(math|calculate|equation|формула|вычисл)/.test(lower)) category = "math";
  else if (/(creative|story|poem|imagine|придумай|история)/.test(lower)) category = "creative";

  const length = prompt.length;
  if (length < 50) complexity = "simple";
  else if (length < 500) complexity = "moderate";
  else complexity = "complex";

  const estimatedTokens = Math.ceil(length / 4);

  return { category, complexity, estimatedTokens };
}

interface ProviderPerformance {
  providerId: number;
  providerName: string;
  avgQuality: number;
  avgLatency: number;
  avgCost: number;
  successRate: number;
  requestCount: number;
}

function generateRecommendations(
  performances: ProviderPerformance[],
  category: string
): string[] {
  const recommendations: string[] = [];

  if (performances.length === 0) {
    recommendations.push("No provider performance data available. Run more requests to build learning data.");
    return recommendations;
  }

  const sorted = [...performances].sort((a, b) => b.avgQuality - a.avgQuality);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];

  if (best && best.avgQuality > 7) {
    recommendations.push(
      `Provider "${best.providerName}" shows highest quality (${best.avgQuality.toFixed(1)}/10) for ${category} tasks. Consider routing more traffic to it.`
    );
  }

  if (worst && worst.avgQuality < 5 && sorted.length > 1) {
    recommendations.push(
      `Provider "${worst.providerName}" has low quality (${worst.avgQuality.toFixed(1)}/10). Consider reducing its traffic share or removing it from ${category} routing.`
    );
  }

  const cheapest = [...performances].sort((a, b) => a.avgCost - b.avgCost)[0];
  const fastest = [...performances].sort((a, b) => a.avgLatency - b.avgLatency)[0];

  if (cheapest && cheapest.providerId !== best?.providerId) {
    recommendations.push(
      `For cost optimization: "${cheapest.providerName}" is cheapest ($${cheapest.avgCost.toFixed(4)}/req) with quality ${cheapest.avgQuality.toFixed(1)}/10.`
    );
  }

  if (fastest && fastest.providerId !== best?.providerId) {
    recommendations.push(
      `For speed optimization: "${fastest.providerName}" is fastest (${fastest.avgLatency.toFixed(0)}ms) with quality ${fastest.avgQuality.toFixed(1)}/10.`
    );
  }

  const unreliable = performances.filter(p => p.successRate < 0.9);
  for (const p of unreliable) {
    recommendations.push(
      `Warning: "${p.providerName}" has ${(p.successRate * 100).toFixed(0)}% success rate. Investigate connection issues.`
    );
  }

  return recommendations;
}

function calculateOptimalWeights(performances: ProviderPerformance[]): Record<number, number> {
  if (performances.length === 0) return {};

  const totalScore = performances.reduce((s, p) => {
    const score = p.avgQuality * p.successRate * (1 / Math.max(p.avgLatency, 1));
    return s + score;
  }, 0);

  const weights: Record<number, number> = {};
  for (const p of performances) {
    const score = p.avgQuality * p.successRate * (1 / Math.max(p.avgLatency, 1));
    weights[p.providerId] = totalScore > 0 ? score / totalScore : 1 / performances.length;
  }

  return weights;
}

// ─── Tests ─────────────────────────────────────────────────────────

describe('classifyRequestPattern', () => {
  it('should classify coding requests', () => {
    expect(classifyRequestPattern('Write a function to sort an array').category).toBe('coding');
    expect(classifyRequestPattern('Debug this code please').category).toBe('coding');
    expect(classifyRequestPattern('Refactor the class').category).toBe('coding');
  });

  it('should classify translation requests', () => {
    expect(classifyRequestPattern('Translate this to French').category).toBe('translation');
    expect(classifyRequestPattern('переведи на английский').category).toBe('translation');
    expect(classifyRequestPattern('перевод текста').category).toBe('translation');
  });

  it('should classify summarization requests', () => {
    expect(classifyRequestPattern('Summarize this article').category).toBe('summarization');
    expect(classifyRequestPattern('дай краткое содержание').category).toBe('summarization');
  });

  it('should classify analysis requests', () => {
    expect(classifyRequestPattern('Analyze this data').category).toBe('analysis');
    expect(classifyRequestPattern('сделай анализ рынка').category).toBe('analysis');
    expect(classifyRequestPattern('разбор кода').category).toBe('analysis');
  });

  it('should default to general for unrecognized patterns', () => {
    expect(classifyRequestPattern('Hello there').category).toBe('general');
  });

  it('should detect simple complexity for short prompts', () => {
    expect(classifyRequestPattern('Hi').complexity).toBe('simple');
  });

  it('should detect moderate complexity for medium prompts', () => {
    const medium = 'A'.repeat(100);
    expect(classifyRequestPattern(medium).complexity).toBe('moderate');
  });

  it('should detect complex complexity for long prompts', () => {
    const long = 'A'.repeat(600);
    expect(classifyRequestPattern(long).complexity).toBe('complex');
  });

  it('should estimate tokens as ~length/4', () => {
    const result = classifyRequestPattern('Hello world');
    expect(result.estimatedTokens).toBe(Math.ceil('Hello world'.length / 4));
  });
});

describe('generateRecommendations', () => {
  const performances: ProviderPerformance[] = [
    { providerId: 1, providerName: 'GPT-4', avgQuality: 9, avgLatency: 2000, avgCost: 0.05, successRate: 0.99, requestCount: 100 },
    { providerId: 2, providerName: 'Claude', avgQuality: 8.5, avgLatency: 1500, avgCost: 0.03, successRate: 0.97, requestCount: 80 },
    { providerId: 3, providerName: 'Local', avgQuality: 4, avgLatency: 500, avgCost: 0.001, successRate: 0.85, requestCount: 50 },
  ];

  it('should return message when no data available', () => {
    const recs = generateRecommendations([], 'general');
    expect(recs).toHaveLength(1);
    expect(recs[0]).toContain('No provider performance data');
  });

  it('should recommend best quality provider', () => {
    const recs = generateRecommendations(performances, 'coding');
    expect(recs.some(r => r.includes('GPT-4') && r.includes('highest quality'))).toBe(true);
  });

  it('should warn about low quality providers', () => {
    const recs = generateRecommendations(performances, 'coding');
    expect(recs.some(r => r.includes('Local') && r.includes('low quality'))).toBe(true);
  });

  it('should suggest cheapest provider', () => {
    const recs = generateRecommendations(performances, 'coding');
    expect(recs.some(r => r.includes('Local') && r.includes('cheapest'))).toBe(true);
  });

  it('should warn about unreliable providers', () => {
    const recs = generateRecommendations(performances, 'coding');
    expect(recs.some(r => r.includes('Local') && r.includes('success rate'))).toBe(true);
  });
});

describe('calculateOptimalWeights', () => {
  it('should return empty for no performances', () => {
    expect(calculateOptimalWeights([])).toEqual({});
  });

  it('should return equal weights for identical performances', () => {
    const equal: ProviderPerformance[] = [
      { providerId: 1, providerName: 'A', avgQuality: 5, avgLatency: 1000, avgCost: 0.01, successRate: 1, requestCount: 10 },
      { providerId: 2, providerName: 'B', avgQuality: 5, avgLatency: 1000, avgCost: 0.01, successRate: 1, requestCount: 10 },
    ];
    const weights = calculateOptimalWeights(equal);
    expect(weights[1]).toBeCloseTo(0.5, 1);
    expect(weights[2]).toBeCloseTo(0.5, 1);
  });

  it('should give higher weight to better performing providers', () => {
    const mixed: ProviderPerformance[] = [
      { providerId: 1, providerName: 'Good', avgQuality: 9, avgLatency: 500, avgCost: 0.01, successRate: 0.99, requestCount: 100 },
      { providerId: 2, providerName: 'Bad', avgQuality: 3, avgLatency: 3000, avgCost: 0.01, successRate: 0.7, requestCount: 50 },
    ];
    const weights = calculateOptimalWeights(mixed);
    expect(weights[1]).toBeGreaterThan(weights[2]);
  });

  it('should sum weights to 1', () => {
    const perfs: ProviderPerformance[] = [
      { providerId: 1, providerName: 'A', avgQuality: 8, avgLatency: 1000, avgCost: 0.01, successRate: 0.95, requestCount: 50 },
      { providerId: 2, providerName: 'B', avgQuality: 6, avgLatency: 2000, avgCost: 0.02, successRate: 0.90, requestCount: 30 },
      { providerId: 3, providerName: 'C', avgQuality: 7, avgLatency: 500, avgCost: 0.005, successRate: 0.98, requestCount: 70 },
    ];
    const weights = calculateOptimalWeights(perfs);
    const sum = Object.values(weights).reduce((s, w) => s + w, 0);
    expect(sum).toBeCloseTo(1, 5);
  });
});
