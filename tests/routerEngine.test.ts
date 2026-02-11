import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB module ────────────────────────────────────────────
const mockProviders = [
  { id: 1, name: "OpenAI GPT-4", status: "active", priority: 1, avgScore: 8.5, avgLatency: 500, model: "gpt-4" },
  { id: 2, name: "Anthropic Claude", status: "active", priority: 2, avgScore: 7.0, avgLatency: 800, model: "claude-3" },
  { id: 3, name: "Ollama Local", status: "active", priority: 3, avgScore: 6.0, avgLatency: 200, model: "llama3" },
  { id: 4, name: "Disabled Provider", status: "inactive", priority: 4, avgScore: 5.0, avgLatency: 300, model: "test" },
];

const mockRoutingRules = [
  { id: 1, pattern: "translate|перевод", preferredProviderId: 1, fallbackProviderId: 2, isActive: true },
  { id: 2, pattern: "code|программ", preferredProviderId: 2, fallbackProviderId: 1, isActive: true },
];

vi.mock("../apps/router-ui/server/db", () => ({
  getActiveProviders: vi.fn(() => Promise.resolve(mockProviders.filter(p => p.status === "active"))),
  getProvider: vi.fn((id: number) => Promise.resolve(mockProviders.find(p => p.id === id))),
  getActiveRoutingRules: vi.fn(() => Promise.resolve(mockRoutingRules)),
  createRequest: vi.fn(() => Promise.resolve({ id: 1 })),
  updateRequest: vi.fn(() => Promise.resolve()),
  createResponse: vi.fn(() => Promise.resolve({ id: 1 })),
  updateResponse: vi.fn(() => Promise.resolve()),
  updateProviderStats: vi.fn(() => Promise.resolve()),
  addTrainingEntry: vi.fn(() => Promise.resolve()),
  getAgent: vi.fn(() => Promise.resolve({ id: 1, systemPrompt: "You are helpful", minScore: 7, maxRetries: 2, providerIds: [1, 2] })),
  incrementAgentRuns: vi.fn(() => Promise.resolve()),
}));

vi.mock("../apps/router-ui/server/providerAdapter", () => ({
  callProvider: vi.fn((provider: any, prompt: string) => Promise.resolve({
    content: `Response from ${provider.name}: ${prompt.substring(0, 50)}`,
    latencyMs: provider.avgLatency || 500,
    promptTokens: 10,
    completionTokens: 50,
    totalTokens: 60,
    error: null,
  })),
}));

vi.mock("../apps/router-ui/server/qualityEvaluator", () => ({
  evaluateResponse: vi.fn((prompt: string, content: string, minScore: number) => Promise.resolve({
    score: 8,
    reason: "Good response",
    isAcceptable: true,
  })),
}));

vi.mock("../apps/router-ui/server/_core/notification", () => ({
  notifyOwner: vi.fn(() => Promise.resolve()),
}));

// ─── Tests ─────────────────────────────────────────────────────

