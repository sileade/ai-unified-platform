import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, adminProcedure, router } from "./_core/trpc";
import { z } from "zod";
import {
  listProviders, getProvider, createProvider, updateProvider, deleteProvider, getActiveProviders,
  listRequests, getRequest, getResponsesByRequest,
  listAgents, getAgent, createAgent, updateAgent, deleteAgent,
  listRoutingRules, createRoutingRule, updateRoutingRule, deleteRoutingRule,
  getTrainingEntriesByProvider, getTrainingStats,
  getDashboardStats, getProviderPerformance, getRecentRequests, getRequestCountByDay,
  getSystemLogs, getLogStats,
  getAnalysisSessions, getAnalysisSession,
  getAiDecisions, getDecisionStats,
  getLatestHealthSnapshots, getProviderHealthHistory, getHealthSnapshots,
  listWebhooks, getWebhook, createWebhook, updateWebhook, deleteWebhook,
  listAbTests, getAbTest, createAbTest,
  listProviderGroups, getProviderGroup, createProviderGroup, updateProviderGroup, deleteProviderGroup,
  getSettings, getSetting, upsertSetting,
} from "./db";
import { routeRequest } from "./routerEngine";
import { testProviderConnection, discoverModels, PROVIDER_TEMPLATES } from "./providerAdapter";
import { analyzeBranch, analyzeGlobal } from "./aiAnalyzer";
import { applyDecision, revertDecision } from "./decisionEngine";
import { runHealthChecks as runRecoveryChecks, attemptRecovery, resetRecoveryAttempts } from "./recoveryManager";
import { getRecentLogs } from "./eventLogger";
import { runAbTest } from "./abTesting";
import { exportAsJsonl, exportAsCsv, getExportStats } from "./trainingExport";
import { runHealthChecks } from "./healthScheduler";
import { startHealthScheduler, stopHealthScheduler, isSchedulerRunning } from "./healthScheduler";
import type { Provider } from "../drizzle/schema";

// ─── New Strategic Modules ─────────────────────────────────────────
import { extractSignals, getSignalStats } from "./signalEngine";
import { runHaluGuard, getHaluGuardStats } from "./haluGuard";
import { createSession, listSessions, callTool, registerServer, listServers, getGatewayStats } from "./mcpGateway";
import { processNewRequest, getRelevantContext, getThreadStats, listThreads, getDigestHistory, findRelevantThread } from "./memoryEngine";
import { runPipeline, getPipelineJob, listPipelineJobs, cancelPipeline, getPipelineStats } from "./fineTuningPipeline";
import { classifyQuery, listAdapters, getAdapterStats, initializeAdapters, updateAdapterStatus, hotSwapAdapter } from "./modularLora";
import { telemetry } from "./telemetry";
import {
  startAutopilot, stopAutopilot, isAutopilotRunning, updateConfig as updateResourceConfig,
  getConfig as getResourceConfig, getLatestAnalysis, getAnalysisHistory,
  getLatestMetrics, getMetricsHistory, getOptimizationHistory, getResourceStats,
  triggerAnalysis, collectAllMetrics,
} from "./resourceIntelligence";
import {
  optimizeRequest, recordOptimizationOutcome, getOptimizerStats,
  getOptimizerConfig, updateOptimizerConfig, clearCache, getCacheEntries,
  compressPrompt, cacheLookup, cacheStore,
} from "./queryOptimizer";
import {
  startDiscovery, stopDiscovery, isDiscoveryRunning, updateDiscoveryConfig,
  getDiscoveryConfig, runDiscoveryCycle, listDiscoveredProviders,
  getDiscoveredProvider, getDiscoveryHistory, getDiscoveryStats,
  manualApprove, manualReject,
} from "./providerDiscovery";
import {
  startDistributor, stopDistributor, isDistributorRunning, updateDistributorConfig,
  getDistributorConfig, distributeRequest, recordDistributionOutcome,
  getProviderLoads, getProviderWeights, getRebalanceHistory,
  getDistributionHistory, getDistributorStats, predictiveScale,
  updateProviderLoad, recordRequestStart, recordRequestEnd,
} from "./loadDistributor";
import {
  startBus, stopBus, isBusRunning, updateBusConfig, getBusConfig,
  getBusChannels, getBusChannel, getBusSubscriptions,
  getBusDeadLetters, retryDeadLetter, getBusStats, flushBus, drainBus,
} from "./eventBus";
import {
  orchestrate, getActiveOrchestrations, getOrchestrationHistory,
  getRegisteredProviders as getOrchProviders, getOrchestratorStats,
  getOrchestratorConfig, updateOrchestratorConfig,
  registerProvider as orchRegisterProvider, initProviderAdapters,
} from "./multiChannelOrchestrator";
import { FallbackRulesEngine } from "./fallbackRules";
import { EmbeddedModelManager, SmartInternalAI } from "./embeddedModel";
import {
  StreamingManager, createStreamingManager,
} from "./streamingManager";
import {
  BudgetManager, createBudgetManager,
} from "./budgetManager";
import {
  RetryEngine, createRetryEngine,
} from "./retryEngine";
import { GraphQLManager, createGraphQLManager } from "./graphql";
import { TenantManager, createTenantManager } from "./tenantManager";
import { PluginMarketplace, createPluginMarketplace } from "./pluginMarketplace";
import { PredictiveAnalytics, createPredictiveAnalytics } from "./predictiveAnalytics";
import { WebSocketDashboard, createWebSocketDashboard } from "./websocketDashboard";
import { MessageBroker, createMessageBroker } from "./messageBroker";

// ─── v4.0: New Intelligence Modules ─────────────────────────────
import {
  runParallelInference, getParallelRuns, getParallelRun, getParallelStats,
} from "./parallelInference";
import {
  runAnalysisCycle, getRoutingRecommendation, recordFeedback,
  startSelfLearning, stopSelfLearning, isSelfLearningRunning,
  getSelfLearningConfig, updateSelfLearningConfig,
  getPatterns, getPattern, getLearningLog, getSelfLearningStats,
} from "./selfLearningEngine";
import {
  indexRequest, searchIndex, findCachedResponse,
  searchKnowledge, createKnowledgeEntry, updateKnowledgeEntry, deleteKnowledgeEntry,
  getIndexConfig, updateIndexConfig, getIndexStats,
  getIndexEntries, getKnowledgeEntries, getKnowledgeEntry,
} from "./requestIndexer";
import {
  checkRateLimit as checkGatewayRateLimit, createRule, updateRule, deleteRule,
  listRules, getRule, getRateLimitStats, clearBuckets,
} from "./rateLimiter";
import {
  getOrCreateContext, updateContext, compareWithContext, getEnhancedPrompt,
  listSessions as listContextSessions, getSession as getContextSession,
  deleteSession as deleteContextSession, clearAllSessions, getContextStats,
} from "./contextSummarizer";
import {
  runDiagnostics, startDiagnostics, stopDiagnostics, isDiagnosticsRunning,
  getDiagnosticsConfig, updateDiagnosticsConfig,
  getActiveIncidents, resolveIncident, getDiagnosticsStats,
} from "./incidentDiagnostics";

// ─── Initialize Fallback & Embedded Model ─────────────────────────
const fallbackEngine = new FallbackRulesEngine();
const embeddedModel = new EmbeddedModelManager();
const smartAI = new SmartInternalAI(embeddedModel, fallbackEngine);

// ─── Initialize v2.4 Modules ─────────────────────────────────────
const streamingManager = createStreamingManager();
const budgetManager = createBudgetManager();
const retryEngine = createRetryEngine();

// ─── Initialize v3.0 Modules ─────────────────────────────────────
const graphqlManager = createGraphQLManager();
const tenantManager = createTenantManager();
const pluginMarketplace = createPluginMarketplace();
const predictiveAnalytics = createPredictiveAnalytics();
const wsDashboard = createWebSocketDashboard();
const messageBroker = createMessageBroker();

