import { describe, it, expect, vi } from "vitest";

/**
 * Provider Adapter — Unit Tests
 * Tests the provider abstraction layer that normalizes API calls
 * across different AI providers (OpenAI, Anthropic, Google, Ollama, etc.)
 */

// ─── Mock fetch for provider API calls ─────────────────────────

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// ─── Provider Configuration Types ──────────────────────────────

interface ProviderConfig {
  id: number;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  type: "openai" | "anthropic" | "google" | "ollama" | "groq" | "mistral";
  maxTokens: number;
  temperature: number;
}

// ─── Simulated Provider Adapter Logic ──────────────────────────

function buildRequestBody(provider: ProviderConfig, prompt: string, systemPrompt?: string): object {
  const messages: Array<{ role: string; content: string }> = [];
  if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
  messages.push({ role: "user", content: prompt });

  switch (provider.type) {
    case "openai":
    case "groq":
    case "mistral":
    case "ollama":
      return {
        model: provider.model,
        messages,
        max_tokens: provider.maxTokens,
        temperature: provider.temperature,
      };
    case "anthropic":
      return {
        model: provider.model,
        messages: messages.filter(m => m.role !== "system"),
        system: systemPrompt || "",
        max_tokens: provider.maxTokens,
        temperature: provider.temperature,
      };
    case "google":
      return {
        contents: messages.map(m => ({
          role: m.role === "system" ? "user" : m.role,
          parts: [{ text: m.content }],
        })),
        generationConfig: {
          maxOutputTokens: provider.maxTokens,
          temperature: provider.temperature,
        },
      };
    default:
      throw new Error(`Unknown provider type: ${provider.type}`);
  }
}

function parseResponse(provider: ProviderConfig, data: any): { content: string; tokens: number } {
  switch (provider.type) {
    case "openai":
    case "groq":
    case "mistral":
    case "ollama":
      return {
        content: data?.choices?.[0]?.message?.content || "",
        tokens: data?.usage?.total_tokens || 0,
      };
    case "anthropic":
      return {
        content: data?.content?.[0]?.text || "",
        tokens: (data?.usage?.input_tokens || 0) + (data?.usage?.output_tokens || 0),
      };
    case "google":
      return {
        content: data?.candidates?.[0]?.content?.parts?.[0]?.text || "",
        tokens: data?.usageMetadata?.totalTokenCount || 0,
      };
    default:
      return { content: "", tokens: 0 };
  }
}

function calculateCost(provider: ProviderConfig, inputTokens: number, outputTokens: number): number {
  const pricing: Record<string, { input: number; output: number }> = {
    "gpt-4": { input: 0.03, output: 0.06 },
    "gpt-4o": { input: 0.005, output: 0.015 },
    "gpt-4o-mini": { input: 0.00015, output: 0.0006 },
    "claude-3-opus": { input: 0.015, output: 0.075 },
    "claude-3-sonnet": { input: 0.003, output: 0.015 },
    "claude-3-haiku": { input: 0.00025, output: 0.00125 },
  };

  const price = pricing[provider.model];
  if (!price) return 0; // Free or unknown model

  return (inputTokens / 1000) * price.input + (outputTokens / 1000) * price.output;
}

// ─── Tests ─────────────────────────────────────────────────────

