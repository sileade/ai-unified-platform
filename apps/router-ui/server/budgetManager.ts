/**
 * AI Neural Router v2.4 — Budget Manager
 * 
 * Intelligent cost tracking and budget enforcement for all AI providers.
 * Features: per-provider budgets, daily/monthly limits, cost prediction,
 *           automatic throttling, alerts, cost optimization recommendations.
 */

// ============ Types ============

export interface BudgetConfig {
  enabled: boolean;
  dailyLimitUsd: number;
  monthlyLimitUsd: number;
  perProviderLimits: Record<string, { dailyUsd: number; monthlyUsd: number }>;
  alertThresholds: number[];  // e.g. [0.5, 0.8, 0.95] = alert at 50%, 80%, 95%
  autoThrottleAt: number;     // throttle at this % of budget (e.g. 0.9)
  blockAt: number;            // block requests at this % (e.g. 1.0)
  preferCheaperOnThrottle: boolean;
}

export interface CostRecord {
  id: string;
  providerId: number;
  providerName: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  timestamp: Date;
  requestId: string;
}

export interface BudgetStatus {
  dailySpentUsd: number;
  dailyLimitUsd: number;
  dailyRemainingUsd: number;
  dailyUsagePercent: number;
  monthlySpentUsd: number;
  monthlyLimitUsd: number;
  monthlyRemainingUsd: number;
  monthlyUsagePercent: number;
  isThrottled: boolean;
  isBlocked: boolean;
  activeAlerts: string[];
  topProviders: Array<{ name: string; spent: number; percent: number }>;
}

export interface CostPrediction {
  estimatedDailyCostUsd: number;
  estimatedMonthlyCostUsd: number;
  projectedOverage: number;
  recommendation: string;
  confidence: number;
}

// ============ Pricing Database ============

const MODEL_PRICING: Record<string, { promptPer1k: number; completionPer1k: number }> = {
  // OpenAI
  "gpt-4o": { promptPer1k: 0.005, completionPer1k: 0.015 },
  "gpt-4o-mini": { promptPer1k: 0.00015, completionPer1k: 0.0006 },
  "gpt-4-turbo": { promptPer1k: 0.01, completionPer1k: 0.03 },
  "gpt-4": { promptPer1k: 0.03, completionPer1k: 0.06 },
  "gpt-3.5-turbo": { promptPer1k: 0.0005, completionPer1k: 0.0015 },
  "o1": { promptPer1k: 0.015, completionPer1k: 0.06 },
  "o1-mini": { promptPer1k: 0.003, completionPer1k: 0.012 },
  "o3-mini": { promptPer1k: 0.0011, completionPer1k: 0.0044 },
  // Anthropic
  "claude-3-5-sonnet-20241022": { promptPer1k: 0.003, completionPer1k: 0.015 },
  "claude-3-5-haiku-20241022": { promptPer1k: 0.001, completionPer1k: 0.005 },
  "claude-3-opus-20240229": { promptPer1k: 0.015, completionPer1k: 0.075 },
  "claude-4-sonnet": { promptPer1k: 0.003, completionPer1k: 0.015 },
  // Google
  "gemini-2.0-flash": { promptPer1k: 0.0001, completionPer1k: 0.0004 },
  "gemini-2.0-pro": { promptPer1k: 0.00125, completionPer1k: 0.005 },
  "gemini-1.5-pro": { promptPer1k: 0.00125, completionPer1k: 0.005 },
  "gemini-1.5-flash": { promptPer1k: 0.000075, completionPer1k: 0.0003 },
  // Mistral
  "mistral-large-latest": { promptPer1k: 0.002, completionPer1k: 0.006 },
  "mistral-small-latest": { promptPer1k: 0.0002, completionPer1k: 0.0006 },
  "codestral-latest": { promptPer1k: 0.0003, completionPer1k: 0.0009 },
  // Groq
  "llama-3.3-70b-versatile": { promptPer1k: 0.00059, completionPer1k: 0.00079 },
  "llama-3.1-8b-instant": { promptPer1k: 0.00005, completionPer1k: 0.00008 },
  "mixtral-8x7b-32768": { promptPer1k: 0.00024, completionPer1k: 0.00024 },
  // Local (free)
  "phi-3-mini": { promptPer1k: 0, completionPer1k: 0 },
  "tinyllama": { promptPer1k: 0, completionPer1k: 0 },
  "qwen2-0.5b": { promptPer1k: 0, completionPer1k: 0 },
  "gemma-2b": { promptPer1k: 0, completionPer1k: 0 },
};

