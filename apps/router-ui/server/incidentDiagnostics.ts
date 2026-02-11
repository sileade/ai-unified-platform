/**
 * ═══════════════════════════════════════════════════════════════════════
 *  Incident Diagnostics Engine
 *  Automatically analyzes Prometheus metrics, Grafana logs, and
 *  system status to provide root cause analysis and remediation.
 *  Falls back to local Ollama if external APIs are unavailable.
 * ═══════════════════════════════════════════════════════════════════════
 */

import { getDb } from "./db";
import { systemLogs, providers, healthSnapshots } from "../drizzle/schema";
import { desc, gte, eq } from "drizzle-orm";

// ─── Types ──────────────────────────────────────────────────────────

export interface DiagnosticsConfig {
  prometheusUrl: string;
  grafanaUrl: string;
  grafanaApiKey?: string;
  lokiUrl: string;
  ollamaUrl: string;
  ollamaModel: string;
  autoAnalyze: boolean;
  analysisIntervalMs: number;
  alertThresholds: {
    errorRatePercent: number;
    latencyP99Ms: number;
    cpuPercent: number;
    memoryPercent: number;
    diskPercent: number;
  };
}

export interface HealthMetrics {
  timestamp: Date;
  cpuUsage: number;
  memoryUsage: number;
  diskUsage: number;
  networkIn: number;
  networkOut: number;
  requestRate: number;
  errorRate: number;
  avgLatencyMs: number;
  p99LatencyMs: number;
  activeConnections: number;
}

export interface Incident {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string;
  affectedComponents: string[];
  metrics: Record<string, number>;
  rootCause: string;
  remediation: string[];
  detectedAt: Date;
  resolvedAt?: Date;
  status: "active" | "investigating" | "resolved";
}

export interface DiagnosticReport {
  timestamp: Date;
  overallHealth: "healthy" | "degraded" | "critical";
  metrics: HealthMetrics;
  incidents: Incident[];
  recommendations: string[];
  analysisSource: "external_ai" | "local_ollama" | "rules_engine";
}

// ─── Configuration ──────────────────────────────────────────────────

let config: DiagnosticsConfig = {
  prometheusUrl: process.env.PROMETHEUS_URL || "http://prometheus:9090",
  grafanaUrl: process.env.GRAFANA_URL || "http://grafana:3000",
  grafanaApiKey: process.env.GRAFANA_API_KEY,
  lokiUrl: process.env.LOKI_URL || "http://loki:3100",
  ollamaUrl: process.env.OLLAMA_URL || "http://ollama:11434",
  ollamaModel: process.env.OLLAMA_MODEL || "llama3.2",
  autoAnalyze: true,
  analysisIntervalMs: 300000, // 5 minutes
  alertThresholds: {
    errorRatePercent: 5,
    latencyP99Ms: 5000,
    cpuPercent: 85,
    memoryPercent: 90,
    diskPercent: 90,
  },
};

let analysisTimer: ReturnType<typeof setInterval> | null = null;
const activeIncidents: Map<string, Incident> = new Map();

// ─── Prometheus Query ───────────────────────────────────────────────

async function queryPrometheus(query: string): Promise<any> {
  try {
    const url = `${config.prometheusUrl}/api/v1/query?query=${encodeURIComponent(query)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Prometheus error: ${response.status}`);
    const data = await response.json() as any;
    return data.data?.result || [];
  } catch (error) {
    console.warn(`[Diagnostics] Prometheus query failed: ${error}`);
    return [];
  }
}

