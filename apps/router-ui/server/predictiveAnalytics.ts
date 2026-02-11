/**
 * AI Neural Router — ML-based Predictive Analytics
 * 
 * Time-series forecasting for load, quality, cost, and latency.
 * Uses exponential smoothing, linear regression, and anomaly detection.
 */

// ─── Types ──────────────────────────────────────────────────────────────────

export interface DataPoint {
  timestamp: Date;
  value: number;
}

export interface Prediction {
  metric: string;
  currentValue: number;
  predictedValues: PredictedPoint[];
  trend: 'rising' | 'falling' | 'stable';
  confidence: number;
  anomalies: Anomaly[];
  seasonality: SeasonalPattern | null;
  recommendations: string[];
}

export interface PredictedPoint {
  timestamp: Date;
  value: number;
  lower: number; // confidence interval lower
  upper: number; // confidence interval upper
}

export interface Anomaly {
  timestamp: Date;
  value: number;
  expected: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  type: 'spike' | 'drop' | 'drift' | 'pattern_break';
}

export interface SeasonalPattern {
  period: 'hourly' | 'daily' | 'weekly';
  peakHours: number[];
  troughHours: number[];
  amplitude: number;
}

export interface CapacityForecast {
  metric: string;
  currentUsage: number;
  maxCapacity: number;
  utilizationPercent: number;
  timeToExhaustion: Date | null;
  recommendation: string;
}

export interface CostForecast {
  daily: number;
  weekly: number;
  monthly: number;
  byProvider: Record<string, number>;
  savingsOpportunities: SavingsOpportunity[];
}

export interface SavingsOpportunity {
  description: string;
  estimatedSavings: number;
  effort: 'low' | 'medium' | 'high';
  action: string;
}

// ─── Statistical Functions ──────────────────────────────────────────────────

function mean(data: number[]): number {
  return data.reduce((s, v) => s + v, 0) / data.length;
}

function stdDev(data: number[]): number {
  const m = mean(data);
  return Math.sqrt(data.reduce((s, v) => s + (v - m) ** 2, 0) / data.length);
}

function linearRegression(data: DataPoint[]): { slope: number; intercept: number; r2: number } {
  const n = data.length;
  if (n < 2) return { slope: 0, intercept: data[0]?.value || 0, r2: 0 };

  const xs = data.map((_, i) => i);
  const ys = data.map(d => d.value);
  const xMean = mean(xs);
  const yMean = mean(ys);

  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - xMean) * (ys[i] - yMean);
    den += (xs[i] - xMean) ** 2;
  }

  const slope = den !== 0 ? num / den : 0;
  const intercept = yMean - slope * xMean;

  // R-squared
  const predicted = xs.map(x => slope * x + intercept);
  const ssRes = ys.reduce((s, y, i) => s + (y - predicted[i]) ** 2, 0);
  const ssTot = ys.reduce((s, y) => s + (y - yMean) ** 2, 0);
  const r2 = ssTot !== 0 ? 1 - ssRes / ssTot : 0;

  return { slope, intercept, r2 };
}

function exponentialSmoothing(data: number[], alpha: number = 0.3): number[] {
  if (data.length === 0) return [];
  const result = [data[0]];
  for (let i = 1; i < data.length; i++) {
    result.push(alpha * data[i] + (1 - alpha) * result[i - 1]);
  }
  return result;
}

function doubleExponentialSmoothing(data: number[], alpha: number = 0.3, beta: number = 0.1, horizon: number = 24): number[] {
  if (data.length < 2) return data;

  let level = data[0];
  let trend = data[1] - data[0];
  const smoothed: number[] = [level];

  for (let i = 1; i < data.length; i++) {
    const newLevel = alpha * data[i] + (1 - alpha) * (level + trend);
    const newTrend = beta * (newLevel - level) + (1 - beta) * trend;
    level = newLevel;
    trend = newTrend;
    smoothed.push(level);
  }

  // Forecast
  const forecast: number[] = [];
  for (let h = 1; h <= horizon; h++) {
    forecast.push(level + h * trend);
  }

  return [...smoothed, ...forecast];
}

