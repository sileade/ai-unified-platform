/**
 * Event Logger — Dozzle-style structured logging system.
 * Logs all system events to the database with structured metadata.
 * Provides real-time log streaming capability.
 */
import { createSystemLog } from "./db";
import type { InsertSystemLog } from "../drizzle/schema";

type LogLevel = "debug" | "info" | "warn" | "error" | "critical";

interface LogEntry {
  level: LogLevel;
  source: string;
  event: string;
  message: string;
  providerId?: number;
  requestId?: number;
  details?: Record<string, unknown>;
}

// In-memory buffer for real-time streaming (last 100 entries)
const LOG_BUFFER: (LogEntry & { createdAt: Date })[] = [];
const MAX_BUFFER = 100;
const listeners: Set<(entry: LogEntry & { createdAt: Date }) => void> = new Set();

async function writeLog(entry: LogEntry): Promise<void> {
  const timestamped = { ...entry, createdAt: new Date() };

  // Add to in-memory buffer
  LOG_BUFFER.push(timestamped);
  if (LOG_BUFFER.length > MAX_BUFFER) LOG_BUFFER.shift();

  // Notify real-time listeners
  Array.from(listeners).forEach(listener => {
    try { listener(timestamped); } catch {}
  });

  // Write to database (fire-and-forget)
  try {
    await createSystemLog({
      level: entry.level,
      source: entry.source,
      event: entry.event,
      message: entry.message,
      providerId: entry.providerId ?? null,
      requestId: entry.requestId ?? null,
      details: entry.details ?? null,
    } as InsertSystemLog);
  } catch (err) {
    console.error("[EventLogger] Failed to write log:", err);
  }
}

export const logger = {
  debug: (source: string, event: string, message: string, extra?: Partial<LogEntry>) =>
    writeLog({ level: "debug", source, event, message, ...extra }),

  info: (source: string, event: string, message: string, extra?: Partial<LogEntry>) =>
    writeLog({ level: "info", source, event, message, ...extra }),

  warn: (source: string, event: string, message: string, extra?: Partial<LogEntry>) =>
    writeLog({ level: "warn", source, event, message, ...extra }),

  error: (source: string, event: string, message: string, extra?: Partial<LogEntry>) =>
    writeLog({ level: "error", source, event, message, ...extra }),

  critical: (source: string, event: string, message: string, extra?: Partial<LogEntry>) =>
    writeLog({ level: "critical", source, event, message, ...extra }),

  // Convenience methods for common events
  providerRequest: (providerId: number, requestId: number, model: string) =>
    writeLog({ level: "info", source: `provider:${providerId}`, event: "request.sent", message: `Request sent to model ${model}`, providerId, requestId }),

  providerResponse: (providerId: number, requestId: number, score: number, latencyMs: number) =>
    writeLog({ level: "info", source: `provider:${providerId}`, event: "response.received", message: `Response received: score=${score}, latency=${latencyMs}ms`, providerId, requestId, details: { score, latencyMs } }),

  providerError: (providerId: number, requestId: number | undefined, error: string) =>
    writeLog({ level: "error", source: `provider:${providerId}`, event: "provider.error", message: `Provider error: ${error}`, providerId, requestId }),

  providerFailed: (providerId: number, reason: string) =>
    writeLog({ level: "critical", source: `provider:${providerId}`, event: "provider.failed", message: `Provider marked as failed: ${reason}`, providerId }),

  providerRecovered: (providerId: number) =>
    writeLog({ level: "info", source: `provider:${providerId}`, event: "provider.recovered", message: `Provider recovered and re-enabled`, providerId }),

  qualityReject: (providerId: number, requestId: number, score: number, minScore: number) =>
    writeLog({ level: "warn", source: "quality", event: "response.rejected", message: `Response rejected: score ${score} < min ${minScore}`, providerId, requestId, details: { score, minScore } }),

  retryTriggered: (requestId: number, retryNumber: number, maxRetries: number) =>
    writeLog({ level: "info", source: "router", event: "request.retry", message: `Retry ${retryNumber}/${maxRetries} triggered`, requestId, details: { retryNumber, maxRetries } }),

  analysisStarted: (scope: string, providerId?: number) =>
    writeLog({ level: "info", source: "analyzer", event: "analysis.started", message: `${scope} analysis started${providerId ? ` for provider ${providerId}` : ""}`, providerId }),

  analysisCompleted: (scope: string, findingsCount: number, decisionsCount: number) =>
    writeLog({ level: "info", source: "analyzer", event: "analysis.completed", message: `${scope} analysis completed: ${findingsCount} findings, ${decisionsCount} decisions` }),

  decisionMade: (type: string, providerId: number | undefined, reasoning: string) =>
    writeLog({ level: "warn", source: "decision", event: `decision.${type}`, message: reasoning, providerId }),

  decisionApplied: (decisionId: number, type: string) =>
    writeLog({ level: "info", source: "decision", event: "decision.applied", message: `Decision #${decisionId} (${type}) applied successfully`, details: { decisionId } }),

  recoveryStarted: (providerId: number) =>
    writeLog({ level: "info", source: "recovery", event: "recovery.started", message: `Recovery process started for provider ${providerId}`, providerId }),

  recoveryCompleted: (providerId: number, success: boolean) =>
    writeLog({ level: success ? "info" : "warn", source: "recovery", event: success ? "recovery.success" : "recovery.failed", message: `Recovery ${success ? "succeeded" : "failed"} for provider ${providerId}`, providerId }),
};

// Real-time streaming support
export function subscribeToLogs(callback: (entry: LogEntry & { createdAt: Date }) => void): () => void {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function getRecentLogs(): (LogEntry & { createdAt: Date })[] {
  return [...LOG_BUFFER];
}