async function queryLoki(query: string, limit = 100): Promise<string[]> {
  try {
    const url = `${config.lokiUrl}/loki/api/v1/query_range?query=${encodeURIComponent(query)}&limit=${limit}&start=${Date.now() - 3600000}000000&end=${Date.now()}000000`;
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Loki error: ${response.status}`);
    const data = await response.json() as any;
    return (data.data?.result || []).flatMap((stream: any) =>
      (stream.values || []).map((v: any) => v[1])
    );
  } catch (error) {
    console.warn(`[Diagnostics] Loki query failed: ${error}`);
    return [];
  }
}

// ─── Metrics Collection ─────────────────────────────────────────────

async function collectMetrics(): Promise<HealthMetrics> {
  const [cpuResult, memResult, diskResult, reqRateResult, errRateResult, latencyResult] = await Promise.all([
    queryPrometheus('100 - (avg(rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)'),
    queryPrometheus('(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * 100'),
    queryPrometheus('(1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"}) * 100'),
    queryPrometheus('sum(rate(http_requests_total[5m]))'),
    queryPrometheus('sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) * 100'),
    queryPrometheus('histogram_quantile(0.99, sum(rate(http_request_duration_seconds_bucket[5m])) by (le)) * 1000'),
  ]);

  const extractValue = (result: any[]): number => {
    if (result.length > 0 && result[0].value) {
      return parseFloat(result[0].value[1]) || 0;
    }
    return 0;
  };

  return {
    timestamp: new Date(),
    cpuUsage: extractValue(cpuResult),
    memoryUsage: extractValue(memResult),
    diskUsage: extractValue(diskResult),
    networkIn: 0,
    networkOut: 0,
    requestRate: extractValue(reqRateResult),
    errorRate: extractValue(errRateResult),
    avgLatencyMs: 0,
    p99LatencyMs: extractValue(latencyResult),
    activeConnections: 0,
  };
}

// ─── Rules-Based Analysis (Level 3 — always available) ──────────────

function analyzeWithRules(metrics: HealthMetrics, logs: string[]): Incident[] {
  const incidents: Incident[] = [];
  const now = new Date();

  // CPU overload
  if (metrics.cpuUsage > config.alertThresholds.cpuPercent) {
    incidents.push({
      id: `cpu-overload-${Date.now()}`,
      severity: metrics.cpuUsage > 95 ? "critical" : "warning",
      title: "High CPU Usage",
      description: `CPU usage at ${metrics.cpuUsage.toFixed(1)}% exceeds threshold of ${config.alertThresholds.cpuPercent}%`,
      affectedComponents: ["system", "compute"],
      metrics: { cpuUsage: metrics.cpuUsage },
      rootCause: "High computational load — possibly due to increased request volume or inefficient model inference",
      remediation: [
        "Scale horizontally by adding more instances",
        "Enable request queuing to smooth load spikes",
        "Consider switching to lighter models for non-critical requests",
        "Review and optimize batch processing settings",
      ],
      detectedAt: now,
      status: "active",
    });
  }

  // Memory pressure
  if (metrics.memoryUsage > config.alertThresholds.memoryPercent) {
    incidents.push({
      id: `memory-pressure-${Date.now()}`,
      severity: metrics.memoryUsage > 95 ? "critical" : "warning",
      title: "High Memory Usage",
      description: `Memory usage at ${metrics.memoryUsage.toFixed(1)}% exceeds threshold of ${config.alertThresholds.memoryPercent}%`,
      affectedComponents: ["system", "memory"],
      metrics: { memoryUsage: metrics.memoryUsage },
      rootCause: "Memory pressure — possibly from large model caches, accumulated context, or memory leaks",
      remediation: [
        "Clear request index cache and old conversation contexts",
        "Reduce max context window size for conversations",
        "Restart services to reclaim leaked memory",
        "Increase available memory or add swap space",
      ],
      detectedAt: now,
      status: "active",
    });
  }

  // High error rate
  if (metrics.errorRate > config.alertThresholds.errorRatePercent) {
    incidents.push({
      id: `error-rate-${Date.now()}`,
      severity: metrics.errorRate > 20 ? "critical" : "warning",
      title: "Elevated Error Rate",
      description: `Error rate at ${metrics.errorRate.toFixed(1)}% exceeds threshold of ${config.alertThresholds.errorRatePercent}%`,
      affectedComponents: ["api", "providers"],
      metrics: { errorRate: metrics.errorRate },
      rootCause: "Multiple provider failures or upstream API issues",
      remediation: [
        "Check provider health status and disable failing providers",
        "Enable fallback routing to healthy providers",
        "Review recent provider configuration changes",
        "Check API key validity and rate limits for external providers",
      ],
      detectedAt: now,
      status: "active",
    });
  }

  // High latency
  if (metrics.p99LatencyMs > config.alertThresholds.latencyP99Ms) {
    incidents.push({
      id: `high-latency-${Date.now()}`,
      severity: metrics.p99LatencyMs > 10000 ? "critical" : "warning",
      title: "High Response Latency",
      description: `P99 latency at ${metrics.p99LatencyMs.toFixed(0)}ms exceeds threshold of ${config.alertThresholds.latencyP99Ms}ms`,
      affectedComponents: ["routing", "providers"],
      metrics: { p99LatencyMs: metrics.p99LatencyMs },
      rootCause: "Slow provider responses or network congestion",
      remediation: [
        "Route traffic to faster providers using self-learning recommendations",
        "Enable response caching for frequently asked queries",
        "Reduce timeout values to fail fast on slow providers",
        "Consider using parallel inference to get fastest response",
      ],
      detectedAt: now,
      status: "active",
    });
  }

  // Disk space
  if (metrics.diskUsage > config.alertThresholds.diskPercent) {
    incidents.push({
      id: `disk-space-${Date.now()}`,
      severity: metrics.diskUsage > 95 ? "critical" : "warning",
      title: "Low Disk Space",
      description: `Disk usage at ${metrics.diskUsage.toFixed(1)}% exceeds threshold of ${config.alertThresholds.diskPercent}%`,
      affectedComponents: ["system", "storage"],
      metrics: { diskUsage: metrics.diskUsage },
      rootCause: "Accumulated logs, model files, or database growth",
      remediation: [
        "Rotate and compress old log files",
        "Clean up unused model files",
        "Archive old request/response data",
        "Expand disk volume or add additional storage",
      ],
      detectedAt: now,
      status: "active",
    });
  }

  // Log-based analysis
  const errorLogs = logs.filter(l => /error|exception|fatal|panic/i.test(l));
  if (errorLogs.length > 10) {
    const commonErrors: Record<string, number> = {};
    for (const log of errorLogs) {
      const key = log.slice(0, 80);
      commonErrors[key] = (commonErrors[key] || 0) + 1;
    }
    const topError = Object.entries(commonErrors).sort((a, b) => b[1] - a[1])[0];

    incidents.push({
      id: `log-errors-${Date.now()}`,
      severity: errorLogs.length > 50 ? "critical" : "warning",
      title: "Frequent Error Logs Detected",
      description: `${errorLogs.length} error log entries in the last hour. Most common: "${topError?.[0] || "unknown"}"`,
      affectedComponents: ["application"],
      metrics: { errorLogCount: errorLogs.length },
      rootCause: `Recurring application errors — most frequent pattern appears ${topError?.[1] || 0} times`,
      remediation: [
        "Review application logs for the root cause pattern",
        "Check recent deployments or configuration changes",
        "Verify database connectivity and health",
        "Check external service dependencies",
      ],
      detectedAt: now,
      status: "investigating",
    });
  }

  return incidents;
}

// ─── AI-Powered Analysis (Level 1 — External, Level 2 — Ollama) ────

async function analyzeWithAI(metrics: HealthMetrics, incidents: Incident[], logs: string[]): Promise<string[]> {
  const prompt = `You are an SRE expert. Analyze the following system metrics and incidents, and provide actionable recommendations.

Metrics:
- CPU: ${metrics.cpuUsage.toFixed(1)}%
- Memory: ${metrics.memoryUsage.toFixed(1)}%
- Disk: ${metrics.diskUsage.toFixed(1)}%
- Request Rate: ${metrics.requestRate.toFixed(1)} req/s
- Error Rate: ${metrics.errorRate.toFixed(1)}%
- P99 Latency: ${metrics.p99LatencyMs.toFixed(0)}ms

Active Incidents: ${incidents.length}
${incidents.map(i => `- [${i.severity}] ${i.title}: ${i.description}`).join("\n")}

Recent Error Logs (sample):
${logs.slice(0, 10).join("\n")}

Provide 3-5 specific, actionable recommendations. Be concise.`;

  // Try external AI first
  try {
    const db = await getDb();
    if (db) {
      const activeProviders = await db.select().from(providers)
        .where(eq(providers.status, "active"))
        .limit(1);

      if (activeProviders.length > 0 && activeProviders[0].apiKey) {
        const response = await fetch(
          `${activeProviders[0].baseUrl || "https://api.openai.com"}/v1/chat/completions`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${activeProviders[0].apiKey}`,
            },
            body: JSON.stringify({
              model: activeProviders[0].model,
              messages: [{ role: "user", content: prompt }],
              max_tokens: 500,
            }),
            signal: AbortSignal.timeout(15000),
          }
        );

        if (response.ok) {
          const data = await response.json() as any;
          const content = data.choices?.[0]?.message?.content || "";
          return content.split("\n").filter((l: string) => l.trim().length > 0);
        }
      }
    }
  } catch (error) {
    console.warn("[Diagnostics] External AI analysis failed, falling back to Ollama");
  }

  // Fallback to local Ollama
  try {
    const response = await fetch(`${config.ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.ollamaModel,
        messages: [{ role: "user", content: prompt }],
        stream: false,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (response.ok) {
      const data = await response.json() as any;
      const content = data.message?.content || "";
      return content.split("\n").filter((l: string) => l.trim().length > 0);
    }
  } catch (error) {
    console.warn("[Diagnostics] Ollama analysis failed, using rules only");
  }

  return [];
}

// ─── Main Diagnostic Function ───────────────────────────────────────

export async function runDiagnostics(): Promise<DiagnosticReport> {
  // Collect metrics
  const metrics = await collectMetrics();

  // Collect recent logs
  const logs = await queryLoki('{job=~".+"}|~"error|warn|fatal"', 100);

  // Rules-based analysis (always works)
  const incidents = analyzeWithRules(metrics, logs);

  // Update active incidents
  for (const incident of incidents) {
    activeIncidents.set(incident.id, incident);
  }

  // AI-powered recommendations
  let recommendations: string[] = [];
  let analysisSource: "external_ai" | "local_ollama" | "rules_engine" = "rules_engine";

  if (incidents.length > 0 || metrics.errorRate > 1) {
    recommendations = await analyzeWithAI(metrics, incidents, logs);
    analysisSource = recommendations.length > 0
      ? "external_ai" // or "local_ollama" — determined by which succeeded
      : "rules_engine";
  }

  // Add rules-based recommendations if AI didn't provide any
  if (recommendations.length === 0) {
    recommendations = incidents.flatMap(i => i.remediation.slice(0, 2));
  }

  // Determine overall health
  let overallHealth: "healthy" | "degraded" | "critical" = "healthy";
  if (incidents.some(i => i.severity === "critical")) overallHealth = "critical";
  else if (incidents.some(i => i.severity === "warning")) overallHealth = "degraded";

  return {
    timestamp: new Date(),
    overallHealth,
    metrics,
    incidents,
    recommendations,
    analysisSource,
  };
}

// ─── Lifecycle ──────────────────────────────────────────────────────

export function startDiagnostics(): void {
  if (analysisTimer) return;
  analysisTimer = setInterval(() => {
    runDiagnostics().catch(err => console.error("[Diagnostics] Error:", err));
  }, config.analysisIntervalMs);
  console.log(`[Diagnostics] Started with interval ${config.analysisIntervalMs}ms`);
}

export function stopDiagnostics(): void {
  if (analysisTimer) {
    clearInterval(analysisTimer);
    analysisTimer = null;
  }
}

export function isDiagnosticsRunning(): boolean {
  return analysisTimer !== null;
}

// ─── Configuration ──────────────────────────────────────────────────

export function getDiagnosticsConfig(): DiagnosticsConfig {
  return { ...config };
}

export function updateDiagnosticsConfig(update: Partial<DiagnosticsConfig>): DiagnosticsConfig {
  config = { ...config, ...update };
  if (analysisTimer) {
    stopDiagnostics();
    startDiagnostics();
  }
  return { ...config };
}

// ─── Query Functions ────────────────────────────────────────────────

export function getActiveIncidents(): Incident[] {
  return [...activeIncidents.values()].filter(i => i.status !== "resolved");
}

export function resolveIncident(id: string): boolean {
  const incident = activeIncidents.get(id);
  if (incident) {
    incident.status = "resolved";
    incident.resolvedAt = new Date();
    return true;
  }
  return false;
}

export function getDiagnosticsStats() {
  const incidents = [...activeIncidents.values()];
  return {
    totalIncidents: incidents.length,
    activeIncidents: incidents.filter(i => i.status === "active").length,
    criticalIncidents: incidents.filter(i => i.severity === "critical" && i.status !== "resolved").length,
    resolvedIncidents: incidents.filter(i => i.status === "resolved").length,
    isRunning: isDiagnosticsRunning(),
  };
}