function detectAnomalies(data: DataPoint[], threshold: number = 2.5): Anomaly[] {
  if (data.length < 10) return [];

  const values = data.map(d => d.value);
  const smoothed = exponentialSmoothing(values);
  const residuals = values.map((v, i) => v - smoothed[i]);
  const residStd = stdDev(residuals);
  const residMean = mean(residuals);

  const anomalies: Anomaly[] = [];
  for (let i = 0; i < data.length; i++) {
    const zScore = residStd !== 0 ? Math.abs((residuals[i] - residMean) / residStd) : 0;
    if (zScore > threshold) {
      const severity = zScore > 4 ? 'critical' : zScore > 3.5 ? 'high' : zScore > 3 ? 'medium' : 'low';
      const type = residuals[i] > 0 ? 'spike' : 'drop';
      anomalies.push({
        timestamp: data[i].timestamp,
        value: data[i].value,
        expected: smoothed[i],
        severity,
        type,
      });
    }
  }

  return anomalies;
}

function detectSeasonality(data: DataPoint[]): SeasonalPattern | null {
  if (data.length < 48) return null; // Need at least 2 days of hourly data

  const hourlyAvg: number[] = new Array(24).fill(0);
  const hourlyCounts: number[] = new Array(24).fill(0);

  for (const point of data) {
    const hour = point.timestamp.getHours();
    hourlyAvg[hour] += point.value;
    hourlyCounts[hour]++;
  }

  for (let i = 0; i < 24; i++) {
    hourlyAvg[i] = hourlyCounts[i] > 0 ? hourlyAvg[i] / hourlyCounts[i] : 0;
  }

  const avg = mean(hourlyAvg.filter(v => v > 0));
  const amplitude = (Math.max(...hourlyAvg) - Math.min(...hourlyAvg)) / avg;

  if (amplitude < 0.1) return null; // No significant seasonality

  const peakHours = hourlyAvg
    .map((v, i) => ({ hour: i, value: v }))
    .filter(h => h.value > avg * 1.2)
    .map(h => h.hour);

  const troughHours = hourlyAvg
    .map((v, i) => ({ hour: i, value: v }))
    .filter(h => h.value < avg * 0.8)
    .map(h => h.hour);

  return { period: 'daily', peakHours, troughHours, amplitude };
}

// ─── Predictive Analytics Engine ────────────────────────────────────────────

export class PredictiveAnalytics {
  private history: Map<string, DataPoint[]> = new Map();
  private maxHistorySize: number = 10000;

  // ─── Data Ingestion ───────────────────────────────────────────────

  addDataPoint(metric: string, value: number, timestamp?: Date): void {
    if (!this.history.has(metric)) this.history.set(metric, []);
    const points = this.history.get(metric)!;
    points.push({ timestamp: timestamp || new Date(), value });

    // Trim old data
    if (points.length > this.maxHistorySize) {
      points.splice(0, points.length - this.maxHistorySize);
    }
  }

  addBatch(metric: string, points: DataPoint[]): void {
    for (const p of points) {
      this.addDataPoint(metric, p.value, p.timestamp);
    }
  }

  // ─── Predictions ──────────────────────────────────────────────────

  predict(metric: string, horizonHours: number = 24): Prediction {
    const data = this.history.get(metric) || [];
    if (data.length < 5) {
      return {
        metric,
        currentValue: data.length > 0 ? data[data.length - 1].value : 0,
        predictedValues: [],
        trend: 'stable',
        confidence: 0,
        anomalies: [],
        seasonality: null,
        recommendations: ['Insufficient data for prediction. Need at least 5 data points.'],
      };
    }

    const values = data.map(d => d.value);
    const regression = linearRegression(data);
    const forecast = doubleExponentialSmoothing(values, 0.3, 0.1, horizonHours);
    const anomalies = detectAnomalies(data);
    const seasonality = detectSeasonality(data);

    // Generate predicted points
    const lastTimestamp = data[data.length - 1].timestamp.getTime();
    const hourMs = 3600000;
    const forecastValues = forecast.slice(data.length);
    const std = stdDev(values);

    const predictedValues: PredictedPoint[] = forecastValues.map((v, i) => ({
      timestamp: new Date(lastTimestamp + (i + 1) * hourMs),
      value: Math.max(0, v),
      lower: Math.max(0, v - 1.96 * std * Math.sqrt((i + 1) / data.length)),
      upper: v + 1.96 * std * Math.sqrt((i + 1) / data.length),
    }));

    // Determine trend
    const trend = regression.slope > 0.01 ? 'rising' : regression.slope < -0.01 ? 'falling' : 'stable';

    // Generate recommendations
    const recommendations = this.generateRecommendations(metric, trend, anomalies, seasonality, regression);

    return {
      metric,
      currentValue: values[values.length - 1],
      predictedValues,
      trend,
      confidence: Math.min(0.95, Math.max(0.1, regression.r2)),
      anomalies,
      seasonality,
      recommendations,
    };
  }

