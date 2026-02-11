/**
 * Unit Tests — Incident Diagnostics Engine
 * Tests rules-based analysis, metrics evaluation, incident management
 */
import { describe, it, expect } from 'vitest';

// ─── Types ─────────────────────────────────────────────────────────

interface HealthMetrics {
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

interface Incident {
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

interface AlertThresholds {
  errorRatePercent: number;
  latencyP99Ms: number;
  cpuPercent: number;
  memoryPercent: number;
  diskPercent: number;
}

// ─── Extracted pure functions ──────────────────────────────────────

function analyzeWithRules(
  metrics: HealthMetrics,
  logs: string[],
  thresholds: AlertThresholds
): Incident[] {
  const incidents: Incident[] = [];
  const now = new Date();

  if (metrics.cpuUsage > thresholds.cpuPercent) {
    incidents.push({
      id: `cpu-overload-${Date.now()}`,
      severity: metrics.cpuUsage > 95 ? "critical" : "warning",
      title: "High CPU Usage",
      description: `CPU usage at ${metrics.cpuUsage.toFixed(1)}% exceeds threshold of ${thresholds.cpuPercent}%`,
      affectedComponents: ["system", "compute"],
      metrics: { cpuUsage: metrics.cpuUsage },
      rootCause: "High computational load",
      remediation: ["Scale horizontally", "Enable request queuing", "Switch to lighter models"],
      detectedAt: now,
      status: "active",
    });
  }

  if (metrics.memoryUsage > thresholds.memoryPercent) {
    incidents.push({
      id: `memory-pressure-${Date.now()}`,
      severity: metrics.memoryUsage > 95 ? "critical" : "warning",
      title: "High Memory Usage",
      description: `Memory usage at ${metrics.memoryUsage.toFixed(1)}%`,
      affectedComponents: ["system", "memory"],
      metrics: { memoryUsage: metrics.memoryUsage },
      rootCause: "Memory pressure",
      remediation: ["Clear caches", "Restart services"],
      detectedAt: now,
      status: "active",
    });
  }

  if (metrics.errorRate > thresholds.errorRatePercent) {
    incidents.push({
      id: `error-rate-${Date.now()}`,
      severity: metrics.errorRate > 20 ? "critical" : "warning",
      title: "Elevated Error Rate",
      description: `Error rate at ${metrics.errorRate.toFixed(1)}%`,
      affectedComponents: ["api", "providers"],
      metrics: { errorRate: metrics.errorRate },
      rootCause: "Provider failures",
      remediation: ["Check provider health", "Enable fallback routing"],
      detectedAt: now,
      status: "active",
    });
  }

  if (metrics.p99LatencyMs > thresholds.latencyP99Ms) {
    incidents.push({
      id: `high-latency-${Date.now()}`,
      severity: metrics.p99LatencyMs > 10000 ? "critical" : "warning",
      title: "High Response Latency",
      description: `P99 latency at ${metrics.p99LatencyMs.toFixed(0)}ms`,
      affectedComponents: ["routing", "providers"],
      metrics: { p99LatencyMs: metrics.p99LatencyMs },
      rootCause: "Slow provider responses",
      remediation: ["Route to faster providers", "Enable caching"],
      detectedAt: now,
      status: "active",
    });
  }

  if (metrics.diskUsage > thresholds.diskPercent) {
    incidents.push({
      id: `disk-space-${Date.now()}`,
      severity: metrics.diskUsage > 95 ? "critical" : "warning",
      title: "Low Disk Space",
      description: `Disk usage at ${metrics.diskUsage.toFixed(1)}%`,
      affectedComponents: ["system", "storage"],
      metrics: { diskUsage: metrics.diskUsage },
      rootCause: "Accumulated data",
      remediation: ["Rotate logs", "Clean model files"],
      detectedAt: now,
      status: "active",
    });
  }

  const errorLogs = logs.filter(l => /error|exception|fatal|panic/i.test(l));
  if (errorLogs.length > 10) {
    incidents.push({
      id: `log-errors-${Date.now()}`,
      severity: errorLogs.length > 50 ? "critical" : "warning",
      title: "Frequent Error Logs Detected",
      description: `${errorLogs.length} error log entries`,
      affectedComponents: ["application"],
      metrics: { errorLogCount: errorLogs.length },
      rootCause: "Recurring application errors",
      remediation: ["Review logs", "Check deployments"],
      detectedAt: now,
      status: "investigating",
    });
  }

  return incidents;
}

function determineOverallHealth(incidents: Incident[]): "healthy" | "degraded" | "critical" {
  if (incidents.some(i => i.severity === "critical")) return "critical";
  if (incidents.some(i => i.severity === "warning")) return "degraded";
  return "healthy";
}

// ─── Helper ────────────────────────────────────────────────────────

function createHealthyMetrics(): HealthMetrics {
  return {
    timestamp: new Date(),
    cpuUsage: 30,
    memoryUsage: 45,
    diskUsage: 50,
    networkIn: 100,
    networkOut: 200,
    requestRate: 50,
    errorRate: 0.5,
    avgLatencyMs: 200,
    p99LatencyMs: 800,
    activeConnections: 20,
  };
}

const defaultThresholds: AlertThresholds = {
  errorRatePercent: 5,
  latencyP99Ms: 5000,
  cpuPercent: 85,
  memoryPercent: 90,
  diskPercent: 90,
};

// ─── Tests ─────────────────────────────────────────────────────────

describe('analyzeWithRules — healthy system', () => {
  it('should return no incidents for healthy metrics', () => {
    const metrics = createHealthyMetrics();
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    expect(incidents).toHaveLength(0);
  });

  it('should return no incidents for empty logs', () => {
    const metrics = createHealthyMetrics();
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    expect(incidents).toHaveLength(0);
  });
});

describe('analyzeWithRules — CPU issues', () => {
  it('should detect warning for CPU above threshold', () => {
    const metrics = createHealthyMetrics();
    metrics.cpuUsage = 90;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    expect(incidents).toHaveLength(1);
    expect(incidents[0].title).toBe('High CPU Usage');
    expect(incidents[0].severity).toBe('warning');
  });

  it('should detect critical for CPU above 95%', () => {
    const metrics = createHealthyMetrics();
    metrics.cpuUsage = 97;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    expect(incidents[0].severity).toBe('critical');
  });

  it('should not trigger for CPU below threshold', () => {
    const metrics = createHealthyMetrics();
    metrics.cpuUsage = 84;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    expect(incidents.filter(i => i.title.includes('CPU'))).toHaveLength(0);
  });
});

describe('analyzeWithRules — Memory issues', () => {
  it('should detect warning for memory above threshold', () => {
    const metrics = createHealthyMetrics();
    metrics.memoryUsage = 92;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    const memIncidents = incidents.filter(i => i.title.includes('Memory'));
    expect(memIncidents).toHaveLength(1);
    expect(memIncidents[0].severity).toBe('warning');
  });

  it('should detect critical for memory above 95%', () => {
    const metrics = createHealthyMetrics();
    metrics.memoryUsage = 98;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    const memIncidents = incidents.filter(i => i.title.includes('Memory'));
    expect(memIncidents[0].severity).toBe('critical');
  });
});

describe('analyzeWithRules — Error rate', () => {
  it('should detect warning for elevated error rate', () => {
    const metrics = createHealthyMetrics();
    metrics.errorRate = 10;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    const errIncidents = incidents.filter(i => i.title.includes('Error Rate'));
    expect(errIncidents).toHaveLength(1);
    expect(errIncidents[0].severity).toBe('warning');
  });

  it('should detect critical for error rate above 20%', () => {
    const metrics = createHealthyMetrics();
    metrics.errorRate = 25;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    const errIncidents = incidents.filter(i => i.title.includes('Error Rate'));
    expect(errIncidents[0].severity).toBe('critical');
  });
});

describe('analyzeWithRules — Latency', () => {
  it('should detect warning for high latency', () => {
    const metrics = createHealthyMetrics();
    metrics.p99LatencyMs = 7000;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    const latIncidents = incidents.filter(i => i.title.includes('Latency'));
    expect(latIncidents).toHaveLength(1);
    expect(latIncidents[0].severity).toBe('warning');
  });

  it('should detect critical for latency above 10s', () => {
    const metrics = createHealthyMetrics();
    metrics.p99LatencyMs = 15000;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    const latIncidents = incidents.filter(i => i.title.includes('Latency'));
    expect(latIncidents[0].severity).toBe('critical');
  });
});

describe('analyzeWithRules — Disk space', () => {
  it('should detect warning for low disk space', () => {
    const metrics = createHealthyMetrics();
    metrics.diskUsage = 92;
    const incidents = analyzeWithRules(metrics, [], defaultThresholds);
    const diskIncidents = incidents.filter(i => i.title.includes('Disk'));
    expect(diskIncidents).toHaveLength(1);
  });
});

describe('analyzeWithRules — Log analysis', () => {
  it('should detect frequent error logs', () => {
    const logs = Array.from({ length: 15 }, (_, i) => `ERROR: something failed ${i}`);
    const metrics = createHealthyMetrics();
    const incidents = analyzeWithRules(metrics, logs, defaultThresholds);
    const logIncidents = incidents.filter(i => i.title.includes('Error Logs'));
    expect(logIncidents).toHaveLength(1);
    expect(logIncidents[0].severity).toBe('warning');
  });

  it('should detect critical for many error logs', () => {
    const logs = Array.from({ length: 60 }, (_, i) => `FATAL: crash ${i}`);
    const metrics = createHealthyMetrics();
    const incidents = analyzeWithRules(metrics, logs, defaultThresholds);
    const logIncidents = incidents.filter(i => i.title.includes('Error Logs'));
    expect(logIncidents[0].severity).toBe('critical');
  });

  it('should not trigger for few error logs', () => {
    const logs = ['ERROR: one', 'ERROR: two', 'INFO: normal'];
    const metrics = createHealthyMetrics();
    const incidents = analyzeWithRules(metrics, logs, defaultThresholds);
    const logIncidents = incidents.filter(i => i.title.includes('Error Logs'));
    expect(logIncidents).toHaveLength(0);
  });

  it('should not count non-error logs', () => {
    const logs = Array.from({ length: 20 }, (_, i) => `INFO: normal operation ${i}`);
    const metrics = createHealthyMetrics();
    const incidents = analyzeWithRules(metrics, logs, defaultThresholds);
    const logIncidents = incidents.filter(i => i.title.includes('Error Logs'));
    expect(logIncidents).toHaveLength(0);
  });
});

describe('analyzeWithRules — Multiple issues', () => {
  it('should detect all issues simultaneously', () => {
    const metrics: HealthMetrics = {
      timestamp: new Date(),
      cpuUsage: 96,
      memoryUsage: 97,
      diskUsage: 95,
      networkIn: 0,
      networkOut: 0,
      requestRate: 100,
      errorRate: 25,
      avgLatencyMs: 5000,
      p99LatencyMs: 12000,
      activeConnections: 500,
    };
    const logs = Array.from({ length: 60 }, (_, i) => `FATAL: error ${i}`);
    const incidents = analyzeWithRules(metrics, logs, defaultThresholds);
    
    // Should have CPU + Memory + Error Rate + Latency + Disk + Logs = 6
    expect(incidents.length).toBe(6);
    expect(incidents.filter(i => i.severity === 'critical').length).toBeGreaterThanOrEqual(4);
  });
});

describe('determineOverallHealth', () => {
  it('should return healthy when no incidents', () => {
    expect(determineOverallHealth([])).toBe('healthy');
  });

  it('should return degraded for warning incidents', () => {
    const incidents: Incident[] = [{
      id: '1', severity: 'warning', title: 'Test', description: '',
      affectedComponents: [], metrics: {}, rootCause: '', remediation: [],
      detectedAt: new Date(), status: 'active',
    }];
    expect(determineOverallHealth(incidents)).toBe('degraded');
  });

  it('should return critical for critical incidents', () => {
    const incidents: Incident[] = [{
      id: '1', severity: 'critical', title: 'Test', description: '',
      affectedComponents: [], metrics: {}, rootCause: '', remediation: [],
      detectedAt: new Date(), status: 'active',
    }];
    expect(determineOverallHealth(incidents)).toBe('critical');
  });

  it('should return critical when mixed severities', () => {
    const incidents: Incident[] = [
      { id: '1', severity: 'warning', title: 'W', description: '', affectedComponents: [], metrics: {}, rootCause: '', remediation: [], detectedAt: new Date(), status: 'active' },
      { id: '2', severity: 'critical', title: 'C', description: '', affectedComponents: [], metrics: {}, rootCause: '', remediation: [], detectedAt: new Date(), status: 'active' },
    ];
    expect(determineOverallHealth(incidents)).toBe('critical');
  });
});
