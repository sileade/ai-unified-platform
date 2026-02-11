import { describe, expect, it, vi, beforeEach } from "vitest";

// ─── Event Logger Tests ─────────────────────────────────────────────
describe("eventLogger", () => {
  it("getRecentLogs returns an array", async () => {
    const { getRecentLogs } = await import("./eventLogger");
    const logs = getRecentLogs();
    expect(Array.isArray(logs)).toBe(true);
  });

  it("subscribeToLogs returns unsubscribe function", async () => {
    const { subscribeToLogs } = await import("./eventLogger");
    const cb = vi.fn();
    const unsub = subscribeToLogs(cb);
    expect(typeof unsub).toBe("function");
    unsub();
  });
});

// ─── Decision Engine Tests ──────────────────────────────────────────
describe("decisionEngine", () => {
  it("processAnalysisResults handles empty findings", async () => {
    const { processAnalysisResults } = await import("./decisionEngine");
    const result = await processAnalysisResults(1, [], [], {});
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBe(0);
  });
});

// ─── Recovery Manager Tests ─────────────────────────────────────────
describe("recoveryManager", () => {
  it("getProviderHealthState returns null for unknown provider", async () => {
    const { getProviderHealthState } = await import("./recoveryManager");
    const state = getProviderHealthState(99999);
    expect(state).toBeNull();
  });

  it("getAllHealthStates returns an array", async () => {
    const { getAllHealthStates } = await import("./recoveryManager");
    const states = getAllHealthStates();
    expect(Array.isArray(states)).toBe(true);
  });

  it("resetRecoveryAttempts does not throw for unknown provider", async () => {
    const { resetRecoveryAttempts } = await import("./recoveryManager");
    expect(() => resetRecoveryAttempts(99999)).not.toThrow();
  });
});

// ─── Router Integration Tests ───────────────────────────────────────
describe("routers - new endpoints exist", () => {
  it("appRouter has logs, analyzer, decisions, health routers", async () => {
    const { appRouter } = await import("./routers");
    // Check that the new routers are registered
    expect(appRouter._def.procedures).toBeDefined();
    const procKeys = Object.keys(appRouter._def.procedures);
    expect(procKeys).toContain("logs.list");
    expect(procKeys).toContain("logs.stats");
    expect(procKeys).toContain("analyzer.sessions");
    expect(procKeys).toContain("analyzer.analyzeBranch");
    expect(procKeys).toContain("analyzer.analyzeGlobal");
    expect(procKeys).toContain("decisions.list");
    expect(procKeys).toContain("decisions.stats");
    expect(procKeys).toContain("decisions.applyDecision");
    expect(procKeys).toContain("decisions.revert");
    expect(procKeys).toContain("health.latest");
    expect(procKeys).toContain("health.runChecks");
    expect(procKeys).toContain("health.attemptRecovery");
    expect(procKeys).toContain("health.resetRecovery");
  });
});