  // ─── Capacity Forecasting ─────────────────────────────────────────

  forecastCapacity(metric: string, maxCapacity: number): CapacityForecast {
    const prediction = this.predict(metric, 168); // 1 week
    const currentUsage = prediction.currentValue;
    const utilizationPercent = (currentUsage / maxCapacity) * 100;

    let timeToExhaustion: Date | null = null;
    for (const p of prediction.predictedValues) {
      if (p.value >= maxCapacity * 0.95) {
        timeToExhaustion = p.timestamp;
        break;
      }
    }

    let recommendation: string;
    if (utilizationPercent > 90) {
      recommendation = 'CRITICAL: Capacity nearly exhausted. Scale up immediately.';
    } else if (utilizationPercent > 75) {
      recommendation = 'WARNING: High utilization. Plan scaling within 24-48 hours.';
    } else if (timeToExhaustion) {
      const hoursLeft = (timeToExhaustion.getTime() - Date.now()) / 3600000;
      recommendation = `Capacity will be exhausted in ~${Math.round(hoursLeft)} hours. Plan ahead.`;
    } else {
      recommendation = 'Capacity is healthy. No immediate action needed.';
    }

    return { metric, currentUsage, maxCapacity, utilizationPercent, timeToExhaustion, recommendation };
  }

  // ─── Cost Forecasting ─────────────────────────────────────────────

  forecastCost(): CostForecast {
    const costData = this.history.get('total_cost') || [];
    const dailyCosts = this.aggregateDaily(costData);

    const avgDaily = dailyCosts.length > 0 ? mean(dailyCosts.map(d => d.value)) : 0;
    const prediction = this.predict('total_cost', 720); // 30 days

    const monthlyPredicted = prediction.predictedValues.reduce((sum, p) => sum + p.value, 0);

    // Per-provider costs
    const byProvider: Record<string, number> = {};
    for (const [key, data] of this.history.entries()) {
      if (key.startsWith('cost_provider_')) {
        const provider = key.replace('cost_provider_', '');
        const recent = data.slice(-720); // last 30 days
        byProvider[provider] = recent.reduce((sum, d) => sum + d.value, 0);
      }
    }

    // Savings opportunities
    const savingsOpportunities: SavingsOpportunity[] = [];

    if (avgDaily > 10) {
      savingsOpportunities.push({
        description: 'Enable semantic cache to reduce duplicate requests',
        estimatedSavings: avgDaily * 0.3 * 30,
        effort: 'low',
        action: 'Enable Query Optimizer cache with 0.92 similarity threshold',
      });
    }

    if (avgDaily > 50) {
      savingsOpportunities.push({
        description: 'Use prompt compression for verbose inputs',
        estimatedSavings: avgDaily * 0.15 * 30,
        effort: 'low',
        action: 'Enable AI prompt compression in Query Optimizer',
      });
    }

    const providerCosts = Object.entries(byProvider).sort((a, b) => b[1] - a[1]);
    if (providerCosts.length > 1 && providerCosts[0][1] > providerCosts[1][1] * 3) {
      savingsOpportunities.push({
        description: `Diversify from ${providerCosts[0][0]} — over-reliance on expensive provider`,
        estimatedSavings: providerCosts[0][1] * 0.2,
        effort: 'medium',
        action: 'Enable Load Distributor with cost-aware strategy',
      });
    }

    if (avgDaily > 100) {
      savingsOpportunities.push({
        description: 'Fine-tune a smaller model for repetitive tasks',
        estimatedSavings: avgDaily * 0.4 * 30,
        effort: 'high',
        action: 'Use Training Box to collect data and launch fine-tuning pipeline',
      });
    }

    return {
      daily: avgDaily,
      weekly: avgDaily * 7,
      monthly: monthlyPredicted || avgDaily * 30,
      byProvider,
      savingsOpportunities,
    };
  }

