import { invokeLLM } from "./_core/llm";
import type { Provider } from "../drizzle/schema";

export interface ProviderResponse {
  content: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  error?: string;
  model?: string;
}

export interface DiscoveredModel {
  id: string;
  name: string;
  size?: string;
  modified?: string;
  details?: Record<string, unknown>;
}

// ─── Rate Limiter ─────────────────────────────────────────────────────
const rateLimitBuckets = new Map<number, { tokens: number; lastRefill: number }>();

function checkRateLimit(provider: Provider): boolean {
  if (!provider.rateLimit) return true;
  const now = Date.now();
  let bucket = rateLimitBuckets.get(provider.id);
  if (!bucket) {
    bucket = { tokens: provider.rateLimit, lastRefill: now };
    rateLimitBuckets.set(provider.id, bucket);
  }
  const elapsed = (now - bucket.lastRefill) / 60000; // minutes
  bucket.tokens = Math.min(provider.rateLimit, bucket.tokens + elapsed * provider.rateLimit);
  bucket.lastRefill = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

// ─── Endpoint URL builders per provider type ──────────────────────────
function getChatEndpoint(provider: Provider): string {
  const base = (provider.baseUrl || "").replace(/\/$/, "");
  switch (provider.type) {
    case "ollama":
      return `${base || "http://localhost:11434"}/api/chat`;
    case "lmstudio":
      return `${base || "http://localhost:1234"}/v1/chat/completions`;
    case "vllm":
      return `${base || "http://localhost:8000"}/v1/chat/completions`;
    case "textgen":
      return `${base || "http://localhost:5000"}/v1/chat/completions`;
    case "openai":
      return `${base || "https://api.openai.com"}/v1/chat/completions`;
    case "anthropic":
      return `${base || "https://api.anthropic.com"}/v1/messages`;
    case "google":
      return `${base || "https://generativelanguage.googleapis.com"}/v1beta/models/${provider.model}:generateContent`;
    case "mistral":
      return `${base || "https://api.mistral.ai"}/v1/chat/completions`;
    case "groq":
      return `${base || "https://api.groq.com/openai"}/v1/chat/completions`;
    case "openrouter":
      return `${base || "https://openrouter.ai/api"}/v1/chat/completions`;
    case "openai_compatible":
    case "custom":
    default:
      return `${base}/v1/chat/completions`;
  }
}

function getModelsEndpoint(provider: Provider): string {
  const base = (provider.baseUrl || "").replace(/\/$/, "");
  switch (provider.type) {
    case "ollama":
      return `${base || "http://localhost:11434"}/api/tags`;
    case "lmstudio":
      return `${base || "http://localhost:1234"}/v1/models`;
    case "vllm":
      return `${base || "http://localhost:8000"}/v1/models`;
    case "textgen":
      return `${base || "http://localhost:5000"}/v1/internal/model/list`;
    case "openai":
      return `${base || "https://api.openai.com"}/v1/models`;
    case "mistral":
      return `${base || "https://api.mistral.ai"}/v1/models`;
    case "groq":
      return `${base || "https://api.groq.com/openai"}/v1/models`;
    case "openrouter":
      return `${base || "https://openrouter.ai/api"}/v1/models`;
    case "openai_compatible":
    case "custom":
    default:
      return `${base}/v1/models`;
  }
}

// ─── Anthropic format adapter ─────────────────────────────────────────
function buildAnthropicBody(
  provider: Provider,
  messages: Array<{ role: string; content: string }>,
  config: Record<string, unknown>
) {
  const systemMsg = messages.find(m => m.role === "system");
  const userMessages = messages.filter(m => m.role !== "system").map(m => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: m.content,
  }));
  return {
    model: provider.model,
    max_tokens: (config.maxTokens as number) || 4096,
    system: systemMsg?.content || undefined,
    messages: userMessages,
    temperature: config.temperature ?? undefined,
    top_p: config.topP ?? undefined,
  };
}

function parseAnthropicResponse(data: any): { content: string; tokens: { prompt: number; completion: number; total: number } } {
  const content = data.content?.map((b: any) => b.type === "text" ? b.text : "").join("") || "";
  return {
    content,
    tokens: {
      prompt: data.usage?.input_tokens || 0,
      completion: data.usage?.output_tokens || 0,
      total: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0),
    },
  };
}

