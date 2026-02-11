import { describe, expect, it, vi, beforeEach } from "vitest";
import { appRouter } from "./routers";
import { COOKIE_NAME } from "../shared/const";
import type { TrpcContext } from "./_core/context";

// Mock db module
vi.mock("./db", () => ({
  listProviders: vi.fn().mockResolvedValue([]),
  getProvider: vi.fn().mockResolvedValue(null),
  createProvider: vi.fn().mockResolvedValue({ id: 1 }),
  updateProvider: vi.fn().mockResolvedValue(undefined),
  deleteProvider: vi.fn().mockResolvedValue(undefined),
  listAgents: vi.fn().mockResolvedValue([]),
  getAgent: vi.fn().mockResolvedValue(null),
  createAgent: vi.fn().mockResolvedValue({ id: 1 }),
  updateAgent: vi.fn().mockResolvedValue(undefined),
  deleteAgent: vi.fn().mockResolvedValue(undefined),
  listRoutingRules: vi.fn().mockResolvedValue([]),
  createRoutingRule: vi.fn().mockResolvedValue({ id: 1 }),
  updateRoutingRule: vi.fn().mockResolvedValue(undefined),
  deleteRoutingRule: vi.fn().mockResolvedValue(undefined),
  listRequests: vi.fn().mockResolvedValue([]),
  getRequest: vi.fn().mockResolvedValue(null),
  getResponsesByRequest: vi.fn().mockResolvedValue([]),
  getTrainingEntriesByProvider: vi.fn().mockResolvedValue([]),
  getTrainingStats: vi.fn().mockResolvedValue({ total: 0, avgScore: 0, useful: 0 }),
  getDashboardStats: vi.fn().mockResolvedValue({ totalRequests: 0, totalProviders: 0, avgScore: 0, totalAgents: 0, avgLatency: 0, completedRequests: 0 }),
  getProviderPerformance: vi.fn().mockResolvedValue([]),
  getRecentRequests: vi.fn().mockResolvedValue([]),
  getRequestCountByDay: vi.fn().mockResolvedValue([]),
  getActiveProviders: vi.fn().mockResolvedValue([]),
  getActiveRoutingRules: vi.fn().mockResolvedValue([]),
}));

// Mock routerEngine
vi.mock("./routerEngine", () => ({
  routeRequest: vi.fn().mockResolvedValue({
    requestId: 1,
    bestResponse: { content: "test", score: 8, reason: "Good", providerId: 1, providerName: "Test", latencyMs: 100, retryNumber: 0 },
    allResponses: [],
    status: "completed",
    totalRetries: 0,
  }),
}));

// Mock providerAdapter
vi.mock("./providerAdapter", () => ({
  testProviderConnection: vi.fn().mockResolvedValue({ success: true, latencyMs: 100 }),
}));

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext() {
  const clearedCookies: { name: string; options: Record<string, unknown> }[] = [];
  const user: AuthenticatedUser = {
    id: 1, openId: "test-user", email: "test@example.com", name: "Test User",
    loginMethod: "manus", role: "user", createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date(),
  };
  const ctx: TrpcContext = {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: (name: string, options: Record<string, unknown>) => { clearedCookies.push({ name, options }); } } as TrpcContext["res"],
  };
  return { ctx, clearedCookies };
}

function createPublicContext() {
  const ctx: TrpcContext = {
    user: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: vi.fn() } as TrpcContext["res"],
  };
  return { ctx };
}

describe("auth.logout", () => {
  it("clears the session cookie and reports success", async () => {
    const { ctx, clearedCookies } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.logout();
    expect(result).toEqual({ success: true });
    expect(clearedCookies).toHaveLength(1);
    expect(clearedCookies[0]?.name).toBe(COOKIE_NAME);
  });
});

describe("auth.me", () => {
  it("returns user when authenticated", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.me();
    expect(result).not.toBeNull();
    expect(result?.name).toBe("Test User");
  });

  it("returns null when not authenticated", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.me();
    expect(result).toBeNull();
  });
});

describe("providers", () => {
  it("lists providers (authenticated)", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.providers.list();
    expect(Array.isArray(result)).toBe(true);
  });

  it("creates a provider", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.providers.create({
      name: "Test Provider", type: "openai", model: "gpt-4o",
    });
    expect(result).toHaveProperty("id");
  });

  it("deletes a provider", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.providers.remove({ id: 1 });
    expect(result).toEqual({ success: true });
  });
});

describe("agents", () => {
  it("lists agents (authenticated)", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.agents.list();
    expect(Array.isArray(result)).toBe(true);
  });

  it("creates an agent", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.agents.create({
      name: "Test Agent", systemPrompt: "You are a test agent.",
    });
    expect(result).toHaveProperty("id");
  });
});

describe("chat", () => {
  it("sends a message in single mode", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.chat.send({
      prompt: "Hello world", mode: "single",
    });
    expect(result).toHaveProperty("requestId");
    expect(result).toHaveProperty("bestResponse");
    expect(result.status).toBe("completed");
  });
});

describe("analytics", () => {
  it("returns dashboard stats", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.analytics.dashboard();
    expect(result).toHaveProperty("totalRequests");
    expect(result).toHaveProperty("totalProviders");
    expect(result).toHaveProperty("avgScore");
  });

  it("returns provider performance", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.analytics.providerPerformance();
    expect(Array.isArray(result)).toBe(true);
  });
});

describe("routing rules", () => {
  it("lists routing rules", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.routing.list();
    expect(Array.isArray(result)).toBe(true);
  });

  it("creates a routing rule", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.routing.create({
      name: "Code Rule", pattern: "(code|programming)", priority: 5,
    });
    expect(result).toHaveProperty("id");
  });
});
