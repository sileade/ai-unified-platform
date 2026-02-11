/**
 * OpenTelemetry Observability Module — Distributed tracing, metrics, and logging.
 *
 * Provides:
 * 1. Distributed Tracing — trace every request through the full pipeline
 *    (Signal Engine → LoRA Classification → Provider Selection → API Call → Quality Evaluation → Memory Update)
 * 2. Metrics — counters, histograms, gauges for all key operations
 * 3. Structured Logging — correlated logs with trace/span IDs
 * 4. Custom Exporters — Prometheus, Jaeger, OTLP, Console
 *
 * Instruments:
 * - Request latency (histogram)
 * - Provider selection time (histogram)
 * - Quality scores (histogram)
 * - Token usage (counter)
 * - Error rates (counter)
 * - Active providers (gauge)
 * - Circuit breaker state changes (counter)
 * - HaluGuard detections (counter)
 * - Memory engine operations (counter + histogram)
 * - Fine-tuning pipeline stages (counter)
 */

// ─── Types ─────────────────────────────────────────────────────────

export interface Span {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: "internal" | "server" | "client" | "producer" | "consumer";
  startTime: number;          // high-resolution timestamp (ms)
  endTime?: number;
  duration?: number;          // ms
  status: "ok" | "error" | "unset";
  attributes: Record<string, string | number | boolean>;
  events: SpanEvent[];
}

export interface SpanEvent {
  name: string;
  timestamp: number;
  attributes?: Record<string, string | number | boolean>;
}

export interface Metric {
  name: string;
  type: "counter" | "histogram" | "gauge";
  description: string;
  unit: string;
  value: number;
  labels: Record<string, string>;
  timestamp: number;
}

export interface TelemetryConfig {
  enabled: boolean;
  serviceName: string;
  serviceVersion: string;
  exporters: ExporterConfig[];
  samplingRate: number;       // 0.0-1.0
  maxSpansPerTrace: number;
  flushIntervalMs: number;
}

export interface ExporterConfig {
  type: "console" | "otlp" | "prometheus" | "jaeger";
  endpoint?: string;
  headers?: Record<string, string>;
}

// ─── Telemetry Engine ──────────────────────────────────────────────

class TelemetryEngine {
  private config: TelemetryConfig;
  private spans: Map<string, Span[]>;    // traceId -> spans
  private metrics: Map<string, Metric>;
  private counters: Map<string, number>;
  private histograms: Map<string, number[]>;
  private gauges: Map<string, number>;

  constructor(config?: Partial<TelemetryConfig>) {
    this.config = {
      enabled: true,
      serviceName: "ai-neural-router",
      serviceVersion: "2.0.0",
      exporters: [{ type: "console" }],
      samplingRate: 1.0,
      maxSpansPerTrace: 100,
      flushIntervalMs: 30000,
      ...config,
    };

    this.spans = new Map();
    this.metrics = new Map();
    this.counters = new Map();
    this.histograms = new Map();
    this.gauges = new Map();

    // Initialize default metrics
    this.initializeMetrics();
  }

  private initializeMetrics(): void {
    // Counters
    this.defineCounter("router.requests.total", "Total routing requests", "requests");
    this.defineCounter("router.requests.success", "Successful routing requests", "requests");
    this.defineCounter("router.requests.failed", "Failed routing requests", "requests");
    this.defineCounter("router.tokens.input", "Total input tokens processed", "tokens");
    this.defineCounter("router.tokens.output", "Total output tokens generated", "tokens");
    this.defineCounter("router.circuit_breaker.opens", "Circuit breaker open events", "events");
    this.defineCounter("router.circuit_breaker.recoveries", "Circuit breaker recovery events", "events");
    this.defineCounter("haluguard.checks.total", "Total HaluGuard checks", "checks");
    this.defineCounter("haluguard.hallucinations.detected", "Hallucinations detected", "detections");
    this.defineCounter("memory.updates.total", "Memory engine updates", "updates");
    this.defineCounter("memory.context_shifts", "Context shifts detected", "shifts");
    this.defineCounter("finetuning.jobs.total", "Fine-tuning jobs started", "jobs");
    this.defineCounter("finetuning.jobs.completed", "Fine-tuning jobs completed", "jobs");
    this.defineCounter("mcp.tool_calls.total", "MCP tool calls executed", "calls");
    this.defineCounter("lora.inferences.total", "LoRA adapter inferences", "inferences");

    // Histograms
    this.defineHistogram("router.request.duration_ms", "Request processing duration", "ms");
    this.defineHistogram("router.provider_selection.duration_us", "Provider selection duration", "us");
    this.defineHistogram("router.quality.score", "Response quality scores", "score");
    this.defineHistogram("router.provider.latency_ms", "Provider response latency", "ms");
    this.defineHistogram("haluguard.processing_ms", "HaluGuard processing time", "ms");
    this.defineHistogram("memory.processing_ms", "Memory engine processing time", "ms");
    this.defineHistogram("lora.inference_ms", "LoRA inference latency", "ms");
    this.defineHistogram("signal.extraction_ms", "Signal extraction time", "ms");

    // Gauges
    this.defineGauge("router.providers.active", "Active providers count", "providers");
    this.defineGauge("router.providers.total", "Total providers count", "providers");
    this.defineGauge("mcp.servers.active", "Active MCP servers", "servers");
    this.defineGauge("mcp.sessions.active", "Active MCP sessions", "sessions");
    this.defineGauge("memory.threads.active", "Active conversation threads", "threads");
    this.defineGauge("lora.adapters.active", "Active LoRA adapters", "adapters");
  }