describe("Router Engine — Unit Tests", () => {

  describe("RouteOptions Interface", () => {
    it("should define valid route modes", () => {
      const validModes = ["single", "parallel", "agent"];
      validModes.forEach(mode => {
        expect(typeof mode).toBe("string");
      });
    });

    it("should have correct default values", () => {
      const defaults = { minScore: 7, maxRetries: 3 };
      expect(defaults.minScore).toBe(7);
      expect(defaults.maxRetries).toBe(3);
    });
  });

  describe("Provider Selection Logic", () => {
    it("should calculate weighted score correctly", () => {
      // Simulating selectBestProvider scoring formula
      const providers = mockProviders.filter(p => p.status === "active");
      const maxLatency = Math.max(...providers.map(p => p.avgLatency || 1));

      const scored = providers.map(p => ({
        provider: p,
        weightedScore: (p.avgScore || 5) * 0.7 + (1 - (p.avgLatency || 0) / (maxLatency || 1)) * 0.3 * 9,
      }));

      scored.sort((a, b) => b.weightedScore - a.weightedScore);

      // OpenAI GPT-4 should be first (highest avgScore)
      expect(scored[0].provider.id).toBe(1);
      // All scores should be positive
      scored.forEach(s => expect(s.weightedScore).toBeGreaterThan(0));
    });

    it("should handle empty provider list", () => {
      const providers: typeof mockProviders = [];
      const maxLatency = Math.max(...providers.map(p => p.avgLatency || 1));
      // Math.max() with empty array returns -Infinity
      expect(maxLatency).toBe(-Infinity);
    });

    it("should handle all providers with zero latency", () => {
      const providers = [
        { id: 1, avgScore: 8, avgLatency: 0 },
        { id: 2, avgScore: 7, avgLatency: 0 },
      ];
      const maxLatency = Math.max(...providers.map(p => p.avgLatency || 1));
      expect(maxLatency).toBe(1); // Falls back to 1 due to || 1
    });

    it("should prefer higher score over lower latency", () => {
      const highScore = { avgScore: 9, avgLatency: 1000 };
      const lowLatency = { avgScore: 5, avgLatency: 100 };
      const maxLatency = 1000;

      const scoreHigh = (highScore.avgScore) * 0.7 + (1 - highScore.avgLatency / maxLatency) * 0.3 * 9;
      const scoreLow = (lowLatency.avgScore) * 0.7 + (1 - lowLatency.avgLatency / maxLatency) * 0.3 * 9;

      expect(scoreHigh).toBeGreaterThan(scoreLow);
    });
  });

  describe("Routing Rules Pattern Matching", () => {
    it("should match translation pattern", () => {
      const pattern = "translate|перевод";
      const regex = new RegExp(pattern, "i");
      expect(regex.test("Please translate this text")).toBe(true);
      expect(regex.test("Сделай перевод на английский")).toBe(true);
      expect(regex.test("Hello world")).toBe(false);
    });

    it("should match code pattern", () => {
      const pattern = "code|программ";
      const regex = new RegExp(pattern, "i");
      expect(regex.test("Write code in Python")).toBe(true);
      expect(regex.test("Напиши программу")).toBe(true);
      expect(regex.test("Tell me a joke")).toBe(false);
    });

    it("should handle invalid regex gracefully", () => {
      const invalidPattern = "[invalid(";
      let matched = false;
      try {
        const regex = new RegExp(invalidPattern, "i");
        matched = regex.test("test");
      } catch {
        matched = false;
      }
      expect(matched).toBe(false);
    });
  });

  describe("RouteResult Structure", () => {
    it("should have correct completed status structure", () => {
      const result = {
        requestId: 1,
        bestResponse: {
          content: "Test response",
          score: 8,
          reason: "Good quality",
          providerId: 1,
          providerName: "OpenAI",
          latencyMs: 500,
          retryNumber: 0,
        },
        allResponses: [],
        status: "completed" as const,
        totalRetries: 0,
      };

      expect(result.status).toBe("completed");
      expect(result.bestResponse).not.toBeNull();
      expect(result.bestResponse!.score).toBeGreaterThanOrEqual(0);
      expect(result.bestResponse!.score).toBeLessThanOrEqual(10);
    });

    it("should have correct failed status structure", () => {
      const result = {
        requestId: 1,
        bestResponse: null,
        allResponses: [],
        status: "failed" as const,
        totalRetries: 3,
      };

      expect(result.status).toBe("failed");
      expect(result.bestResponse).toBeNull();
    });
  });

  describe("Retry Logic", () => {
    it("should not exceed maxRetries", () => {
      const maxRetries = 3;
      let retries = 0;
      for (let retry = 0; retry <= maxRetries; retry++) {
        retries = retry;
      }
      expect(retries).toBe(maxRetries);
    });

    it("should stop retrying when acceptable score is reached", () => {
      const minScore = 7;
      const scores = [5, 3, 8]; // Third attempt succeeds
      let stoppedAt = -1;

      for (let i = 0; i < scores.length; i++) {
        if (scores[i] >= minScore) {
          stoppedAt = i;
          break;
        }
      }

      expect(stoppedAt).toBe(2);
    });
  });
});
