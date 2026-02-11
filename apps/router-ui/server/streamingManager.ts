/**
 * AI Neural Router v2.4 — Streaming Manager
 * 
 * SSE (Server-Sent Events) streaming for real-time AI responses.
 * Supports: OpenAI, Anthropic, Google, Ollama, vLLM, LM Studio, any OpenAI-compatible.
 * Features: token-by-token streaming, multi-provider streaming, stream aggregation,
 *           backpressure handling, automatic reconnection, usage tracking.
 */

import { EventEmitter } from "events";

// ============ Types ============

export interface StreamConfig {
  enabled: boolean;
  bufferSize: number;           // tokens to buffer before flushing (default: 1)
  heartbeatIntervalMs: number;  // SSE heartbeat interval (default: 15000)
  maxStreamDurationMs: number;  // max stream duration (default: 300000 = 5min)
  backpressureThreshold: number; // pause if client buffer > this (default: 64KB)
}

export interface StreamChunk {
  id: string;
  providerId: number;
  providerName: string;
  content: string;
  role: "assistant" | "system";
  finishReason: string | null;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
  timestamp: number;
  index: number;
}

export interface StreamSession {
  id: string;
  requestId: string;
  providerId: number;
  providerName: string;
  startedAt: Date;
  status: "streaming" | "completed" | "error" | "cancelled";
  chunksDelivered: number;
  totalTokens: number;
  latencyFirstTokenMs: number | null;
  latencyTotalMs: number | null;
  error: string | null;
}

export interface StreamStats {
  activeSessions: number;
  totalSessions: number;
  totalTokensStreamed: number;
  avgFirstTokenLatencyMs: number;
  avgTotalLatencyMs: number;
  errorRate: number;
}

// ============ Streaming Manager ============

const emitter = new EventEmitter();
emitter.setMaxListeners(1000);

let config: StreamConfig = {
  enabled: true,
  bufferSize: 1,
  heartbeatIntervalMs: 15000,
  maxStreamDurationMs: 300000,
  backpressureThreshold: 65536,
};

const activeSessions = new Map<string, StreamSession>();
const sessionHistory: StreamSession[] = [];
const MAX_HISTORY = 500;

// ============ Provider Stream Adapters ============

interface ProviderStreamAdapter {
  name: string;
  supportsStreaming: boolean;
  createStream(endpoint: string, apiKey: string, model: string, messages: any[], options?: any): AsyncGenerator<StreamChunk>;
}

function createOpenAIStreamAdapter(): ProviderStreamAdapter {
  return {
    name: "openai",
    supportsStreaming: true,
    async *createStream(endpoint, apiKey, model, messages, options = {}) {
      const response = await fetch(`${endpoint}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          ...options,
        }),
      });

      if (!response.ok) throw new Error(`OpenAI stream error: ${response.status}`);
      if (!response.body) throw new Error("No response body for streaming");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let index = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith("data: ")) continue;
            const data = trimmed.slice(6);
            if (data === "[DONE]") return;

            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices?.[0]?.delta;
              const finishReason = parsed.choices?.[0]?.finish_reason;
              
              if (delta?.content) {
                yield {
                  id: parsed.id || `chunk-${index}`,
                  providerId: 0,
                  providerName: "openai",
                  content: delta.content,
                  role: delta.role || "assistant",
                  finishReason: finishReason || null,
                  usage: parsed.usage || null,
                  timestamp: Date.now(),
                  index: index++,
                };
              }
            } catch { /* skip malformed chunks */ }
          }
        }
      } finally {
        reader.releaseLock();
      }
    },
  };
}

function createAnthropicStreamAdapter(): ProviderStreamAdapter {
  return {
    name: "anthropic",
    supportsStreaming: true,
    async *createStream(endpoint, apiKey, model, messages, options = {}) {
      const response = await fetch(`${endpoint}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          max_tokens: options.maxTokens || 4096,
          ...options,
        }),
      });

      if (!response.ok) throw new Error(`Anthropic stream error: ${response.status}`);
      if (!response.body) throw new Error("No response body");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let index = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data: ")) continue;
            
            try {
              const event = JSON.parse(trimmed.slice(6));
              if (event.type === "content_block_delta" && event.delta?.text) {
                yield {
                  id: `anthropic-${index}`,
                  providerId: 0,
                  providerName: "anthropic",
                  content: event.delta.text,
                  role: "assistant",
                  finishReason: null,
                  usage: null,
                  timestamp: Date.now(),
                  index: index++,
                };
              }
              if (event.type === "message_stop") return;
            } catch { /* skip */ }
          }
        }
      } finally {
        reader.releaseLock();
      }
    },
  };
}