// ─── Google format adapter ────────────────────────────────────────────
function buildGoogleBody(
  messages: Array<{ role: string; content: string }>,
  config: Record<string, unknown>
) {
  const contents = messages.filter(m => m.role !== "system").map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const systemMsg = messages.find(m => m.role === "system");
  return {
    contents,
    systemInstruction: systemMsg ? { parts: [{ text: systemMsg.content }] } : undefined,
    generationConfig: {
      temperature: config.temperature ?? undefined,
      topP: config.topP ?? undefined,
      maxOutputTokens: (config.maxTokens as number) || 4096,
    },
  };
}

function parseGoogleResponse(data: any): { content: string; tokens: { prompt: number; completion: number; total: number } } {
  const content = data.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
  return {
    content,
    tokens: {
      prompt: data.usageMetadata?.promptTokenCount || 0,
      completion: data.usageMetadata?.candidatesTokenCount || 0,
      total: data.usageMetadata?.totalTokenCount || 0,
    },
  };
}

// ─── Ollama format adapter ────────────────────────────────────────────
function buildOllamaBody(
  provider: Provider,
  messages: Array<{ role: string; content: string }>,
  config: Record<string, unknown>
) {
  return {
    model: provider.model,
    messages,
    stream: false,
    options: {
      temperature: config.temperature ?? undefined,
      top_p: config.topP ?? undefined,
      num_predict: (config.maxTokens as number) || undefined,
    },
  };
}

function parseOllamaResponse(data: any): { content: string; tokens: { prompt: number; completion: number; total: number } } {
  return {
    content: data.message?.content || "",
    tokens: {
      prompt: data.prompt_eval_count || 0,
      completion: data.eval_count || 0,
      total: (data.prompt_eval_count || 0) + (data.eval_count || 0),
    },
  };
}

// ─── OpenAI-compatible format (used by most providers) ────────────────
function buildOpenAIBody(
  provider: Provider,
  messages: Array<{ role: string; content: string }>,
  config: Record<string, unknown>
) {
  return {
    model: provider.model,
    messages,
    max_tokens: (config.maxTokens as number) || 4096,
    temperature: config.temperature ?? undefined,
    top_p: config.topP ?? undefined,
  };
}

function parseOpenAIResponse(data: any): { content: string; tokens: { prompt: number; completion: number; total: number } } {
  return {
    content: data.choices?.[0]?.message?.content || "",
    tokens: {
      prompt: data.usage?.prompt_tokens || 0,
      completion: data.usage?.completion_tokens || 0,
      total: data.usage?.total_tokens || 0,
    },
  };
}

// ─── Auth headers per provider type ───────────────────────────────────
function getAuthHeaders(provider: Provider): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (provider.type === "anthropic") {
    if (provider.apiKey) headers["x-api-key"] = provider.apiKey;
    headers["anthropic-version"] = "2023-06-01";
  } else if (provider.type === "google") {
    // Google uses query param for key, no auth header needed
  } else if (provider.type === "ollama" || provider.type === "lmstudio" || provider.type === "textgen") {
    // Local models typically don't need auth
    if (provider.apiKey) headers["Authorization"] = `Bearer ${provider.apiKey}`;
  } else {
    if (provider.apiKey) headers["Authorization"] = `Bearer ${provider.apiKey}`;
  }
  return headers;
}