describe("Provider Adapter — Unit Tests", () => {

  describe("Request Body Building", () => {
    it("should build OpenAI-compatible request", () => {
      const provider: ProviderConfig = {
        id: 1, name: "GPT-4", baseUrl: "https://api.openai.com/v1",
        apiKey: "sk-test", model: "gpt-4", type: "openai",
        maxTokens: 4096, temperature: 0.7,
      };

      const body = buildRequestBody(provider, "Hello", "You are helpful") as any;
      expect(body.model).toBe("gpt-4");
      expect(body.messages).toHaveLength(2);
      expect(body.messages[0].role).toBe("system");
      expect(body.messages[1].role).toBe("user");
      expect(body.max_tokens).toBe(4096);
      expect(body.temperature).toBe(0.7);
    });

    it("should build Anthropic request with separate system prompt", () => {
      const provider: ProviderConfig = {
        id: 2, name: "Claude", baseUrl: "https://api.anthropic.com",
        apiKey: "sk-ant-test", model: "claude-3-sonnet", type: "anthropic",
        maxTokens: 4096, temperature: 0.7,
      };

      const body = buildRequestBody(provider, "Hello", "You are helpful") as any;
      expect(body.system).toBe("You are helpful");
      expect(body.messages).toHaveLength(1); // Only user message
      expect(body.messages[0].role).toBe("user");
    });

    it("should build Google AI request with parts format", () => {
      const provider: ProviderConfig = {
        id: 3, name: "Gemini", baseUrl: "https://generativelanguage.googleapis.com",
        apiKey: "test-key", model: "gemini-pro", type: "google",
        maxTokens: 4096, temperature: 0.7,
      };

      const body = buildRequestBody(provider, "Hello", "You are helpful") as any;
      expect(body.contents).toBeDefined();
      expect(body.contents[0].parts[0].text).toBe("You are helpful");
      expect(body.generationConfig.maxOutputTokens).toBe(4096);
    });

    it("should build Ollama request (OpenAI-compatible)", () => {
      const provider: ProviderConfig = {
        id: 4, name: "Ollama", baseUrl: "http://localhost:11434",
        apiKey: "ollama", model: "llama3", type: "ollama",
        maxTokens: 2048, temperature: 0.5,
      };

      const body = buildRequestBody(provider, "Hello") as any;
      expect(body.model).toBe("llama3");
      expect(body.messages).toHaveLength(1); // No system prompt
    });

    it("should throw for unknown provider type", () => {
      const provider = {
        id: 99, name: "Unknown", baseUrl: "", apiKey: "",
        model: "test", type: "unknown" as any, maxTokens: 100, temperature: 0.5,
      };

      expect(() => buildRequestBody(provider, "test")).toThrow("Unknown provider type");
    });
  });

  describe("Response Parsing", () => {
    it("should parse OpenAI response", () => {
      const provider: ProviderConfig = {
        id: 1, name: "GPT-4", baseUrl: "", apiKey: "",
        model: "gpt-4", type: "openai", maxTokens: 4096, temperature: 0.7,
      };

      const data = {
        choices: [{ message: { content: "Hello world" } }],
        usage: { total_tokens: 50 },
      };

      const result = parseResponse(provider, data);
      expect(result.content).toBe("Hello world");
      expect(result.tokens).toBe(50);
    });

    it("should parse Anthropic response", () => {
      const provider: ProviderConfig = {
        id: 2, name: "Claude", baseUrl: "", apiKey: "",
        model: "claude-3-sonnet", type: "anthropic", maxTokens: 4096, temperature: 0.7,
      };

      const data = {
        content: [{ text: "Hello from Claude" }],
        usage: { input_tokens: 10, output_tokens: 20 },
      };

      const result = parseResponse(provider, data);
      expect(result.content).toBe("Hello from Claude");
      expect(result.tokens).toBe(30);
    });

    it("should parse Google AI response", () => {
      const provider: ProviderConfig = {
        id: 3, name: "Gemini", baseUrl: "", apiKey: "",
        model: "gemini-pro", type: "google", maxTokens: 4096, temperature: 0.7,
      };

      const data = {
        candidates: [{ content: { parts: [{ text: "Hello from Gemini" }] } }],
        usageMetadata: { totalTokenCount: 40 },
      };

      const result = parseResponse(provider, data);
      expect(result.content).toBe("Hello from Gemini");
      expect(result.tokens).toBe(40);
    });

    it("should handle empty/malformed response gracefully", () => {
      const provider: ProviderConfig = {
        id: 1, name: "GPT-4", baseUrl: "", apiKey: "",
        model: "gpt-4", type: "openai", maxTokens: 4096, temperature: 0.7,
      };

      const result = parseResponse(provider, {});
      expect(result.content).toBe("");
      expect(result.tokens).toBe(0);
    });

    it("should handle null response", () => {
      const provider: ProviderConfig = {
        id: 1, name: "GPT-4", baseUrl: "", apiKey: "",
        model: "gpt-4", type: "openai", maxTokens: 4096, temperature: 0.7,
      };

      const result = parseResponse(provider, null);
      expect(result.content).toBe("");
      expect(result.tokens).toBe(0);
    });
  });

  describe("Cost Calculation", () => {
    it("should calculate GPT-4 cost correctly", () => {
      const provider: ProviderConfig = {
        id: 1, name: "GPT-4", baseUrl: "", apiKey: "",
        model: "gpt-4", type: "openai", maxTokens: 4096, temperature: 0.7,
      };

      const cost = calculateCost(provider, 1000, 500);
      // 1000/1000 * 0.03 + 500/1000 * 0.06 = 0.03 + 0.03 = 0.06
      expect(cost).toBeCloseTo(0.06, 4);
    });

    it("should calculate GPT-4o-mini cost correctly", () => {
      const provider: ProviderConfig = {
        id: 1, name: "GPT-4o-mini", baseUrl: "", apiKey: "",
        model: "gpt-4o-mini", type: "openai", maxTokens: 4096, temperature: 0.7,
      };

      const cost = calculateCost(provider, 1000, 500);
      // 1000/1000 * 0.00015 + 500/1000 * 0.0006 = 0.00015 + 0.0003 = 0.00045
      expect(cost).toBeCloseTo(0.00045, 6);
    });

    it("should return 0 for free/unknown models", () => {
      const provider: ProviderConfig = {
        id: 4, name: "Ollama", baseUrl: "", apiKey: "",
        model: "llama3", type: "ollama", maxTokens: 2048, temperature: 0.5,
      };

      const cost = calculateCost(provider, 1000, 500);
      expect(cost).toBe(0);
    });

    it("should handle zero tokens", () => {
      const provider: ProviderConfig = {
        id: 1, name: "GPT-4", baseUrl: "", apiKey: "",
        model: "gpt-4", type: "openai", maxTokens: 4096, temperature: 0.7,
      };

      const cost = calculateCost(provider, 0, 0);
      expect(cost).toBe(0);
    });
  });
});