  // ─── Multi-Metric Dashboard ───────────────────────────────────────

  getDashboardPredictions(): Record<string, Prediction> {
    const metrics = ['requests_per_hour', 'avg_latency', 'avg_quality', 'total_cost', 'error_rate', 'cache_hit_rate'];
    const result: Record<string, Prediction> = {};
    for (const metric of metrics) {
      if (this.history.has(metric)) {
        result[metric] = this.predict(metric, 24);
      }
    }
    return result;
  }

  // ─── Anomaly Monitoring ───────────────────────────────────────────

  getActiveAnomalies(lookbackHours: number = 24): Record<string, Anomaly[]> {
    const cutoff = new Date(Date.now() - lookbackHours * 3600000);
    const result: Record<string, Anomaly[]> = {};

    for (const [metric, data] of this.history.entries()) {
      const anomalies = detectAnomalies(data).filter(a => a.timestamp >= cutoff);
      if (anomalies.length > 0) result[metric] = anomalies;
    }

    return result;
  }

  // ─── Stats ────────────────────────────────────────────────────────

  getMetrics(): string[] {
    return Array.from(this.history.keys());
  }

  getDataPointCount(metric: string): number {
    return (this.history.get(metric) || []).length;
  }

  getStats(): {
    metricsTracked: number;
    totalDataPoints: number;
    oldestDataPoint: Date | null;
    newestDataPoint: Date | null;
  } {
    let total = 0;
    let oldest: Date | null = null;
    let newest: Date | null = null;

    for (const data of this.history.values()) {
      total += data.length;
      if (data.length > 0) {
        const first = data[0].timestamp;
        const last = data[data.length - 1].timestamp;
        if (!oldest || first < oldest) oldest = first;
        if (!newest || last > newest) newest = last;
      }
    }

    return { metricsTracked: this.history.size, totalDataPoints: total, oldestDataPoint: oldest, newestDataPoint: newest };
  }

  // ─── Private ──────────────────────────────────────────────────────

  private aggregateDaily(data: DataPoint[]): DataPoint[] {
    const daily = new Map<string, number>();
    for (const d of data) {
      const key = d.timestamp.toISOString().split('T')[0];
      daily.set(key, (daily.get(key) || 0) + d.value);
    }
    return Array.from(daily.entries()).map(([k, v]) => ({ timestamp: new Date(k), value: v }));
  }

  private generateRecommendations(
    metric: string,
    trend: string,
    anomalies: Anomaly[],
    seasonality: SeasonalPattern | null,
    regression: { slope: number; r2: number }
  ): string[] {
    const recs: string[] = [];

    if (metric.includes('latency') && trend === 'rising') {
      recs.push('Latency is trending up. Consider enabling Go Router Core for faster routing decisions.');
      recs.push('Check if any providers are degrading — Resource Intelligence may need to rebalance.');
    }

    if (metric.includes('cost') && trend === 'rising') {
      recs.push('Costs are increasing. Review Budget Manager alerts and consider enabling cost-aware routing.');
      recs.push('Enable prompt compression to reduce token usage by up to 45%.');
    }

    if (metric.includes('quality') && trend === 'falling') {
      recs.push('Quality is declining. Check HaluGuard reports and provider health scores.');
      recs.push('Consider running A/B tests to identify the best-performing provider.');
    }

    if (metric.includes('error') && trend === 'rising') {
      recs.push('Error rate is increasing. Check Retry Engine configuration and provider status.');
      recs.push('Enable fallback chains to improve resilience.');
    }

    if (anomalies.filter(a => a.severity === 'critical').length > 0) {
      recs.push('CRITICAL anomalies detected. Investigate immediately via Telemetry dashboard.');
    }

    if (seasonality) {
      recs.push(`Daily pattern detected: peak hours ${seasonality.peakHours.join(', ')}. Consider pre-warming caches.`);
    }

    if (recs.length === 0) {
      recs.push(`${metric} is stable. No action needed.`);
    }

    return recs;
  }
}

export function createPredictiveAnalytics(): PredictiveAnalytics {
  return new PredictiveAnalytics();
}