// ─── Main call function ───────────────────────────────────────────────
export async function callProvider(
  provider: Provider,
  prompt: string,
  systemPrompt?: string
): Promise<ProviderResponse> {
  const startTime = Date.now();

  try {
    // Rate limit check
    if (!checkRateLimit(provider)) {
      return {
        content: "",
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - startTime,
        error: `Rate limit exceeded for provider ${provider.name} (${provider.rateLimit} req/min)`,
        model: provider.model,
      };
    }

    const messages: Array<{ role: string; content: string }> = [];
    if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
    messages.push({ role: "user", content: prompt });

    const config = (provider.config as Record<string, unknown>) || {};

    // If no apiKey and no baseUrl — use built-in Forge API
    if (!provider.apiKey && !provider.baseUrl) {
      return await callForgeProvider(messages, startTime, provider.model);
    }

    // Build request based on provider type
    const endpoint = getChatEndpoint(provider);
    let body: unknown;
    let parseResponse: (data: any) => { content: string; tokens: { prompt: number; completion: number; total: number } };

    switch (provider.type) {
      case "anthropic":
        body = buildAnthropicBody(provider, messages, config);
        parseResponse = parseAnthropicResponse;
        break;
      case "google": {
        body = buildGoogleBody(messages, config);
        parseResponse = parseGoogleResponse;
        break;
      }
      case "ollama":
        body = buildOllamaBody(provider, messages, config);
        parseResponse = parseOllamaResponse;
        break;
      default:
        body = buildOpenAIBody(provider, messages, config);
        parseResponse = parseOpenAIResponse;
        break;
    }

    // Add Google API key as query param
    let url = endpoint;
    if (provider.type === "google" && provider.apiKey) {
      url += `?key=${provider.apiKey}`;
    }

    const response = await fetch(url, {
      method: "POST",
      headers: getAuthHeaders(provider),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(provider.timeoutMs),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Provider ${provider.name} error: ${response.status} ${errorText.slice(0, 500)}`);
    }

    const data = await response.json() as any;
    const parsed = parseResponse(data);
    const latencyMs = Date.now() - startTime;

    return {
      content: parsed.content,
      promptTokens: parsed.tokens.prompt,
      completionTokens: parsed.tokens.completion,
      totalTokens: parsed.tokens.total,
      latencyMs,
      model: provider.model,
    };
  } catch (error) {
    return {
      content: "",
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      latencyMs: Date.now() - startTime,
      error: String(error),
      model: provider.model,
    };
  }
}

// ─── Forge (built-in) provider ────────────────────────────────────────
async function callForgeProvider(
  messages: Array<{ role: string; content: string }>,
  startTime: number,
  model?: string
): Promise<ProviderResponse> {
  const result = await invokeLLM({ messages: messages as any });
  const latencyMs = Date.now() - startTime;
  const choice = result.choices[0];
  const content = typeof choice?.message?.content === "string"
    ? choice.message.content
    : Array.isArray(choice?.message?.content)
      ? choice.message.content.map((p: any) => p.type === "text" ? p.text : "").join("")
      : "";

  return {
    content,
    promptTokens: result.usage?.prompt_tokens || 0,
    completionTokens: result.usage?.completion_tokens || 0,
    totalTokens: result.usage?.total_tokens || 0,
    latencyMs,
    model: model || "forge-default",
  };
}

// ─── Discover available models from endpoint ──────────────────────────
export async function discoverModels(provider: Provider): Promise<DiscoveredModel[]> {
  try {
    const endpoint = getModelsEndpoint(provider);
    let url = endpoint;
    if (provider.type === "google" && provider.apiKey) {
      url += `?key=${provider.apiKey}`;
    }

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (provider.apiKey && provider.type !== "google") {
      if (provider.type === "anthropic") {
        headers["x-api-key"] = provider.apiKey;
        headers["anthropic-version"] = "2023-06-01";
      } else {
        headers["Authorization"] = `Bearer ${provider.apiKey}`;
      }
    }

    const response = await fetch(url, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) return [];
    const data = await response.json() as any;

    // Parse based on provider type
    switch (provider.type) {
      case "ollama": {
        const models = data.models || [];
        return models.map((m: any) => ({
          id: m.name || m.model,
          name: m.name || m.model,
          size: m.size ? `${(m.size / 1e9).toFixed(1)}GB` : undefined,
          modified: m.modified_at,
          details: m.details,
        }));
      }
      case "textgen": {
        const names = data.model_names || data.data?.map((m: any) => m.id) || [];
        return names.map((n: string) => ({ id: n, name: n }));
      }
      case "anthropic": {
        // Anthropic doesn't have a models list endpoint; return known models
        return [
          { id: "claude-sonnet-4-20250514", name: "Claude Sonnet 4" },
          { id: "claude-3-5-haiku-20241022", name: "Claude 3.5 Haiku" },
          { id: "claude-3-opus-20240229", name: "Claude 3 Opus" },
        ];
      }
      default: {
        // OpenAI-compatible format
        const models = data.data || data.models || [];
        return models.map((m: any) => ({
          id: m.id,
          name: m.id,
          details: { owned_by: m.owned_by, created: m.created },
        }));
      }
    }
  } catch (error) {
    console.error(`[ProviderAdapter] Failed to discover models for ${provider.name}:`, error);
    return [];
  }
}

// ─── Test connection ──────────────────────────────────────────────────
export async function testProviderConnection(
  provider: Provider
): Promise<{ success: boolean; latencyMs: number; error?: string; models?: DiscoveredModel[] }> {
  const startTime = Date.now();
  try {
    // First try to discover models (lighter check)
    const models = await discoverModels(provider);
    if (models.length > 0) {
      return { success: true, latencyMs: Date.now() - startTime, models };
    }

    // Fallback: send a test message
    const result = await callProvider(
      provider,
      "Reply with 'OK' if you can hear me.",
      "You are a connection test. Reply only with 'OK'."
    );
    const latencyMs = Date.now() - startTime;
    if (result.error) {
      return { success: false, latencyMs, error: result.error };
    }
    return { success: true, latencyMs };
  } catch (error) {
    return { success: false, latencyMs: Date.now() - startTime, error: String(error) };
  }
}

// ─── Provider templates for quick-add ─────────────────────────────────
export const PROVIDER_TEMPLATES: Record<string, {
  name: string;
  type: Provider["type"];
  connectionMode: "local" | "remote";
  baseUrl: string;
  defaultModel: string;
  description: string;
  requiresApiKey: boolean;
}> = {
  ollama: {
    name: "Ollama (Local)",
    type: "ollama",
    connectionMode: "local",
    baseUrl: "http://localhost:11434",
    defaultModel: "llama3.1",
    description: "Run open-source models locally via Ollama",
    requiresApiKey: false,
  },
  lmstudio: {
    name: "LM Studio (Local)",
    type: "lmstudio",
    connectionMode: "local",
    baseUrl: "http://localhost:1234",
    defaultModel: "local-model",
    description: "Run models via LM Studio local server",
    requiresApiKey: false,
  },
  vllm: {
    name: "vLLM (Local)",
    type: "vllm",
    connectionMode: "local",
    baseUrl: "http://localhost:8000",
    defaultModel: "meta-llama/Llama-3.1-8B-Instruct",
    description: "High-performance inference with vLLM",
    requiresApiKey: false,
  },
  textgen: {
    name: "Text Generation WebUI (Local)",
    type: "textgen",
    connectionMode: "local",
    baseUrl: "http://localhost:5000",
    defaultModel: "local-model",
    description: "oobabooga text-generation-webui with OpenAI API",
    requiresApiKey: false,
  },
  openai: {
    name: "OpenAI",
    type: "openai",
    connectionMode: "remote",
    baseUrl: "https://api.openai.com",
    defaultModel: "gpt-4o",
    description: "GPT-4o, GPT-4o-mini, o1 and other OpenAI models",
    requiresApiKey: true,
  },
  anthropic: {
    name: "Anthropic",
    type: "anthropic",
    connectionMode: "remote",
    baseUrl: "https://api.anthropic.com",
    defaultModel: "claude-sonnet-4-20250514",
    description: "Claude Sonnet, Haiku, Opus models",
    requiresApiKey: true,
  },
  google: {
    name: "Google AI (Gemini)",
    type: "google",
    connectionMode: "remote",
    baseUrl: "https://generativelanguage.googleapis.com",
    defaultModel: "gemini-2.0-flash",
    description: "Gemini 2.0 Flash, Pro and other Google models",
    requiresApiKey: true,
  },
  mistral: {
    name: "Mistral AI",
    type: "mistral",
    connectionMode: "remote",
    baseUrl: "https://api.mistral.ai",
    defaultModel: "mistral-large-latest",
    description: "Mistral Large, Medium, Small models",
    requiresApiKey: true,
  },
  groq: {
    name: "Groq",
    type: "groq",
    connectionMode: "remote",
    baseUrl: "https://api.groq.com/openai",
    defaultModel: "llama-3.1-70b-versatile",
    description: "Ultra-fast inference with Groq LPU",
    requiresApiKey: true,
  },
  openrouter: {
    name: "OpenRouter",
    type: "openrouter",
    connectionMode: "remote",
    baseUrl: "https://openrouter.ai/api",
    defaultModel: "openai/gpt-4o",
    description: "Access 100+ models through one API",
    requiresApiKey: true,
  },
  forge: {
    name: "Manus Forge (Built-in)",
    type: "custom",
    connectionMode: "remote",
    baseUrl: "",
    defaultModel: "forge-default",
    description: "Built-in AI via Manus platform — no API key needed",
    requiresApiKey: false,
  },
};

// ─── Calculate cost for a response ────────────────────────────────────
export function calculateCost(
  provider: Provider,
  promptTokens: number,
  completionTokens: number
): number {
  const inputCost = (provider.costPerInputToken || 0) * (promptTokens / 1000);
  const outputCost = (provider.costPerOutputToken || 0) * (completionTokens / 1000);
  return inputCost + outputCost;
}