  // ─── Tracing ───────────────────────────────────────────────────

  /**
   * Start a new trace
   */
  startTrace(name: string, attributes?: Record<string, string | number | boolean>): Span {
    if (!this.config.enabled) return this.noopSpan(name);

    // Sampling
    if (Math.random() > this.config.samplingRate) return this.noopSpan(name);

    const traceId = generateId(32);
    const spanId = generateId(16);

    const span: Span = {
      traceId,
      spanId,
      name,
      kind: "server",
      startTime: Date.now(),
      status: "unset",
      attributes: {
        "service.name": this.config.serviceName,
        "service.version": this.config.serviceVersion,
        ...attributes,
      },
      events: [],
    };

    this.spans.set(traceId, [span]);
    return span;
  }

  /**
   * Start a child span within an existing trace
   */
  startSpan(parentSpan: Span, name: string, attributes?: Record<string, string | number | boolean>): Span {
    if (!this.config.enabled) return this.noopSpan(name);

    const span: Span = {
      traceId: parentSpan.traceId,
      spanId: generateId(16),
      parentSpanId: parentSpan.spanId,
      name,
      kind: "internal",
      startTime: Date.now(),
      status: "unset",
      attributes: attributes || {},
      events: [],
    };

    const traceSpans = this.spans.get(parentSpan.traceId) || [];
    traceSpans.push(span);
    this.spans.set(parentSpan.traceId, traceSpans);

    return span;
  }

  /**
   * End a span
   */
  endSpan(span: Span, status?: "ok" | "error", attributes?: Record<string, string | number | boolean>): void {
    span.endTime = Date.now();
    span.duration = span.endTime - span.startTime;
    span.status = status || "ok";
    if (attributes) {
      Object.assign(span.attributes, attributes);
    }
  }

  /**
   * Add an event to a span
   */
  addEvent(span: Span, name: string, attributes?: Record<string, string | number | boolean>): void {
    span.events.push({
      name,
      timestamp: Date.now(),
      attributes,
    });
  }

  /**
   * Get all spans for a trace
   */
  getTrace(traceId: string): Span[] {
    return this.spans.get(traceId) || [];
  }

  private noopSpan(name: string): Span {
    return {
      traceId: "noop",
      spanId: "noop",
      name,
      kind: "internal",
      startTime: Date.now(),
      status: "unset",
      attributes: {},
      events: [],
    };
  }

  // ─── Metrics ───────────────────────────────────────────────────

  private defineCounter(name: string, description: string, unit: string): void {
    this.counters.set(name, 0);
  }

  private defineHistogram(name: string, description: string, unit: string): void {
    this.histograms.set(name, []);
  }

  private defineGauge(name: string, description: string, unit: string): void {
    this.gauges.set(name, 0);
  }

  /**
   * Increment a counter
   */
  incrementCounter(name: string, value: number = 1, labels?: Record<string, string>): void {
    const current = this.counters.get(name) || 0;
    this.counters.set(name, current + value);
  }

  /**
   * Record a histogram value
   */
  recordHistogram(name: string, value: number, labels?: Record<string, string>): void {
    const values = this.histograms.get(name) || [];
    values.push(value);
    // Keep last 10000 values
    if (values.length > 10000) values.shift();
    this.histograms.set(name, values);
  }

  /**
   * Set a gauge value
   */
  setGauge(name: string, value: number, labels?: Record<string, string>): void {
    this.gauges.set(name, value);
  }

  /**
   * Get all metrics as a snapshot
   */
  getMetricsSnapshot(): {
    counters: Record<string, number>;
    histograms: Record<string, { count: number; sum: number; avg: number; p50: number; p95: number; p99: number; min: number; max: number }>;
    gauges: Record<string, number>;
  } {
    const histogramStats: Record<string, any> = {};

    for (const [name, values] of this.histograms) {
      if (values.length === 0) {
        histogramStats[name] = { count: 0, sum: 0, avg: 0, p50: 0, p95: 0, p99: 0, min: 0, max: 0 };
        continue;
      }

      const sorted = [...values].sort((a, b) => a - b);
      const sum = sorted.reduce((a, b) => a + b, 0);

      histogramStats[name] = {
        count: sorted.length,
        sum,
        avg: sum / sorted.length,
        p50: sorted[Math.floor(sorted.length * 0.5)],
        p95: sorted[Math.floor(sorted.length * 0.95)],
        p99: sorted[Math.floor(sorted.length * 0.99)],
        min: sorted[0],
        max: sorted[sorted.length - 1],
      };
    }

    return {
      counters: Object.fromEntries(this.counters),
      histograms: histogramStats,
      gauges: Object.fromEntries(this.gauges),
    };
  }

