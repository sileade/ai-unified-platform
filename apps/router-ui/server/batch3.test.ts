import { describe, expect, it } from "vitest";

// ─── Provider Adapter Tests ─────────────────────────────────────────
describe("providerAdapter", () => {
  it("PROVIDER_TEMPLATES is an object with provider types", async () => {
    const { PROVIDER_TEMPLATES } = await import("./providerAdapter");
    expect(PROVIDER_TEMPLATES).toBeDefined();
    expect(typeof PROVIDER_TEMPLATES).toBe("object");
    const types = Object.keys(PROVIDER_TEMPLATES);
    expect(types.length).toBeGreaterThan(0);
    expect(types).toContain("openai");
    expect(types).toContain("anthropic");
  });

  it("templates have correct connectionMode for local providers", async () => {
    const { PROVIDER_TEMPLATES } = await import("./providerAdapter");
    const ollama = PROVIDER_TEMPLATES["ollama"];
    expect(ollama).toBeDefined();
    expect(ollama.connectionMode).toBe("local");
  });

  it("templates have correct connectionMode for remote providers", async () => {
    const { PROVIDER_TEMPLATES } = await import("./providerAdapter");
    const openai = PROVIDER_TEMPLATES["openai"];
    expect(openai).toBeDefined();
    expect(openai.connectionMode).toBe("remote");
  });
});

// ─── Webhook Manager Tests ──────────────────────────────────────────
describe("webhookManager", () => {
  it("exports dispatchWebhookEvent function", async () => {
    const mod = await import("./webhookManager");
    expect(typeof mod.dispatchWebhookEvent).toBe("function");
  });

  it("exports event emitter functions", async () => {
    const mod = await import("./webhookManager");
    expect(typeof mod.emitProviderFailed).toBe("function");
    expect(typeof mod.emitQualityLow).toBe("function");
    expect(typeof mod.emitAllProvidersFailing).toBe("function");
    expect(typeof mod.emitDecisionApplied).toBe("function");
    expect(typeof mod.emitProviderRecovered).toBe("function");
  });


});

// ─── Training Export Tests ──────────────────────────────────────────
describe("trainingExport", () => {
  it("module exports export functions", async () => {
    const mod = await import("./trainingExport");
    expect(typeof mod.exportAsJsonl).toBe("function");
    expect(typeof mod.exportAsCsv).toBe("function");
    expect(typeof mod.getExportStats).toBe("function");
  });
});

// ─── Health Scheduler Tests ─────────────────────────────────────────
describe("healthScheduler", () => {
  it("isSchedulerRunning returns boolean", async () => {
    const { isSchedulerRunning } = await import("./healthScheduler");
    expect(typeof isSchedulerRunning()).toBe("boolean");
  });

  it("startHealthScheduler and stopHealthScheduler work", async () => {
    const { startHealthScheduler, stopHealthScheduler, isSchedulerRunning } = await import("./healthScheduler");
    
    expect(isSchedulerRunning()).toBe(false);
    startHealthScheduler(1);
    expect(isSchedulerRunning()).toBe(true);
    stopHealthScheduler();
    expect(isSchedulerRunning()).toBe(false);
  });
});

// ─── A/B Testing Module Tests ───────────────────────────────────────
describe("abTesting", () => {
  it("module exports runAbTest function", async () => {
    const mod = await import("./abTesting");
    expect(typeof mod.runAbTest).toBe("function");
  });
});

// ─── Router Tests (new routes exist) ────────────────────────────────
describe("appRouter - new routes", () => {
  it("has webhookRoutes router", async () => {
    const { appRouter } = await import("./routers");
    expect(appRouter._def.procedures).toHaveProperty("webhookRoutes.list");
    expect(appRouter._def.procedures).toHaveProperty("webhookRoutes.create");
  });

  it("has abTests router", async () => {
    const { appRouter } = await import("./routers");
    expect(appRouter._def.procedures).toHaveProperty("abTests.list");
    expect(appRouter._def.procedures).toHaveProperty("abTests.create");
  });

  it("has providerGroups router", async () => {
    const { appRouter } = await import("./routers");
    expect(appRouter._def.procedures).toHaveProperty("providerGroups.list");
    expect(appRouter._def.procedures).toHaveProperty("providerGroups.create");
  });

  it("has settings router", async () => {
    const { appRouter } = await import("./routers");
    expect(appRouter._def.procedures).toHaveProperty("settings.list");
    expect(appRouter._def.procedures).toHaveProperty("settings.upsert");
  });

  it("has health.scheduler router", async () => {
    const { appRouter } = await import("./routers");
    expect(appRouter._def.procedures).toHaveProperty("health.scheduler.status");
    expect(appRouter._def.procedures).toHaveProperty("health.scheduler.start");
    expect(appRouter._def.procedures).toHaveProperty("health.scheduler.stop");
  });

  it("has trainingBox export routes", async () => {
    const { appRouter } = await import("./routers");
    expect(appRouter._def.procedures).toHaveProperty("trainingBox.exportJsonl");
    expect(appRouter._def.procedures).toHaveProperty("trainingBox.exportCsv");
    expect(appRouter._def.procedures).toHaveProperty("trainingBox.exportStats");
  });

  it("has providers.discoverModels route", async () => {
    const { appRouter } = await import("./routers");
    expect(appRouter._def.procedures).toHaveProperty("providers.discoverModels");
    expect(appRouter._def.procedures).toHaveProperty("providers.templates");
  });
});