const providerTypeEnum = z.enum([
  "openai", "anthropic", "google", "mistral", "groq",
  "ollama", "lmstudio", "vllm", "textgen", "openrouter",
  "openai_compatible", "custom"
]);

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  // ─── Providers ───────────────────────────────────────────────────
  providers: router({
    list: protectedProcedure.query(async () => {
      const all = await listProviders();
      return all.map(p => ({ ...p, apiKey: p.apiKey ? "••••••" + p.apiKey.slice(-4) : null }));
    }),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
      const p = await getProvider(input.id);
      if (!p) return null;
      return { ...p, apiKey: p.apiKey ? "••••••" + p.apiKey.slice(-4) : null };
    }),
    create: protectedProcedure.input(z.object({
      name: z.string().min(1).max(128),
      type: providerTypeEnum,
      connectionMode: z.enum(["local", "remote"]).optional(),
      apiKey: z.string().optional(),
      baseUrl: z.string().optional(),
      model: z.string().min(1).max(128),
      maxRetries: z.number().min(0).max(10).optional(),
      timeoutMs: z.number().min(1000).max(120000).optional(),
      priority: z.number().min(1).max(10).optional(),
      rateLimit: z.number().min(0).optional(),
      costPerInputToken: z.number().min(0).optional(),
      costPerOutputToken: z.number().min(0).optional(),
      groupId: z.number().optional(),
      config: z.record(z.string(), z.unknown()).optional(),
    })).mutation(async ({ input, ctx }) => {
      return createProvider({ ...input, createdBy: ctx.user.id } as any);
    }),
    update: protectedProcedure.input(z.object({
      id: z.number(),
      name: z.string().min(1).max(128).optional(),
      type: providerTypeEnum.optional(),
      connectionMode: z.enum(["local", "remote"]).optional(),
      apiKey: z.string().optional(),
      baseUrl: z.string().optional(),
      model: z.string().min(1).max(128).optional(),
      status: z.enum(["active", "inactive", "error", "discovering"]).optional(),
      maxRetries: z.number().min(0).max(10).optional(),
      timeoutMs: z.number().min(1000).max(120000).optional(),
      priority: z.number().min(1).max(10).optional(),
      rateLimit: z.number().min(0).optional(),
      costPerInputToken: z.number().min(0).optional(),
      costPerOutputToken: z.number().min(0).optional(),
      groupId: z.number().nullable().optional(),
      config: z.record(z.string(), z.unknown()).optional(),
    })).mutation(async ({ input }) => {
      const { id, ...data } = input;
      if ((data as any).apiKey?.startsWith("••••••")) delete (data as any).apiKey;
      await updateProvider(id, data as any);
      return { success: true };
    }),
    remove: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      await deleteProvider(input.id);
      return { success: true };
    }),
    test: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      const provider = await getProvider(input.id);
      if (!provider) return { success: false, error: "Provider not found", latencyMs: 0 };
      return testProviderConnection(provider);
    }),
    discoverModels: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      const provider = await getProvider(input.id);
      if (!provider) return { models: [], error: "Provider not found" };
      const models = await discoverModels(provider);
      // Cache discovered models
      if (models.length > 0) {
        await updateProvider(input.id, { availableModels: models as any });
      }
      return { models };
    }),
    templates: publicProcedure.query(() => PROVIDER_TEMPLATES),
  }),

  // ─── Provider Groups ──────────────────────────────────────────────
  providerGroups: router({
    list: protectedProcedure.query(async () => listProviderGroups()),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => getProviderGroup(input.id)),
    create: protectedProcedure.input(z.object({
      name: z.string().min(1).max(128),
      description: z.string().optional(),
      strategy: z.enum(["round_robin", "priority", "random", "least_loaded"]).optional(),
    })).mutation(async ({ input }) => createProviderGroup(input as any)),
    update: protectedProcedure.input(z.object({
      id: z.number(),
      name: z.string().min(1).max(128).optional(),
      description: z.string().optional(),
      strategy: z.enum(["round_robin", "priority", "random", "least_loaded"]).optional(),
      isActive: z.boolean().optional(),
    })).mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateProviderGroup(id, data as any);
      return { success: true };
    }),
    remove: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      await deleteProviderGroup(input.id);
      return { success: true };
    }),
  }),

  // ─── Chat / Route Request ─────────────────────────────────────────
  chat: router({
    send: protectedProcedure.input(z.object({
      prompt: z.string().min(1).max(10000),
      systemPrompt: z.string().optional(),
      mode: z.enum(["single", "parallel", "agent"]).default("single"),
      providerId: z.number().optional(),
      providerIds: z.array(z.number()).optional(),
      agentId: z.number().optional(),
      minScore: z.number().min(0).max(9).optional(),
      maxRetries: z.number().min(0).max(10).optional(),
    })).mutation(async ({ input, ctx }) => {
      return routeRequest({ ...input, userId: ctx.user.id });
    }),
  }),

  // ─── Requests History ──────────────────────────────────────────────
  requests: router({
    list: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(100).optional(),
      offset: z.number().min(0).optional(),
    }).optional()).query(async ({ input }) => {
      return listRequests(input?.limit ?? 50, input?.offset ?? 0);
    }),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
      const request = await getRequest(input.id);
      if (!request) return null;
      const resps = await getResponsesByRequest(input.id);
      return { ...request, responses: resps };
    }),
  }),

  // ─── Agents ────────────────────────────────────────────────────────
  agents: router({
    list: protectedProcedure.query(async () => listAgents()),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => getAgent(input.id)),
    create: protectedProcedure.input(z.object({
      name: z.string().min(1).max(128),
      description: z.string().optional(),
      systemPrompt: z.string().min(1),
      providerIds: z.array(z.number()).optional(),
      mode: z.enum(["single", "parallel", "chain"]).default("single"),
      minScore: z.number().min(0).max(9).optional(),
      maxRetries: z.number().min(0).max(10).optional(),
    })).mutation(async ({ input, ctx }) => createAgent({ ...input, createdBy: ctx.user.id })),
    update: protectedProcedure.input(z.object({
      id: z.number(),
      name: z.string().min(1).max(128).optional(),
      description: z.string().optional(),
      systemPrompt: z.string().min(1).optional(),
      providerIds: z.array(z.number()).optional(),
      mode: z.enum(["single", "parallel", "chain"]).optional(),
      minScore: z.number().min(0).max(9).optional(),
      maxRetries: z.number().min(0).max(10).optional(),
      isActive: z.boolean().optional(),
    })).mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateAgent(id, data);
      return { success: true };
    }),
    remove: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      await deleteAgent(input.id);
      return { success: true };
    }),
  }),

  // ─── Routing Rules ────────────────────────────────────────────────
  routing: router({
    list: protectedProcedure.query(async () => listRoutingRules()),
    create: protectedProcedure.input(z.object({
      name: z.string().min(1).max(128),
      pattern: z.string().optional(),
      category: z.string().optional(),
      preferredProviderId: z.number().optional(),
      fallbackProviderId: z.number().optional(),
      minScore: z.number().min(0).max(9).optional(),
      priority: z.number().min(1).max(10).optional(),
    })).mutation(async ({ input }) => createRoutingRule(input)),
    update: protectedProcedure.input(z.object({
      id: z.number(),
      name: z.string().min(1).max(128).optional(),
      pattern: z.string().optional(),
      category: z.string().optional(),
      preferredProviderId: z.number().optional(),
      fallbackProviderId: z.number().optional(),
      minScore: z.number().min(0).max(9).optional(),
      priority: z.number().min(1).max(10).optional(),
      isActive: z.boolean().optional(),
    })).mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateRoutingRule(id, data);
      return { success: true };
    }),
    remove: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      await deleteRoutingRule(input.id);
      return { success: true };
    }),
  }),

  // ─── Training Box ─────────────────────────────────────────────────
  trainingBox: router({
    entries: protectedProcedure.input(z.object({
      providerId: z.number(),
      limit: z.number().min(1).max(200).optional(),
      offset: z.number().min(0).optional(),
    })).query(async ({ input }) => getTrainingEntriesByProvider(input.providerId, input.limit ?? 100, input.offset ?? 0)),
    stats: protectedProcedure.input(z.object({
      providerId: z.number(),
    })).query(async ({ input }) => getTrainingStats(input.providerId)),
    exportJsonl: protectedProcedure.input(z.object({
      providerId: z.number().optional(),
      minScore: z.number().min(0).max(9).optional(),
      onlyUseful: z.boolean().optional(),
      limit: z.number().min(1).max(50000).optional(),
    })).mutation(async ({ input }) => {
      const data = await exportAsJsonl({ ...input, format: "jsonl" });
      return { data, format: "jsonl", filename: `training_${input.providerId || "all"}_${Date.now()}.jsonl` };
    }),
    exportCsv: protectedProcedure.input(z.object({
      providerId: z.number().optional(),
      minScore: z.number().min(0).max(9).optional(),
      onlyUseful: z.boolean().optional(),
      limit: z.number().min(1).max(50000).optional(),
    })).mutation(async ({ input }) => {
      const data = await exportAsCsv({ ...input, format: "csv" });
      return { data, format: "csv", filename: `training_${input.providerId || "all"}_${Date.now()}.csv` };
    }),
    exportStats: protectedProcedure.input(z.object({
      providerId: z.number().optional(),
    }).optional()).query(async ({ input }) => getExportStats(input?.providerId)),
  }),

  // ─── Webhooks ─────────────────────────────────────────────────────
  webhookRoutes: router({
    list: protectedProcedure.query(async () => listWebhooks()),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => getWebhook(input.id)),
    create: protectedProcedure.input(z.object({
      name: z.string().min(1).max(128),
      type: z.enum(["telegram", "slack", "discord", "custom"]),
      url: z.string().url(),
      events: z.array(z.string()).optional(),
      headers: z.record(z.string(), z.string()).optional(),
    })).mutation(async ({ input }) => createWebhook(input as any)),
    update: protectedProcedure.input(z.object({
      id: z.number(),
      name: z.string().min(1).max(128).optional(),
      type: z.enum(["telegram", "slack", "discord", "custom"]).optional(),
      url: z.string().url().optional(),
      events: z.array(z.string()).optional(),
      headers: z.record(z.string(), z.string()).optional(),
      isActive: z.boolean().optional(),
    })).mutation(async ({ input }) => {
      const { id, ...data } = input;
      await updateWebhook(id, data as any);
      return { success: true };
    }),
    remove: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      await deleteWebhook(input.id);
      return { success: true };
    }),
    eventTypes: publicProcedure.query(() => [
      { value: "*", label: "All Events" },
      { value: "provider.failed", label: "Provider Failed" },
      { value: "provider.recovered", label: "Provider Recovered" },
      { value: "quality.low", label: "Low Quality Response" },
      { value: "decision.applied", label: "AI Decision Applied" },
      { value: "system.all_providers_failing", label: "All Providers Failing" },
    ]),
  }),

  // ─── A/B Testing ──────────────────────────────────────────────────
  abTests: router({
    list: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(100).optional(),
    }).optional()).query(async ({ input }) => listAbTests(input?.limit ?? 50)),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => getAbTest(input.id)),
    create: protectedProcedure.input(z.object({
      name: z.string().min(1).max(128),
      prompt: z.string().min(1).max(10000),
      systemPrompt: z.string().optional(),
      providerIds: z.array(z.number()).min(2),
    })).mutation(async ({ input, ctx }) => {
      const result = await createAbTest({
        ...input,
        createdBy: ctx.user.id,
        status: "pending",
      } as any);
      if (result) {
        // Start the A/B test asynchronously
        runAbTest(result.id).catch(err => console.error("[A/B Test] Error:", err));
      }
      return result;
    }),
  }),

  // ─── Analytics / Dashboard ─────────────────────────────────────────
  analytics: router({
    dashboard: protectedProcedure.query(async () => getDashboardStats()),
    providerPerformance: protectedProcedure.query(async () => getProviderPerformance()),
    recentRequests: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(100).optional(),
    }).optional()).query(async ({ input }) => getRecentRequests(input?.limit ?? 20)),
    requestsByDay: protectedProcedure.input(z.object({
      days: z.number().min(1).max(90).optional(),
    }).optional()).query(async ({ input }) => getRequestCountByDay(input?.days ?? 7)),
  }),

  // ─── System Logs (Dozzle-style) ───────────────────────────────────
  logs: router({
    list: protectedProcedure.input(z.object({
      level: z.enum(["debug", "info", "warn", "error", "critical"]).optional(),
      source: z.string().optional(),
      providerId: z.number().optional(),
      event: z.string().optional(),
      limit: z.number().min(1).max(500).optional(),
      sinceMinutes: z.number().min(1).max(1440).optional(),
    }).optional()).query(async ({ input }) => {
      const since = input?.sinceMinutes ? new Date(Date.now() - input.sinceMinutes * 60 * 1000) : undefined;
      return getSystemLogs({
        level: input?.level,
        source: input?.source,
        providerId: input?.providerId,
        event: input?.event,
        limit: input?.limit ?? 200,
        since,
      });
    }),
    stats: protectedProcedure.query(async () => getLogStats()),
    recent: protectedProcedure.query(async () => getRecentLogs()),
  }),

  // ─── AI Analyzer ──────────────────────────────────────────────────
  analyzer: router({
    sessions: protectedProcedure.input(z.object({
      scope: z.enum(["branch", "global"]).optional(),
      providerId: z.number().optional(),
      limit: z.number().min(1).max(100).optional(),
    }).optional()).query(async ({ input }) => {
      return getAnalysisSessions({
        scope: input?.scope,
        providerId: input?.providerId,
        limit: input?.limit ?? 50,
      });
    }),
    session: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
      return getAnalysisSession(input.id);
    }),
    analyzeBranch: protectedProcedure.input(z.object({
      providerId: z.number(),
    })).mutation(async ({ input }) => {
      return analyzeBranch(input.providerId);
    }),
    analyzeGlobal: protectedProcedure.mutation(async () => {
      return analyzeGlobal();
    }),
  }),

  // ─── AI Decisions ─────────────────────────────────────────────────
  decisions: router({
    list: protectedProcedure.input(z.object({
      type: z.string().optional(),
      providerId: z.number().optional(),
      outcome: z.string().optional(),
      limit: z.number().min(1).max(200).optional(),
    }).optional()).query(async ({ input }) => {
      return getAiDecisions({
        type: input?.type,
        providerId: input?.providerId,
        outcome: input?.outcome,
        limit: input?.limit ?? 100,
      });
    }),
    stats: protectedProcedure.query(async () => getDecisionStats()),
    applyDecision: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      const success = await applyDecision(input.id);
      return { success };
    }),
    revert: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
      const success = await revertDecision(input.id);
      return { success };
    }),
  }),

  // ─── Health Monitor ───────────────────────────────────────────────
  health: router({
    latest: protectedProcedure.query(async () => getLatestHealthSnapshots()),
    history: protectedProcedure.input(z.object({
      providerId: z.number(),
      hours: z.number().min(1).max(168).optional(),
    })).query(async ({ input }) => getProviderHealthHistory(input.providerId, input.hours ?? 24)),
    snapshots: protectedProcedure.input(z.object({
      providerId: z.number(),
      limit: z.number().min(1).max(100).optional(),
    })).query(async ({ input }) => getHealthSnapshots(input.providerId, input.limit ?? 50)),
    runChecks: protectedProcedure.mutation(async () => {
      const result = await runHealthChecks();
      return result;
    }),
    attemptRecovery: protectedProcedure.mutation(async () => {
      return attemptRecovery();
    }),
    resetRecovery: protectedProcedure.input(z.object({
      providerId: z.number(),
    })).mutation(async ({ input }) => {
      resetRecoveryAttempts(input.providerId);
      return { success: true };
    }),
    scheduler: router({
      status: protectedProcedure.query(() => ({ running: isSchedulerRunning() })),
      start: protectedProcedure.input(z.object({
        intervalMinutes: z.number().min(1).max(60).optional(),
      }).optional()).mutation(async ({ input }) => {
        startHealthScheduler(input?.intervalMinutes ?? 5);
        return { success: true };
      }),
      stop: protectedProcedure.mutation(async () => {
        stopHealthScheduler();
        return { success: true };
      }),
    }),
  }),

  // ─── System Settings ──────────────────────────────────────────────
  settings: router({
    list: protectedProcedure.query(async () => getSettings()),
    get: protectedProcedure.input(z.object({ key: z.string() })).query(async ({ input }) => getSetting(input.key)),
    upsert: protectedProcedure.input(z.object({
      key: z.string().min(1).max(128),
      value: z.string(),
      description: z.string().optional(),
    })).mutation(async ({ input }) => {
      await upsertSetting(input.key, input.value, input.description);
      return { success: true };
    }),
  }),

  // ─── Signal Engine ─────────────────────────────────────────────────
  signals: router({
    extract: protectedProcedure.input(z.object({
      prompt: z.string(),
      providerId: z.number().optional(),
      threadId: z.number().optional(),
    })).mutation(async ({ input }) => {
      return await extractSignals(input.prompt, input.providerId, input.threadId);
    }),
    stats: protectedProcedure.query(async () => getSignalStats()),
  }),

  // ─── HaluGuard ───────────────────────────────────────────────────
  haluGuard: router({
    check: protectedProcedure.input(z.object({
      prompt: z.string(),
      response: z.string(),
      context: z.string().optional(),
    })).mutation(async ({ input }) => {
      return await runHaluGuard(input.prompt, input.response, input.context);
    }),
    stats: protectedProcedure.query(async () => getHaluGuardStats()),
  }),

  // ─── MCP Gateway ─────────────────────────────────────────────────
  mcp: router({
    servers: router({
      list: protectedProcedure.query(async () => listServers()),
      register: protectedProcedure.input(z.object({
        name: z.string(),
        endpoint: z.string(),
        transport: z.enum(["stdio", "sse", "websocket"]).optional(),
        description: z.string().optional(),
      })).mutation(async ({ input }) => {
        return await registerServer(input);
      }),
    }),
    sessions: router({
      list: protectedProcedure.query(async () => listSessions()),
      create: protectedProcedure.input(z.object({
        serverIds: z.array(z.string()).optional(),
      })).mutation(async ({ input }) => {
        return await createSession(input.serverIds);
      }),
    }),
    callTool: protectedProcedure.input(z.object({
      sessionId: z.string(),
      toolName: z.string(),
      args: z.record(z.any()).optional(),
    })).mutation(async ({ input }) => {
      return await callTool(input.sessionId, input.toolName, input.args);
    }),
    stats: protectedProcedure.query(async () => getGatewayStats()),
  }),

  // ─── Memory Engine ───────────────────────────────────────────────
  memory: router({
    process: protectedProcedure.input(z.object({
      threadId: z.number().nullable(),
      requestId: z.number(),
      prompt: z.string(),
      response: z.string(),
      providerId: z.number().optional(),
    })).mutation(async ({ input }) => {
      return await processNewRequest(input.threadId, input.requestId, input.prompt, input.response, input.providerId);
    }),
    getContext: protectedProcedure.input(z.object({
      threadId: z.number(),
      prompt: z.string(),
      maxTokens: z.number().optional(),
    })).query(async ({ input }) => {
      return await getRelevantContext(input.threadId, input.prompt, input.maxTokens);
    }),
    threads: router({
      list: protectedProcedure.query(async () => listThreads()),
      stats: protectedProcedure.input(z.object({ threadId: z.number() })).query(async ({ input }) => {
        return getThreadStats(input.threadId);
      }),
      digests: protectedProcedure.input(z.object({ threadId: z.number() })).query(async ({ input }) => {
        return getDigestHistory(input.threadId);
      }),
    }),
    findThread: protectedProcedure.input(z.object({
      prompt: z.string(),
    })).query(async ({ input }) => {
      return await findRelevantThread(input.prompt);
    }),
  }),

  // ─── Fine-Tuning Pipeline ────────────────────────────────────────
  fineTuning: router({
    run: adminProcedure.input(z.object({
      name: z.string(),
      baseModel: z.string(),
      targetProvider: z.enum(["openai", "anthropic", "custom"]),
      minScore: z.number().min(0).max(9).default(7),
      maxEntries: z.number().default(1000),
      epochs: z.number().min(1).max(10).default(3),
      autoDeployOnSuccess: z.boolean().default(false),
      benchmarkPrompts: z.array(z.string()).optional(),
    })).mutation(async ({ input }) => {
      return await runPipeline({
        name: input.name,
        baseModel: input.baseModel,
        targetProvider: input.targetProvider,
        dataFilters: {
          minScore: input.minScore,
          maxEntries: input.maxEntries,
          onlyUseful: true,
          deduplicationThreshold: 0.9,
        },
        trainingConfig: {
          epochs: input.epochs,
          suffix: input.name.toLowerCase().replace(/\s+/g, "-"),
        },
        evaluationConfig: {
          benchmarkPrompts: input.benchmarkPrompts || [],
          minAcceptableScore: 6,
          compareWithBase: true,
        },
        autoDeployOnSuccess: input.autoDeployOnSuccess,
      });
    }),
    jobs: router({
      list: protectedProcedure.query(async () => listPipelineJobs()),
      get: protectedProcedure.input(z.object({ jobId: z.string() })).query(async ({ input }) => {
        return getPipelineJob(input.jobId);
      }),
      cancel: adminProcedure.input(z.object({ jobId: z.string() })).mutation(async ({ input }) => {
        return { success: cancelPipeline(input.jobId) };
      }),
    }),
    stats: protectedProcedure.query(async () => getPipelineStats()),
  }),

  // ─── Modular LoRA ────────────────────────────────────────────────
  lora: router({
    classify: protectedProcedure.input(z.object({
      prompt: z.string(),
    })).mutation(async ({ input }) => {
      return await classifyQuery(input.prompt);
    }),
    adapters: router({
      list: protectedProcedure.query(async () => listAdapters()),
      updateStatus: adminProcedure.input(z.object({
        id: z.string(),
        status: z.enum(["active", "inactive", "training", "evaluating"]),
      })).mutation(async ({ input }) => {
        return { success: updateAdapterStatus(input.id, input.status) };
      }),
    }),
    stats: protectedProcedure.query(async () => getAdapterStats()),
  }),

  // ─── Telemetry ───────────────────────────────────────────────────
  telemetry: router({
    metrics: protectedProcedure.query(async () => telemetry.getMetricsSnapshot()),
    prometheus: protectedProcedure.query(async () => telemetry.exportPrometheus()),
    trace: protectedProcedure.input(z.object({ traceId: z.string() })).query(async ({ input }) => {
      return telemetry.getTrace(input.traceId);
    }),
  }),

  // ─── Resource Intelligence (AI Autopilot) ───────────────────────
  resources: router({
    autopilot: router({
      start: adminProcedure.input(z.object({
        analysisIntervalSec: z.number().min(10).max(300).optional(),
        autoExecuteOptimizations: z.boolean().optional(),
        optimizationAggressiveness: z.enum(["conservative", "balanced", "aggressive"]).optional(),
        maxAutoActionsPerCycle: z.number().min(1).max(20).optional(),
      }).optional()).mutation(async ({ input }) => {
        startAutopilot(input || {});
        return { success: true, message: "Resource Intelligence Autopilot started" };
      }),
      stop: adminProcedure.mutation(async () => {
        stopAutopilot();
        return { success: true, message: "Autopilot stopped" };
      }),
      status: protectedProcedure.query(async () => ({
        running: isAutopilotRunning(),
        config: getResourceConfig(),
      })),
      config: adminProcedure.input(z.object({
        analysisIntervalSec: z.number().min(10).max(300).optional(),
        autoExecuteOptimizations: z.boolean().optional(),
        optimizationAggressiveness: z.enum(["conservative", "balanced", "aggressive"]).optional(),
        maxAutoActionsPerCycle: z.number().min(1).max(20).optional(),
        learningEnabled: z.boolean().optional(),
      })).mutation(async ({ input }) => {
        return updateResourceConfig(input);
      }),
    }),
    analyze: adminProcedure.mutation(async () => {
      return await triggerAnalysis();
    }),
    metrics: router({
      current: protectedProcedure.query(async () => {
        const latest = getLatestMetrics();
        if (!latest) {
          return await collectAllMetrics();
        }
        return latest;
      }),
      history: protectedProcedure.input(z.object({
        limit: z.number().min(1).max(120).optional(),
      }).optional()).query(async ({ input }) => {
        return getMetricsHistory(input?.limit || 60);
      }),
    }),
    analysis: router({
      latest: protectedProcedure.query(async () => getLatestAnalysis()),
      history: protectedProcedure.input(z.object({
        limit: z.number().min(1).max(100).optional(),
      }).optional()).query(async ({ input }) => {
        return getAnalysisHistory(input?.limit || 20);
      }),
    }),
    optimizations: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(100).optional(),
    }).optional()).query(async ({ input }) => {
      return getOptimizationHistory(input?.limit || 50);
    }),
    stats: protectedProcedure.query(async () => getResourceStats()),
  }),

  // ─── Query Optimizer ────────────────────────────────────────────
  queryOptimizer: router({
    optimize: protectedProcedure.input(z.object({
      prompt: z.string(),
      providerId: z.number().optional(),
      resourcePressure: z.number().min(0).max(1).optional(),
      skipCache: z.boolean().optional(),
      skipCompression: z.boolean().optional(),
    })).mutation(async ({ input }) => {
      return await optimizeRequest(input.prompt, {
        providerId: input.providerId,
        resourcePressure: input.resourcePressure,
        skipCache: input.skipCache,
        skipCompression: input.skipCompression,
      });
    }),
    compress: protectedProcedure.input(z.object({
      prompt: z.string(),
      aggressiveness: z.enum(["light", "moderate", "aggressive"]).optional(),
    })).mutation(async ({ input }) => {
      return await compressPrompt(input.prompt, input.aggressiveness);
    }),
    recordOutcome: protectedProcedure.input(z.object({
      originalPrompt: z.string(),
      optimizedPrompt: z.string(),
      compressionRatio: z.number(),
      qualityScore: z.number(),
      providerId: z.number(),
      response: z.string(),
    })).mutation(async ({ input }) => {
      recordOptimizationOutcome(
        input.originalPrompt, input.optimizedPrompt,
        input.compressionRatio, input.qualityScore,
        input.providerId, input.response
      );
      return { success: true };
    }),
    cache: router({
      entries: protectedProcedure.input(z.object({
        limit: z.number().min(1).max(200).optional(),
      }).optional()).query(async ({ input }) => {
        return getCacheEntries(input?.limit || 50);
      }),
      clear: adminProcedure.mutation(async () => {
        return clearCache();
      }),
    }),
    config: router({
      get: protectedProcedure.query(async () => getOptimizerConfig()),
      update: adminProcedure.input(z.object({
        compressionEnabled: z.boolean().optional(),
        compressionAggressiveness: z.enum(["light", "moderate", "aggressive"]).optional(),
        cacheEnabled: z.boolean().optional(),
        cacheSimilarityThreshold: z.number().min(0.5).max(1.0).optional(),
        cacheMaxEntries: z.number().min(100).max(100000).optional(),
        cacheTtlMs: z.number().min(60000).optional(),
        batchingEnabled: z.boolean().optional(),
        adaptiveContextEnabled: z.boolean().optional(),
        tokenBudgetEnabled: z.boolean().optional(),
        maxTokenBudgetPerRequest: z.number().min(256).max(128000).optional(),
      })).mutation(async ({ input }) => {
        return updateOptimizerConfig(input);
      }),
    }),
    stats: protectedProcedure.query(async () => getOptimizerStats()),
  }),

  // ─── Provider Discovery Engine ──────────────────────────────────
  discovery: router({
    start: adminProcedure.input(z.object({
      scanIntervalSec: z.number().min(30).max(3600).optional(),
      autoConnect: z.boolean().optional(),
      benchmarkOnDiscovery: z.boolean().optional(),
      minBenchmarkScore: z.number().min(0).max(100).optional(),
      minQualityScore: z.number().min(0).max(9).optional(),
      scanLocalNetwork: z.boolean().optional(),
      scanSubnets: z.array(z.string()).optional(),
      detectApiKeys: z.boolean().optional(),
      maxProvidersToConnect: z.number().min(1).max(100).optional(),
    }).optional()).mutation(async ({ input }) => {
      startDiscovery(input || {});
      return { success: true, message: "Provider Discovery Engine started" };
    }),
    stop: adminProcedure.mutation(async () => {
      stopDiscovery();
      return { success: true, message: "Discovery stopped" };
    }),
    status: protectedProcedure.query(async () => ({
      running: isDiscoveryRunning(),
      config: getDiscoveryConfig(),
    })),
    config: adminProcedure.input(z.object({
      scanIntervalSec: z.number().min(30).max(3600).optional(),
      autoConnect: z.boolean().optional(),
      autoDisconnectLost: z.boolean().optional(),
      lostThresholdMinutes: z.number().min(1).max(60).optional(),
      benchmarkOnDiscovery: z.boolean().optional(),
      minBenchmarkScore: z.number().min(0).max(100).optional(),
      minQualityScore: z.number().min(0).max(9).optional(),
      scanLocalNetwork: z.boolean().optional(),
      scanSubnets: z.array(z.string()).optional(),
      scanOpenRouter: z.boolean().optional(),
      scanHuggingFace: z.boolean().optional(),
      detectApiKeys: z.boolean().optional(),
      maxProvidersToConnect: z.number().min(1).max(100).optional(),
    })).mutation(async ({ input }) => {
      return updateDiscoveryConfig(input);
    }),
    scan: adminProcedure.mutation(async () => {
      return await runDiscoveryCycle();
    }),
    providers: router({
      list: protectedProcedure.input(z.object({
        status: z.string().optional(),
        type: z.string().optional(),
        source: z.string().optional(),
      }).optional()).query(async ({ input }) => {
        return listDiscoveredProviders(input || {});
      }),
      get: protectedProcedure.input(z.object({ id: z.string() })).query(async ({ input }) => {
        return getDiscoveredProvider(input.id);
      }),
      approve: adminProcedure.input(z.object({ id: z.string() })).mutation(async ({ input }) => {
        return await manualApprove(input.id);
      }),
      reject: adminProcedure.input(z.object({
        id: z.string(),
        reason: z.string(),
      })).mutation(async ({ input }) => {
        return manualReject(input.id, input.reason);
      }),
    }),
    history: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(100).optional(),
    }).optional()).query(async ({ input }) => {
      return getDiscoveryHistory(input?.limit || 20);
    }),
    stats: protectedProcedure.query(async () => getDiscoveryStats()),
  }),

  // ─── AI Load Distributor ────────────────────────────────────────
  loadDistributor: router({
    start: adminProcedure.input(z.object({
      defaultStrategy: z.enum(["best_match", "fastest", "cheapest", "highest_quality", "local_first", "cloud_first", "load_balance", "overflow", "predictive"]).optional(),
      rebalanceIntervalSec: z.number().min(10).max(600).optional(),
      preferLocal: z.boolean().optional(),
      maxLocalGpuUtilization: z.number().min(0.1).max(1.0).optional(),
      maxLocalRamUtilization: z.number().min(0.1).max(1.0).optional(),
      maxQueueDepthBeforeOverflow: z.number().min(1).max(100).optional(),
      costBudgetPerHour: z.number().min(0).optional().nullable(),
      learningEnabled: z.boolean().optional(),
    }).optional()).mutation(async ({ input }) => {
      startDistributor(input || {});
      return { success: true, message: "AI Load Distributor started" };
    }),
    stop: adminProcedure.mutation(async () => {
      stopDistributor();
      return { success: true, message: "Load Distributor stopped" };
    }),
    status: protectedProcedure.query(async () => ({
      running: isDistributorRunning(),
      config: getDistributorConfig(),
    })),
    config: adminProcedure.input(z.object({
      defaultStrategy: z.enum(["best_match", "fastest", "cheapest", "highest_quality", "local_first", "cloud_first", "load_balance", "overflow", "predictive"]).optional(),
      rebalanceIntervalSec: z.number().min(10).max(600).optional(),
      preferLocal: z.boolean().optional(),
      costBudgetPerHour: z.number().min(0).optional().nullable(),
      learningEnabled: z.boolean().optional(),
    })).mutation(async ({ input }) => {
      return updateDistributorConfig(input);
    }),
    distribute: protectedProcedure.input(z.object({
      prompt: z.string(),
      strategy: z.enum(["best_match", "fastest", "cheapest", "highest_quality", "local_first", "cloud_first", "load_balance", "overflow", "predictive"]).optional(),
      preferredProviderId: z.number().optional(),
      excludeProviderIds: z.array(z.number()).optional(),
      maxCostPerRequest: z.number().optional(),
      maxLatencyMs: z.number().optional(),
    })).mutation(async ({ input }) => {
      return await distributeRequest(input.prompt, {
        strategy: input.strategy,
        preferredProviderId: input.preferredProviderId,
        excludeProviderIds: input.excludeProviderIds,
        maxCostPerRequest: input.maxCostPerRequest,
        maxLatencyMs: input.maxLatencyMs,
      });
    }),
    recordOutcome: protectedProcedure.input(z.object({
      requestId: z.string(),
      actualLatencyMs: z.number(),
      actualQuality: z.number(),
      actualCost: z.number(),
      wasSuccessful: z.boolean(),
    })).mutation(async ({ input }) => {
      recordDistributionOutcome(input.requestId, {
        actualLatencyMs: input.actualLatencyMs,
        actualQuality: input.actualQuality,
        actualCost: input.actualCost,
        wasSuccessful: input.wasSuccessful,
      });
      return { success: true };
    }),
    predict: protectedProcedure.query(async () => {
      return await predictiveScale();
    }),
    loads: protectedProcedure.query(async () => getProviderLoads()),
    weights: protectedProcedure.query(async () => getProviderWeights()),
    rebalanceHistory: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(100).optional(),
    }).optional()).query(async ({ input }) => {
      return getRebalanceHistory(input?.limit || 20);
    }),
    distributionHistory: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(200).optional(),
    }).optional()).query(async ({ input }) => {
      return getDistributionHistory(input?.limit || 50);
    }),
    stats: protectedProcedure.query(async () => getDistributorStats()),
  }),

  // ─── Event Bus ────────────────────────────────────────────────────
  bus: router({
    start: adminProcedure.input(z.object({
      maxQueueSize: z.number().min(100).max(100000).optional(),
      defaultTtlMs: z.number().min(1000).max(600000).optional(),
      backpressureThreshold: z.number().min(0.5).max(0.99).optional(),
      maxRetries: z.number().min(0).max(10).optional(),
      enableLogging: z.boolean().optional(),
    }).optional()).mutation(async ({ input }) => {
      startBus(input || {});
      return { success: true, message: "Event Bus started" };
    }),
    stop: adminProcedure.mutation(async () => {
      stopBus();
      return { success: true, message: "Event Bus stopped" };
    }),
    status: protectedProcedure.query(async () => ({
      running: isBusRunning(),
      config: getBusConfig(),
      stats: getBusStats(),
    })),
    config: adminProcedure.input(z.object({
      maxQueueSize: z.number().min(100).max(100000).optional(),
      defaultTtlMs: z.number().min(1000).max(600000).optional(),
      backpressureThreshold: z.number().min(0.5).max(0.99).optional(),
      maxRetries: z.number().min(0).max(10).optional(),
      enableLogging: z.boolean().optional(),
    })).mutation(async ({ input }) => {
      return updateBusConfig(input);
    }),
    channels: protectedProcedure.query(async () => getBusChannels()),
    channel: protectedProcedure.input(z.object({
      name: z.string(),
    })).query(async ({ input }) => getBusChannel(input.name)),
    subscriptions: protectedProcedure.query(async () => getBusSubscriptions()),
    deadLetters: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(200).optional(),
    }).optional()).query(async ({ input }) => getBusDeadLetters(input?.limit || 50)),
    retryDeadLetter: adminProcedure.input(z.object({
      messageId: z.string(),
    })).mutation(async ({ input }) => {
      const success = retryDeadLetter(input.messageId);
      return { success, message: success ? "Message requeued" : "Message not found" };
    }),
    flush: adminProcedure.mutation(async () => {
      flushBus();
      return { success: true, message: "All queues flushed" };
    }),
    drain: adminProcedure.input(z.object({
      timeoutMs: z.number().min(1000).max(60000).optional(),
    }).optional()).mutation(async ({ input }) => {
      return await drainBus(input?.timeoutMs || 10000);
    }),
    stats: protectedProcedure.query(async () => getBusStats()),
  }),

  // ─── Multi-Channel Orchestrator ──────────────────────────────────
  orchestrator: router({
    orchestrate: protectedProcedure.input(z.object({
      prompt: z.string(),
      mode: z.enum(["race", "consensus", "merge", "specialist", "validation", "pipeline"]),
      providerIds: z.array(z.number()).optional(),
      minResponses: z.number().min(1).max(50).optional(),
      timeoutMs: z.number().min(1000).max(120000).optional(),
      minQuality: z.number().min(0).max(9).optional(),
      maxCost: z.number().min(0).optional(),
      context: z.string().optional(),
      pipelineStages: z.array(z.object({
        providerId: z.number(),
        instruction: z.string(),
        maxTokens: z.number().optional(),
      })).optional(),
    })).mutation(async ({ input }) => {
      return await orchestrate(input);
    }),
    active: protectedProcedure.query(async () => getActiveOrchestrations()),
    history: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(200).optional(),
    }).optional()).query(async ({ input }) => {
      return getOrchestrationHistory(input?.limit || 50);
    }),
    providers: protectedProcedure.query(async () => getOrchProviders()),
    registerProvider: adminProcedure.input(z.object({
      id: z.number(),
      name: z.string(),
      type: z.string(),
      endpoint: z.string(),
    })).mutation(async ({ input }) => {
      orchRegisterProvider(input.id, input.name, input.type, input.endpoint);
      return { success: true, message: `Provider ${input.name} registered for orchestration` };
    }),
    initAdapters: adminProcedure.mutation(async () => {
      initProviderAdapters();
      return { success: true, message: "Provider adapters initialized on Event Bus" };
    }),
    config: adminProcedure.input(z.object({
      enabled: z.boolean().optional(),
      defaultMode: z.enum(["race", "consensus", "merge", "specialist", "validation", "pipeline"]).optional(),
      defaultTimeoutMs: z.number().min(1000).max(120000).optional(),
      defaultMinQuality: z.number().min(0).max(9).optional(),
      maxParallelProviders: z.number().min(1).max(50).optional(),
      enableAiMerging: z.boolean().optional(),
      enableAiSelection: z.boolean().optional(),
      enableQualityEval: z.boolean().optional(),
      maxTotalCostPerRequest: z.number().min(0).optional(),
    })).mutation(async ({ input }) => {
      return updateOrchestratorConfig(input);
    }),
    getConfig: protectedProcedure.query(async () => getOrchestratorConfig()),
    stats: protectedProcedure.query(async () => getOrchestratorStats()),
  }),

  // ─── Fallback Rules Engine ─────────────────────────────────────────
  fallback: router({
    start: adminProcedure.input(z.object({
      autoDetect: z.boolean().optional(),
      logFallbackUsage: z.boolean().optional(),
    }).optional()).mutation(async ({ input }) => {
      if (input?.autoDetect !== undefined) fallbackEngine.updateConfig({ autoDetect: input.autoDetect });
      if (input?.logFallbackUsage !== undefined) fallbackEngine.updateConfig({ logFallbackUsage: input.logFallbackUsage });
      await fallbackEngine.start();
      return { success: true, message: "Fallback Rules Engine started" };
    }),
    stop: adminProcedure.mutation(async () => {
      fallbackEngine.stop();
      return { success: true, message: "Fallback Rules Engine stopped" };
    }),
    activate: adminProcedure.input(z.object({
      reason: z.enum(["no_llm_configured", "llm_unavailable", "manual", "cost_limit"]),
    })).mutation(async ({ input }) => {
      fallbackEngine.activate(input.reason);
      return { success: true, message: `Fallback activated: ${input.reason}` };
    }),
    deactivate: adminProcedure.mutation(async () => {
      fallbackEngine.deactivate();
      return { success: true, message: "Fallback deactivated" };
    }),
    status: protectedProcedure.query(async () => fallbackEngine.getStatus()),
    config: protectedProcedure.query(async () => fallbackEngine.getConfig()),
    updateConfig: adminProcedure.input(z.object({
      enabled: z.boolean().optional(),
      autoDetect: z.boolean().optional(),
      logFallbackUsage: z.boolean().optional(),
    })).mutation(async ({ input }) => {
      fallbackEngine.updateConfig(input);
      return { success: true, message: "Fallback config updated" };
    }),
    log: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(500).optional(),
    }).optional()).query(async ({ input }) => fallbackEngine.getLog(input?.limit)),
    stats: protectedProcedure.query(async () => fallbackEngine.getStats()),
    testRouting: protectedProcedure.input(z.object({
      prompt: z.string().min(1),
      category: z.string().optional(),
    })).mutation(async ({ input }) => {
      const signals = fallbackEngine.extractSignals(input.prompt);
      return { signals, method: "rule-based" };
    }),
    testQuality: protectedProcedure.input(z.object({
      prompt: z.string().min(1),
      response: z.string().min(1),
    })).mutation(async ({ input }) => {
      return fallbackEngine.evaluateQuality(input.response, input.prompt);
    }),
    testHallucination: protectedProcedure.input(z.object({
      prompt: z.string().min(1),
      response: z.string().min(1),
    })).mutation(async ({ input }) => {
      return fallbackEngine.detectHallucinations(input.response, input.prompt);
    }),
  }),

  // ─── Embedded Model Manager ─────────────────────────────────────────
  embedded: router({
    start: adminProcedure.input(z.object({
      preferredModel: z.string().optional(),
      preferredRuntime: z.enum(["ollama", "llamacpp", "onnx", "transformers", "auto"]).optional(),
      maxMemoryMb: z.number().min(100).max(32768).optional(),
      gpuLayers: z.number().min(0).max(100).optional(),
      autoDownload: z.boolean().optional(),
    }).optional()).mutation(async ({ input }) => {
      if (input) embeddedModel.updateConfig(input);
      return embeddedModel.start();
    }),
    stop: adminProcedure.mutation(async () => {
      await embeddedModel.stop();
      return { success: true, message: "Embedded model stopped" };
    }),
    status: protectedProcedure.query(async () => embeddedModel.getStatus()),
    config: protectedProcedure.query(async () => embeddedModel.getConfig()),
    updateConfig: adminProcedure.input(z.object({
      preferredModel: z.string().optional(),
      preferredRuntime: z.enum(["ollama", "llamacpp", "onnx", "transformers", "auto"]).optional(),
      maxMemoryMb: z.number().min(100).max(32768).optional(),
      maxConcurrentRequests: z.number().min(1).max(20).optional(),
      gpuLayers: z.number().min(0).max(100).optional(),
      contextLength: z.number().min(256).max(32768).optional(),
      temperature: z.number().min(0).max(2).optional(),
    })).mutation(async ({ input }) => {
      embeddedModel.updateConfig(input);
      return { success: true, message: "Embedded model config updated" };
    }),
    switchModel: adminProcedure.input(z.object({
      model: z.string().min(1),
    })).mutation(async ({ input }) => embeddedModel.switchModel(input.model)),
    availableModels: protectedProcedure.query(async () => embeddedModel.getAvailableModels()),
    allModels: protectedProcedure.query(async () => embeddedModel.getAllModels()),
    test: protectedProcedure.input(z.object({
      task: z.enum(["signal_extraction", "quality_evaluation", "prompt_compression",
        "memory_summary", "provider_evaluation", "resource_analysis",
        "hallucination_check", "category_classification", "general"]),
      prompt: z.string().min(1),
      systemPrompt: z.string().optional(),
      maxTokens: z.number().min(10).max(4096).optional(),
    })).mutation(async ({ input }) => embeddedModel.request(input)),
  }),

  //   // ─── Smart Internal AI (unified interface) ─────────────────────
  smartAI: router({
    status: protectedProcedure.query(async () => smartAI.getStatusSummary()),
    request: protectedProcedure.input(z.object({
      task: z.string().min(1),
      prompt: z.string().min(1),
      systemPrompt: z.string().optional(),
    })).mutation(async ({ input }) => smartAI.internalRequest(input.task, input.prompt, input.systemPrompt)),
  }),

  // ─── v2.4: Streaming Manager ───────────────────────────────────
  streaming: router({
    start: protectedProcedure.input(z.object({
      prompt: z.string().min(1),
      providerId: z.number(),
      model: z.string().optional(),
      systemPrompt: z.string().optional(),
      temperature: z.number().min(0).max(2).optional(),
      maxTokens: z.number().min(1).optional(),
    })).mutation(async ({ input }) => streamingManager.startStream(input)),
    startMulti: protectedProcedure.input(z.object({
      prompt: z.string().min(1),
      providerIds: z.array(z.number()).min(1),
      mode: z.enum(["race", "all", "merge"]).default("race"),
      minQuality: z.number().min(0).max(9).optional(),
      timeoutMs: z.number().min(1000).optional(),
    })).mutation(async ({ input }) => streamingManager.startMultiStream(input)),
    stop: protectedProcedure.input(z.object({
      streamId: z.string(),
    })).mutation(async ({ input }) => streamingManager.stopStream(input.streamId)),
    active: protectedProcedure.query(async () => streamingManager.getActiveStreams()),
    stats: protectedProcedure.query(async () => streamingManager.getStats()),
  }),

  // ─── v2.4: Budget Manager ───────────────────────────────────────
  budget: router({
    create: protectedProcedure.input(z.object({
      name: z.string().min(1),
      scope: z.enum(["global", "user", "provider", "model"]),
      scopeId: z.string().optional(),
      period: z.enum(["hourly", "daily", "weekly", "monthly"]),
      limitUsd: z.number().min(0),
      alertThresholds: z.array(z.number().min(0).max(1)).optional(),
      onExhausted: z.enum(["block", "downgrade_model", "switch_local", "queue", "alert_only"]).optional(),
      rollover: z.boolean().optional(),
    })).mutation(async ({ input }) => budgetManager.createBudget(input)),
    list: protectedProcedure.query(async () => budgetManager.listBudgets()),
    get: protectedProcedure.input(z.object({
      budgetId: z.string(),
    })).query(async ({ input }) => budgetManager.getBudget(input.budgetId)),
    update: protectedProcedure.input(z.object({
      budgetId: z.string(),
      limitUsd: z.number().min(0).optional(),
      onExhausted: z.enum(["block", "downgrade_model", "switch_local", "queue", "alert_only"]).optional(),
      alertThresholds: z.array(z.number().min(0).max(1)).optional(),
    })).mutation(async ({ input }) => budgetManager.updateBudget(input)),
    check: protectedProcedure.input(z.object({
      estimatedCost: z.number().min(0),
      providerId: z.number().optional(),
      model: z.string().optional(),
      userId: z.string().optional(),
    })).mutation(async ({ input }) => budgetManager.checkBudget(input)),
    record: protectedProcedure.input(z.object({
      budgetId: z.string(),
      amount: z.number().min(0),
      providerId: z.number().optional(),
      model: z.string().optional(),
      requestId: z.number().optional(),
    })).mutation(async ({ input }) => budgetManager.recordSpending(input)),
    report: protectedProcedure.input(z.object({
      period: z.enum(["today", "this_week", "this_month", "last_30_days", "all"]).optional(),
      budgetId: z.string().optional(),
    })).query(async ({ input }) => budgetManager.getReport(input)),
    alerts: protectedProcedure.query(async () => budgetManager.getAlerts()),
    reset: protectedProcedure.input(z.object({
      budgetId: z.string(),
    })).mutation(async ({ input }) => budgetManager.resetBudget(input.budgetId)),
    stats: protectedProcedure.query(async () => budgetManager.getStats()),
  }),

  // ─── v2.4: Retry Engine with Fallback Chains ───────────────────
  retry: router({
    execute: protectedProcedure.input(z.object({
      prompt: z.string().min(1),
      chainId: z.string().optional(),
      minQuality: z.number().min(0).max(9).optional(),
      maxRetries: z.number().min(1).max(10).optional(),
      budgetLimit: z.number().min(0).optional(),
      systemPrompt: z.string().optional(),
      model: z.string().optional(),
    })).mutation(async ({ input }) => retryEngine.executeWithRetry(input)),
    chains: router({
      create: protectedProcedure.input(z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        steps: z.array(z.object({
          providerId: z.number().nullable(),
          model: z.string(),
          maxRetries: z.number().min(0).max(5).optional(),
          timeoutMs: z.number().min(1000).optional(),
        })).min(1),
      })).mutation(async ({ input }) => retryEngine.createChain(input)),
      list: protectedProcedure.query(async () => retryEngine.listChains()),
      update: protectedProcedure.input(z.object({
        chainId: z.string(),
        name: z.string().optional(),
        steps: z.array(z.object({
          providerId: z.number().nullable(),
          model: z.string(),
          maxRetries: z.number().min(0).max(5).optional(),
          timeoutMs: z.number().min(1000).optional(),
        })).optional(),
      })).mutation(async ({ input }) => retryEngine.updateChain(input)),
    }),
    history: protectedProcedure.input(z.object({
      limit: z.number().min(1).max(200).optional(),
      chainId: z.string().optional(),
    })).query(async ({ input }) => retryEngine.getHistory(input)),
    stats: protectedProcedure.query(async () => retryEngine.getStats()),
  }),

  // ─── v3.0: GraphQL ─────────────────────────────────────────────
  graphql: router({
    status: protectedProcedure.query(async () => graphqlManager.getStatus()),
    schema: protectedProcedure.query(async () => graphqlManager.getSchema()),
    stats: protectedProcedure.query(async () => graphqlManager.getStats()),
  }),

  // ─── v3.0: Multi-Tenancy ──────────────────────────────────────
  tenants: router({
    create: adminProcedure.input(z.object({
      name: z.string().min(1),
      plan: z.enum(['free', 'starter', 'pro', 'enterprise']),
      config: z.record(z.any()).optional(),
    })).mutation(async ({ input }) => tenantManager.createTenant(input)),
    list: adminProcedure.query(async () => tenantManager.listTenants()),
    get: adminProcedure.input(z.object({ tenantId: z.string() })).query(async ({ input }) => tenantManager.getTenant(input.tenantId)),
    update: adminProcedure.input(z.object({
      tenantId: z.string(),
      name: z.string().optional(),
      plan: z.enum(['free', 'starter', 'pro', 'enterprise']).optional(),
      status: z.enum(['active', 'suspended', 'archived']).optional(),
    })).mutation(async ({ input }) => tenantManager.updateTenant(input)),
    delete: adminProcedure.input(z.object({ tenantId: z.string() })).mutation(async ({ input }) => tenantManager.deleteTenant(input.tenantId)),
    usage: adminProcedure.input(z.object({ tenantId: z.string() })).query(async ({ input }) => tenantManager.getTenantUsage(input.tenantId)),
    stats: adminProcedure.query(async () => tenantManager.getStats()),
  }),

  // ─── v3.0: Plugin Marketplace ─────────────────────────────────
  plugins: router({
    list: protectedProcedure.query(async () => pluginMarketplace.listPlugins()),
    search: protectedProcedure.input(z.object({
      query: z.string().optional(),
      category: z.string().optional(),
    })).query(async ({ input }) => pluginMarketplace.searchPlugins(input)),
    get: protectedProcedure.input(z.object({ pluginId: z.string() })).query(async ({ input }) => pluginMarketplace.getPlugin(input.pluginId)),
    install: protectedProcedure.input(z.object({
      pluginId: z.string(),
      config: z.record(z.any()).optional(),
    })).mutation(async ({ input }) => pluginMarketplace.installPlugin(input)),
    uninstall: protectedProcedure.input(z.object({ pluginId: z.string() })).mutation(async ({ input }) => pluginMarketplace.uninstallPlugin(input.pluginId)),
    installed: protectedProcedure.query(async () => pluginMarketplace.getInstalledPlugins()),
    enable: protectedProcedure.input(z.object({ pluginId: z.string() })).mutation(async ({ input }) => pluginMarketplace.enablePlugin(input.pluginId)),
    disable: protectedProcedure.input(z.object({ pluginId: z.string() })).mutation(async ({ input }) => pluginMarketplace.disablePlugin(input.pluginId)),
    stats: protectedProcedure.query(async () => pluginMarketplace.getStats()),
  }),

  // ─── v3.0: Predictive Analytics ───────────────────────────────
  predictions: router({
    dashboard: protectedProcedure.query(async () => predictiveAnalytics.getDashboard()),
    latency: protectedProcedure.input(z.object({
      providerId: z.string().optional(),
      horizon: z.number().min(1).max(168).optional(),
    })).query(async ({ input }) => predictiveAnalytics.predictLatency(input)),
    costs: protectedProcedure.input(z.object({
      period: z.enum(['daily', 'weekly', 'monthly']).optional(),
    })).query(async ({ input }) => predictiveAnalytics.forecastCosts(input)),
    capacity: protectedProcedure.input(z.object({
      metric: z.string(),
      maxCapacity: z.number(),
    })).query(async ({ input }) => predictiveAnalytics.forecastCapacity(input)),
    anomalies: protectedProcedure.query(async () => predictiveAnalytics.detectAnomalies()),
    quality: protectedProcedure.input(z.object({
      providerId: z.string().optional(),
    })).query(async ({ input }) => predictiveAnalytics.predictQuality(input)),
    train: adminProcedure.mutation(async () => predictiveAnalytics.trainModels()),
    stats: protectedProcedure.query(async () => predictiveAnalytics.getStats()),
  }),

  // ─── v3.0: WebSocket Dashboard ────────────────────────────────
  wsDashboard: router({
    status: protectedProcedure.query(async () => wsDashboard.getStatus()),
    channels: protectedProcedure.query(async () => wsDashboard.getChannels()),
    clients: protectedProcedure.query(async () => wsDashboard.getClients()),
    stats: protectedProcedure.query(async () => wsDashboard.getStats()),
  }),

  // ─── v3.0: Message Broker (NATS/Redis) ────────────────────────
  broker: router({
    stats: protectedProcedure.query(async () => messageBroker.getStats()),
    streams: protectedProcedure.query(async () => messageBroker.getStreams()),
    publish: protectedProcedure.input(z.object({
      stream: z.string(),
      subject: z.string(),
      data: z.any(),
    })).mutation(async ({ input }) => messageBroker.publish(input.stream, input.subject, input.data)),
    replay: protectedProcedure.input(z.object({
      stream: z.string(),
      fromSequence: z.number().optional(),
      limit: z.number().min(1).max(1000).optional(),
    })).query(async ({ input }) => messageBroker.replay(input.stream, input.fromSequence, input.limit)),
    deadLetters: protectedProcedure.query(async () => messageBroker.getDeadLetters()),
    retryDeadLetter: protectedProcedure.input(z.object({ index: z.number() })).mutation(async ({ input }) => messageBroker.retryDeadLetter(input.index)),
    purgeDeadLetters: adminProcedure.mutation(async () => messageBroker.purgeDeadLetters()),
    config: protectedProcedure.query(async () => messageBroker.getConfig()),
  }),

  // ═══════════════════════════════════════════════════════════════
  // v4.0: Parallel Inference
  // ═══════════════════════════════════════════════════════════════
  parallelInference: router({
    run: protectedProcedure.input(z.object({
      prompt: z.string().min(1),
      systemPrompt: z.string().optional(),
      providerIds: z.array(z.number()).min(2),
      strategy: z.enum(["best_quality", "fastest", "consensus", "cost_optimal", "custom"]).default("best_quality"),
      timeoutMs: z.number().optional(),
    })).mutation(async ({ input }) => runParallelInference(input)),
    list: protectedProcedure.input(z.object({ limit: z.number().min(1).max(200).default(50) }).optional()).query(async ({ input }) => getParallelRuns(input?.limit)),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => getParallelRun(input.id)),
    stats: protectedProcedure.query(async () => getParallelStats()),
  }),

  // ═══════════════════════════════════════════════════════════════
  // v4.0: Self-Learning Engine
  // ═══════════════════════════════════════════════════════════════
  selfLearning: router({
    start: adminProcedure.mutation(async () => { startSelfLearning(); return { success: true }; }),
    stop: adminProcedure.mutation(async () => { stopSelfLearning(); return { success: true }; }),
    status: protectedProcedure.query(async () => ({ running: isSelfLearningRunning() })),
    config: protectedProcedure.query(async () => getSelfLearningConfig()),
    updateConfig: adminProcedure.input(z.object({
      enabled: z.boolean().optional(),
      analysisIntervalMs: z.number().optional(),
      minSampleSize: z.number().optional(),
      confidenceThreshold: z.number().optional(),
      autoApply: z.boolean().optional(),
    })).mutation(async ({ input }) => updateSelfLearningConfig(input)),
    runCycle: adminProcedure.mutation(async () => runAnalysisCycle()),
    recommend: protectedProcedure.input(z.object({ prompt: z.string() })).query(async ({ input }) => getRoutingRecommendation(input.prompt)),
    feedback: protectedProcedure.input(z.object({
      requestId: z.number(),
      providerId: z.number(),
      score: z.number().min(0).max(10),
      feedback: z.string().optional(),
    })).mutation(async ({ input }) => recordFeedback(input.requestId, input.providerId, input.score, input.feedback)),
    patterns: protectedProcedure.input(z.object({ limit: z.number().default(50) }).optional()).query(async ({ input }) => getPatterns(input?.limit)),
    pattern: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => getPattern(input.id)),
    log: protectedProcedure.input(z.object({ limit: z.number().default(100) }).optional()).query(async ({ input }) => getLearningLog(input?.limit)),
    stats: protectedProcedure.query(async () => getSelfLearningStats()),
  }),

  // ═══════════════════════════════════════════════════════════════
  // v4.0: Request Indexer & Knowledge Base
  // ═══════════════════════════════════════════════════════════════
  requestIndex: router({
    search: protectedProcedure.input(z.object({ query: z.string(), limit: z.number().default(20) })).query(async ({ input }) => searchIndex(input.query, input.limit)),
    cache: protectedProcedure.input(z.object({ prompt: z.string() })).query(async ({ input }) => findCachedResponse(input.prompt)),
    list: protectedProcedure.input(z.object({ limit: z.number().default(50) }).optional()).query(async ({ input }) => getIndexEntries(input?.limit)),
    config: protectedProcedure.query(async () => getIndexConfig()),
    updateConfig: adminProcedure.input(z.object({
      enabled: z.boolean().optional(),
      autoIndex: z.boolean().optional(),
      similarityThreshold: z.number().optional(),
      maxCacheAge: z.number().optional(),
      autoGenerateKnowledge: z.boolean().optional(),
      knowledgeQualityThreshold: z.number().optional(),
    })).mutation(async ({ input }) => updateIndexConfig(input)),
    stats: protectedProcedure.query(async () => getIndexStats()),
  }),
  knowledge: router({
    search: protectedProcedure.input(z.object({ query: z.string(), limit: z.number().default(10) })).query(async ({ input }) => searchKnowledge(input.query, input.limit)),
    list: protectedProcedure.input(z.object({ limit: z.number().default(50) }).optional()).query(async ({ input }) => getKnowledgeEntries(input?.limit)),
    get: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => getKnowledgeEntry(input.id)),
    create: protectedProcedure.input(z.object({
      title: z.string(),
      content: z.string(),
      category: z.string().optional(),
      tags: z.array(z.string()).optional(),
    })).mutation(async ({ input }) => createKnowledgeEntry(input)),
    update: protectedProcedure.input(z.object({
      id: z.number(),
      title: z.string().optional(),
      content: z.string().optional(),
      category: z.string().optional(),
      tags: z.array(z.string()).optional(),
      quality: z.number().optional(),
      isVerified: z.boolean().optional(),
    })).mutation(async ({ input }) => { const { id, ...data } = input; return updateKnowledgeEntry(id, data); }),
    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => deleteKnowledgeEntry(input.id)),
  }),

  // ═══════════════════════════════════════════════════════════════
  // v4.0: Gateway Rate Limiter
  // ═══════════════════════════════════════════════════════════════
  rateLimiter: router({
    check: protectedProcedure.input(z.object({
      scope: z.enum(["global", "per_user", "per_tenant", "per_provider", "per_endpoint"]),
      scopeId: z.string().optional(),
    })).query(async ({ input }) => checkGatewayRateLimit(input.scope, input.scopeId)),
    rules: protectedProcedure.query(async () => listRules()),
    rule: protectedProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => getRule(input.id)),
    createRule: adminProcedure.input(z.object({
      name: z.string(),
      scope: z.enum(["global", "per_user", "per_tenant", "per_provider", "per_endpoint"]),
      scopeId: z.string().optional(),
      maxRequests: z.number().min(1),
      windowSeconds: z.number().min(1),
      burstLimit: z.number().optional(),
      throttleStrategy: z.enum(["reject", "queue", "degrade"]).optional(),
    })).mutation(async ({ input }) => createRule(input)),
    updateRule: adminProcedure.input(z.object({
      id: z.number(),
      name: z.string().optional(),
      maxRequests: z.number().optional(),
      windowSeconds: z.number().optional(),
      burstLimit: z.number().optional(),
      throttleStrategy: z.enum(["reject", "queue", "degrade"]).optional(),
      isActive: z.boolean().optional(),
    })).mutation(async ({ input }) => { const { id, ...data } = input; return updateRule(id, data); }),
    deleteRule: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => deleteRule(input.id)),
    clearBuckets: adminProcedure.mutation(async () => { clearBuckets(); return { success: true }; }),
    stats: protectedProcedure.query(async () => getRateLimitStats()),
  }),

  // ═══════════════════════════════════════════════════════════════
  // v4.0: Context Summarizer
  // ═══════════════════════════════════════════════════════════════
  context: router({
    get: protectedProcedure.input(z.object({ sessionId: z.string() })).query(async ({ input }) => getOrCreateContext(input.sessionId)),
    update: protectedProcedure.input(z.object({
      sessionId: z.string(),
      prompt: z.string(),
      response: z.string(),
    })).mutation(async ({ input }) => updateContext(input.sessionId, input.prompt, input.response)),
    compare: protectedProcedure.input(z.object({
      sessionId: z.string(),
      prompt: z.string(),
    })).query(async ({ input }) => compareWithContext(input.sessionId, input.prompt)),
    enhance: protectedProcedure.input(z.object({
      sessionId: z.string(),
      prompt: z.string(),
    })).query(async ({ input }) => getEnhancedPrompt(input.sessionId, input.prompt)),
    sessions: protectedProcedure.query(async () => listContextSessions()),
    session: protectedProcedure.input(z.object({ sessionId: z.string() })).query(async ({ input }) => getContextSession(input.sessionId)),
    deleteSession: protectedProcedure.input(z.object({ sessionId: z.string() })).mutation(async ({ input }) => deleteContextSession(input.sessionId)),
    clearAll: adminProcedure.mutation(async () => { clearAllSessions(); return { success: true }; }),
    stats: protectedProcedure.query(async () => getContextStats()),
  }),

  // ═══════════════════════════════════════════════════════════════
  // v4.0: Incident Diagnostics
  // ═══════════════════════════════════════════════════════════════
  diagnostics: router({
    run: adminProcedure.mutation(async () => runDiagnostics()),
    start: adminProcedure.mutation(async () => { startDiagnostics(); return { success: true }; }),
    stop: adminProcedure.mutation(async () => { stopDiagnostics(); return { success: true }; }),
    status: protectedProcedure.query(async () => ({ running: isDiagnosticsRunning() })),
    config: protectedProcedure.query(async () => getDiagnosticsConfig()),
    updateConfig: adminProcedure.input(z.object({
      prometheusUrl: z.string().optional(),
      grafanaUrl: z.string().optional(),
      lokiUrl: z.string().optional(),
      ollamaUrl: z.string().optional(),
      ollamaModel: z.string().optional(),
      autoAnalyze: z.boolean().optional(),
      analysisIntervalMs: z.number().optional(),
    })).mutation(async ({ input }) => updateDiagnosticsConfig(input)),
    incidents: protectedProcedure.query(async () => getActiveIncidents()),
    resolve: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ input }) => resolveIncident(input.id)),
    stats: protectedProcedure.query(async () => getDiagnosticsStats()),
  }),
});
export type AppRouter = typeof appRouter;