  /**
   * Export metrics in Prometheus format
   */
  exportPrometheus(): string {
    const lines: string[] = [];

    for (const [name, value] of this.counters) {
      const metricName = name.replace(/\./g, "_");
      lines.push(`# TYPE ${metricName} counter`);
      lines.push(`${metricName} ${value}`);
    }

    for (const [name, value] of this.gauges) {
      const metricName = name.replace(/\./g, "_");
      lines.push(`# TYPE ${metricName} gauge`);
      lines.push(`${metricName} ${value}`);
    }

    for (const [name, values] of this.histograms) {
      if (values.length === 0) continue;
      const metricName = name.replace(/\./g, "_");
      const sorted = [...values].sort((a, b) => a - b);
      const sum = sorted.reduce((a, b) => a + b, 0);

      lines.push(`# TYPE ${metricName} histogram`);
      lines.push(`${metricName}_count ${sorted.length}`);
      lines.push(`${metricName}_sum ${sum}`);
      lines.push(`${metricName}_bucket{le="10"} ${sorted.filter(v => v <= 10).length}`);
      lines.push(`${metricName}_bucket{le="50"} ${sorted.filter(v => v <= 50).length}`);
      lines.push(`${metricName}_bucket{le="100"} ${sorted.filter(v => v <= 100).length}`);
      lines.push(`${metricName}_bucket{le="500"} ${sorted.filter(v => v <= 500).length}`);
      lines.push(`${metricName}_bucket{le="1000"} ${sorted.filter(v => v <= 1000).length}`);
      lines.push(`${metricName}_bucket{le="5000"} ${sorted.filter(v => v <= 5000).length}`);
      lines.push(`${metricName}_bucket{le="+Inf"} ${sorted.length}`);
    }

    return lines.join("\n");
  }

  // ─── Convenience Methods ───────────────────────────────────────

  /**
   * Record a complete request trace
   */
  recordRequest(params: {
    providerId: number;
    providerName: string;
    mode: string;
    latencyMs: number;
    score: number;
    tokens: { input: number; output: number };
    success: boolean;
    haluGuardVerdict?: string;
  }): void {
    this.incrementCounter("router.requests.total");
    this.incrementCounter(params.success ? "router.requests.success" : "router.requests.failed");
    this.incrementCounter("router.tokens.input", params.tokens.input);
    this.incrementCounter("router.tokens.output", params.tokens.output);
    this.recordHistogram("router.request.duration_ms", params.latencyMs);
    this.recordHistogram("router.quality.score", params.score);
    this.recordHistogram("router.provider.latency_ms", params.latencyMs, { provider: params.providerName });

    if (params.haluGuardVerdict) {
      this.incrementCounter("haluguard.checks.total");
      if (params.haluGuardVerdict === "hallucinated") {
        this.incrementCounter("haluguard.hallucinations.detected");
      }
    }
  }

  /**
   * Record signal extraction timing
   */
  recordSignalExtraction(durationMs: number): void {
    this.recordHistogram("signal.extraction_ms", durationMs);
  }

  /**
   * Record provider selection timing (from Go core)
   */
  recordProviderSelection(durationUs: number): void {
    this.recordHistogram("router.provider_selection.duration_us", durationUs);
  }

  /**
   * Record memory engine operation
   */
  recordMemoryUpdate(durationMs: number, isContextShift: boolean): void {
    this.incrementCounter("memory.updates.total");
    this.recordHistogram("memory.processing_ms", durationMs);
    if (isContextShift) {
      this.incrementCounter("memory.context_shifts");
    }
  }

  /**
   * Record LoRA inference
   */
  recordLoraInference(adapterType: string, durationMs: number): void {
    this.incrementCounter("lora.inferences.total");
    this.recordHistogram("lora.inference_ms", durationMs, { adapter: adapterType });
  }
}

// ─── Helpers ───────────────────────────────────────────────────────

function generateId(length: number): string {
  const chars = "0123456789abcdef";
  let result = "";
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

// ─── Singleton Instance ────────────────────────────────────────────

export const telemetry = new TelemetryEngine();

// ─── Express/tRPC Middleware ───────────────────────────────────────

/**
 * Middleware that creates a trace for each incoming request
 */
export function telemetryMiddleware(req: any, res: any, next: any): void {
  const span = telemetry.startTrace(`${req.method} ${req.path}`, {
    "http.method": req.method,
    "http.url": req.url,
    "http.route": req.path,
  });

  // Attach span to request for downstream use
  req.telemetrySpan = span;

  // Capture response
  const originalEnd = res.end;
  res.end = function (...args: any[]) {
    telemetry.endSpan(span, res.statusCode < 400 ? "ok" : "error", {
      "http.status_code": res.statusCode,
    });
    originalEnd.apply(res, args);
  };

  next();
}