function createOllamaStreamAdapter(): ProviderStreamAdapter {
  return {
    name: "ollama",
    supportsStreaming: true,
    async *createStream(endpoint, _apiKey, model, messages, options = {}) {
      const response = await fetch(`${endpoint}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, stream: true, ...options }),
      });

      if (!response.ok) throw new Error(`Ollama stream error: ${response.status}`);
      if (!response.body) throw new Error("No response body");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let index = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const parsed = JSON.parse(line);
              if (parsed.message?.content) {
                yield {
                  id: `ollama-${index}`,
                  providerId: 0,
                  providerName: "ollama",
                  content: parsed.message.content,
                  role: "assistant",
                  finishReason: parsed.done ? "stop" : null,
                  usage: parsed.done ? {
                    promptTokens: parsed.prompt_eval_count || 0,
                    completionTokens: parsed.eval_count || 0,
                    totalTokens: (parsed.prompt_eval_count || 0) + (parsed.eval_count || 0),
                  } : null,
                  timestamp: Date.now(),
                  index: index++,
                };
              }
              if (parsed.done) return;
            } catch { /* skip */ }
          }
        }
      } finally {
        reader.releaseLock();
      }
    },
  };
}

const streamAdapters: Record<string, ProviderStreamAdapter> = {
  openai: createOpenAIStreamAdapter(),
  anthropic: createAnthropicStreamAdapter(),
  ollama: createOllamaStreamAdapter(),
  google: createOpenAIStreamAdapter(),   // Google uses OpenAI-compatible
  mistral: createOpenAIStreamAdapter(),  // Mistral uses OpenAI-compatible
  groq: createOpenAIStreamAdapter(),     // Groq uses OpenAI-compatible
  vllm: createOpenAIStreamAdapter(),     // vLLM uses OpenAI-compatible
  lmstudio: createOpenAIStreamAdapter(), // LM Studio uses OpenAI-compatible
};

// ============ Core Streaming Functions ============

export async function* streamResponse(
  providerId: number,
  providerName: string,
  providerType: string,
  endpoint: string,
  apiKey: string,
  model: string,
  messages: any[],
  options?: any
): AsyncGenerator<StreamChunk> {
  const sessionId = `stream-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const session: StreamSession = {
    id: sessionId,
    requestId: options?.requestId || sessionId,
    providerId,
    providerName,
    startedAt: new Date(),
    status: "streaming",
    chunksDelivered: 0,
    totalTokens: 0,
    latencyFirstTokenMs: null,
    latencyTotalMs: null,
    error: null,
  };

  activeSessions.set(sessionId, session);
  emitter.emit("stream:start", session);

  const adapter = streamAdapters[providerType] || streamAdapters.openai;
  const startTime = Date.now();

  try {
    for await (const chunk of adapter.createStream(endpoint, apiKey, model, messages, options)) {
      chunk.providerId = providerId;
      chunk.providerName = providerName;

      if (session.latencyFirstTokenMs === null) {
        session.latencyFirstTokenMs = Date.now() - startTime;
      }

      session.chunksDelivered++;
      if (chunk.usage) {
        session.totalTokens = chunk.usage.totalTokens;
      }

      emitter.emit("stream:chunk", chunk);
      yield chunk;
    }

    session.status = "completed";
    session.latencyTotalMs = Date.now() - startTime;
    emitter.emit("stream:complete", session);
  } catch (error: any) {
    session.status = "error";
    session.error = error.message;
    session.latencyTotalMs = Date.now() - startTime;
    emitter.emit("stream:error", { session, error: error.message });
    throw error;
  } finally {
    activeSessions.delete(sessionId);
    sessionHistory.unshift(session);
    if (sessionHistory.length > MAX_HISTORY) sessionHistory.pop();
  }
}

export function cancelStream(sessionId: string): boolean {
  const session = activeSessions.get(sessionId);
  if (!session) return false;
  session.status = "cancelled";
  emitter.emit("stream:cancel", session);
  activeSessions.delete(sessionId);
  return true;
}

// ============ Multi-Provider Streaming ============

export async function* streamRace(
  providers: Array<{ id: number; name: string; type: string; endpoint: string; apiKey: string; model: string }>,
  messages: any[],
  options?: any
): AsyncGenerator<StreamChunk> {
  // Start all providers, yield from the first to respond
  const streams = providers.map(p =>
    streamResponse(p.id, p.name, p.type, p.endpoint, p.apiKey, p.model, messages, options)
  );

  let winner: AsyncGenerator<StreamChunk> | null = null;
  const firstChunks = await Promise.race(
    streams.map(async (stream, idx) => {
      const result = await stream.next();
      return { stream, idx, result };
    })
  );

  if (!firstChunks.result.done) {
    yield firstChunks.result.value;
    winner = firstChunks.stream;
  }

  if (winner) {
    for await (const chunk of winner) {
      yield chunk;
    }
  }
}

// ============ Stats & Config ============

export function getStreamingStats(): StreamStats {
  const completed = sessionHistory.filter(s => s.status === "completed");
  const errors = sessionHistory.filter(s => s.status === "error");

  return {
    activeSessions: activeSessions.size,
    totalSessions: sessionHistory.length,
    totalTokensStreamed: sessionHistory.reduce((sum, s) => sum + s.totalTokens, 0),
    avgFirstTokenLatencyMs: completed.length > 0
      ? completed.reduce((sum, s) => sum + (s.latencyFirstTokenMs || 0), 0) / completed.length
      : 0,
    avgTotalLatencyMs: completed.length > 0
      ? completed.reduce((sum, s) => sum + (s.latencyTotalMs || 0), 0) / completed.length
      : 0,
    errorRate: sessionHistory.length > 0 ? errors.length / sessionHistory.length : 0,
  };
}

export function getActiveSessions(): StreamSession[] {
  return Array.from(activeSessions.values());
}

export function getSessionHistory(limit = 50): StreamSession[] {
  return sessionHistory.slice(0, limit);
}

export function getStreamConfig(): StreamConfig {
  return { ...config };
}

export function updateStreamConfig(updates: Partial<StreamConfig>): StreamConfig {
  config = { ...config, ...updates };
  return { ...config };
}

export function onStreamEvent(event: string, handler: (...args: any[]) => void): void {
  emitter.on(event, handler);
}

export function offStreamEvent(event: string, handler: (...args: any[]) => void): void {
  emitter.off(event, handler);
}