// ============ State ============

let budgetConfig: BudgetConfig = {
  enabled: true,
  dailyLimitUsd: parseFloat(process.env.BUDGET_LIMIT_DAILY || "10.0"),
  monthlyLimitUsd: parseFloat(process.env.BUDGET_LIMIT_MONTHLY || "100.0"),
  perProviderLimits: {},
  alertThresholds: [0.5, 0.8, 0.95],
  autoThrottleAt: 0.9,
  blockAt: 1.0,
  preferCheaperOnThrottle: true,
};

const costRecords: CostRecord[] = [];
const MAX_RECORDS = 10000;
const activeAlerts: Set<string> = new Set();

// ============ Core Functions ============

export function calculateCost(model: string, promptTokens: number, completionTokens: number): number {
  const pricing = MODEL_PRICING[model] || MODEL_PRICING["gpt-4o-mini"];
  return (promptTokens / 1000) * pricing.promptPer1k + (completionTokens / 1000) * pricing.completionPer1k;
}

export function recordCost(record: Omit<CostRecord, "id" | "costUsd" | "timestamp">): CostRecord {
  const cost = calculateCost(record.model, record.promptTokens, record.completionTokens);
  const fullRecord: CostRecord = {
    ...record,
    id: `cost-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    costUsd: cost,
    timestamp: new Date(),
  };

  costRecords.unshift(fullRecord);
  if (costRecords.length > MAX_RECORDS) costRecords.pop();

  // Check alerts
  checkBudgetAlerts();

  return fullRecord;
}

export function canMakeRequest(estimatedModel?: string, estimatedTokens?: number): { allowed: boolean; reason?: string; suggestion?: string } {
  if (!budgetConfig.enabled) return { allowed: true };

  const status = getBudgetStatus();

  if (status.isBlocked) {
    return {
      allowed: false,
      reason: `Daily budget exhausted (${status.dailyUsagePercent.toFixed(0)}%)`,
      suggestion: "Use local models (Ollama) or wait for budget reset at midnight UTC",
    };
  }

  if (status.isThrottled && estimatedModel) {
    const pricing = MODEL_PRICING[estimatedModel];
    if (pricing && pricing.promptPer1k > 0.001) {
      return {
        allowed: true,
        reason: "Budget throttled — redirecting to cheaper model",
        suggestion: findCheaperAlternative(estimatedModel),
      };
    }
  }

  return { allowed: true };
}

function findCheaperAlternative(model: string): string {
  const currentPricing = MODEL_PRICING[model];
  if (!currentPricing) return model;

  const alternatives = Object.entries(MODEL_PRICING)
    .filter(([_, p]) => p.promptPer1k < currentPricing.promptPer1k && p.promptPer1k > 0)
    .sort((a, b) => a[1].promptPer1k - b[1].promptPer1k);

  if (alternatives.length > 0) return alternatives[0][0];
  return "phi-3-mini"; // fallback to local
}

export function getBudgetStatus(): BudgetStatus {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const dailyRecords = costRecords.filter(r => r.timestamp >= todayStart);
  const monthlyRecords = costRecords.filter(r => r.timestamp >= monthStart);

  const dailySpent = dailyRecords.reduce((sum, r) => sum + r.costUsd, 0);
  const monthlySpent = monthlyRecords.reduce((sum, r) => sum + r.costUsd, 0);

  const dailyPercent = budgetConfig.dailyLimitUsd > 0 ? dailySpent / budgetConfig.dailyLimitUsd : 0;
  const monthlyPercent = budgetConfig.monthlyLimitUsd > 0 ? monthlySpent / budgetConfig.monthlyLimitUsd : 0;

  // Top providers
  const providerSpending = new Map<string, number>();
  monthlyRecords.forEach(r => {
    providerSpending.set(r.providerName, (providerSpending.get(r.providerName) || 0) + r.costUsd);
  });
  const topProviders = Array.from(providerSpending.entries())
    .map(([name, spent]) => ({ name, spent, percent: monthlySpent > 0 ? (spent / monthlySpent) * 100 : 0 }))
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 5);

  return {
    dailySpentUsd: Math.round(dailySpent * 10000) / 10000,
    dailyLimitUsd: budgetConfig.dailyLimitUsd,
    dailyRemainingUsd: Math.max(0, Math.round((budgetConfig.dailyLimitUsd - dailySpent) * 10000) / 10000),
    dailyUsagePercent: Math.round(dailyPercent * 10000) / 100,
    monthlySpentUsd: Math.round(monthlySpent * 10000) / 10000,
    monthlyLimitUsd: budgetConfig.monthlyLimitUsd,
    monthlyRemainingUsd: Math.max(0, Math.round((budgetConfig.monthlyLimitUsd - monthlySpent) * 10000) / 10000),
    monthlyUsagePercent: Math.round(monthlyPercent * 10000) / 100,
    isThrottled: dailyPercent >= budgetConfig.autoThrottleAt,
    isBlocked: dailyPercent >= budgetConfig.blockAt,
    activeAlerts: Array.from(activeAlerts),
    topProviders,
  };
}

export function predictCosts(): CostPrediction {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const hoursPassed = (now.getTime() - todayStart.getTime()) / (1000 * 60 * 60);

  const todayRecords = costRecords.filter(r => r.timestamp >= todayStart);
  const todaySpent = todayRecords.reduce((sum, r) => sum + r.costUsd, 0);

  const hourlyRate = hoursPassed > 0 ? todaySpent / hoursPassed : 0;
  const estimatedDaily = hourlyRate * 24;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const estimatedMonthly = estimatedDaily * daysInMonth;

  const projectedOverage = Math.max(0, estimatedMonthly - budgetConfig.monthlyLimitUsd);

  let recommendation = "Budget is on track.";
  if (projectedOverage > 0) {
    recommendation = `Projected to exceed monthly budget by $${projectedOverage.toFixed(2)}. Consider switching to cheaper models or enabling local AI.`;
  } else if (estimatedMonthly > budgetConfig.monthlyLimitUsd * 0.8) {
    recommendation = "Approaching 80% of monthly budget. Monitor closely or reduce usage of expensive models.";
  }

  return {
    estimatedDailyCostUsd: Math.round(estimatedDaily * 10000) / 10000,
    estimatedMonthlyCostUsd: Math.round(estimatedMonthly * 100) / 100,
    projectedOverage: Math.round(projectedOverage * 100) / 100,
    recommendation,
    confidence: Math.min(hoursPassed / 8, 1), // confidence grows with more data
  };
}

function checkBudgetAlerts(): void {
  const status = getBudgetStatus();
  
  for (const threshold of budgetConfig.alertThresholds) {
    const alertKey = `daily-${Math.round(threshold * 100)}`;
    if (status.dailyUsagePercent / 100 >= threshold && !activeAlerts.has(alertKey)) {
      activeAlerts.add(alertKey);
    }
  }
}

export function getCostHistory(limit = 100): CostRecord[] {
  return costRecords.slice(0, limit);
}

export function getCostByProvider(days = 30): Record<string, number> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const result: Record<string, number> = {};
  
  costRecords
    .filter(r => r.timestamp >= since)
    .forEach(r => {
      result[r.providerName] = (result[r.providerName] || 0) + r.costUsd;
    });

  return result;
}

export function getCostByModel(days = 30): Record<string, number> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const result: Record<string, number> = {};
  
  costRecords
    .filter(r => r.timestamp >= since)
    .forEach(r => {
      result[r.model] = (result[r.model] || 0) + r.costUsd;
    });

  return result;
}

export function getModelPricing(): typeof MODEL_PRICING {
  return { ...MODEL_PRICING };
}

export function getBudgetConfig(): BudgetConfig {
  return { ...budgetConfig };
}

export function updateBudgetConfig(updates: Partial<BudgetConfig>): BudgetConfig {
  budgetConfig = { ...budgetConfig, ...updates };
  activeAlerts.clear();
  return { ...budgetConfig };
}

export function resetDailyBudget(): void {
  activeAlerts.clear();
}
