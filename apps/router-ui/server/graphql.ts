/**
 * GraphQL API Layer
 * Apollo Server integration with full schema covering all 19+ modules
 * Provides alternative API access alongside tRPC
 */

import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { makeExecutableSchema } from '@graphql-tools/schema';
import { PubSub, withFilter } from 'graphql-subscriptions';
import { WebSocketServer } from 'ws';
import { useServer } from 'graphql-ws/lib/use/ws';
import type { Express } from 'express';

// ─── PubSub for Subscriptions ────────────────────────────────────────────────

export const pubsub = new PubSub();

export const EVENTS = {
  REQUEST_COMPLETED: 'REQUEST_COMPLETED',
  PROVIDER_STATUS_CHANGED: 'PROVIDER_STATUS_CHANGED',
  QUALITY_EVALUATED: 'QUALITY_EVALUATED',
  HALLUCINATION_DETECTED: 'HALLUCINATION_DETECTED',
  RESOURCE_ALERT: 'RESOURCE_ALERT',
  PROVIDER_DISCOVERED: 'PROVIDER_DISCOVERED',
  BUDGET_ALERT: 'BUDGET_ALERT',
  OPTIMIZATION_APPLIED: 'OPTIMIZATION_APPLIED',
  FINE_TUNING_STATUS: 'FINE_TUNING_STATUS',
} as const;

// ─── Type Definitions ────────────────────────────────────────────────────────

const typeDefs = `#graphql
  scalar DateTime
  scalar JSON

  # ─── Core Types ───────────────────────────────────────────────────────────

  type Provider {
    id: Int!
    name: String!
    type: String!
    baseUrl: String
    isActive: Boolean!
    priority: Int!
    weight: Int!
    maxRpm: Int
    models: [String!]
    capabilities: JSON
    healthScore: Float
    avgLatency: Float
    totalRequests: Int
    successRate: Float
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Request {
    id: Int!
    prompt: String!
    response: String
    providerId: Int
    provider: Provider
    model: String
    mode: String!
    latency: Int
    inputTokens: Int
    outputTokens: Int
    cost: Float
    qualityScore: Float
    haluScore: Float
    signalScores: JSON
    cached: Boolean
    compressed: Boolean
    threadId: String
    tenantId: String
    status: String!
    error: String
    createdAt: DateTime!
  }

  type QualityResult {
    id: Int!
    requestId: Int!
    score: Float!
    reasoning: String
    dimensions: JSON
    evaluatedBy: String!
    createdAt: DateTime!
  }

  type HaluGuardResult {
    id: Int!
    requestId: Int!
    stage1Score: Float
    stage2Score: Float
    stage3Score: Float
    finalScore: Float!
    isHallucination: Boolean!
    details: JSON
    createdAt: DateTime!
  }

  # ─── Signal Types ─────────────────────────────────────────────────────────

  type SignalResult {
    id: Int!
    requestId: Int!
    semantic: Float!
    performance: Float!
    cost: Float!
    quality: Float!
    temporal: Float!
    preference: Float!
    selectedProvider: String!
    reasoning: String
    createdAt: DateTime!
  }

  # ─── Memory Types ─────────────────────────────────────────────────────────

  type ConversationThread {
    id: Int!
    threadId: String!
    title: String
    summary: String
    messageCount: Int!
    lastActivity: DateTime!
    summaries: [RequestSummary!]
    createdAt: DateTime!
  }

  type RequestSummary {
    id: Int!
    threadId: String!
    requestId: Int!
    summary: String!
    keyTopics: [String!]
    similarity: Float
    createdAt: DateTime!
  }

  # ─── Resource Types ───────────────────────────────────────────────────────

  type ResourceSnapshot {
    id: Int!
    cpuPercent: Float!
    ramPercent: Float!
    ramUsedMb: Float!
    gpuPercent: Float
    vramPercent: Float
    vramUsedMb: Float
    diskPercent: Float
    networkLatency: JSON
    temperature: Float
    processProfiles: JSON
    createdAt: DateTime!
  }

  type OptimizationAction {
    id: Int!
    type: String!
    target: String!
    action: String!
    reason: String!
    impact: JSON
    status: String!
    appliedAt: DateTime
    resultMetrics: JSON
    createdAt: DateTime!
  }

  # ─── Discovery Types ──────────────────────────────────────────────────────

  type DiscoveredProvider {
    id: Int!
    name: String!
    type: String!
    endpoint: String!
    models: [String!]
    capabilities: JSON
    benchmarkResults: JSON
    aiRecommendation: String
    status: String!
    autoConnected: Boolean!
    discoveredAt: DateTime!
  }

  # ─── Budget Types ─────────────────────────────────────────────────────────

  type Budget {
    id: Int!
    level: String!
    targetId: String
    limitAmount: Float!
    spentAmount: Float!
    period: String!
    alertThreshold: Float!
    autoAction: String
    status: String!
    createdAt: DateTime!
  }

  # ─── Fine-Tuning Types ────────────────────────────────────────────────────

  type FineTuningJob {
    id: Int!
    name: String!
    baseModel: String!
    stage: String!
    status: String!
    datasetSize: Int
    epochs: Int
    metrics: JSON
    progress: Float
    startedAt: DateTime
    completedAt: DateTime
    createdAt: DateTime!
  }

  # ─── Plugin Types ─────────────────────────────────────────────────────────

  type Plugin {
    id: Int!
    name: String!
    version: String!
    description: String
    author: String
    category: String!
    isActive: Boolean!
    config: JSON
    hooks: [String!]
    installedAt: DateTime!
  }

  # ─── Tenant Types ─────────────────────────────────────────────────────────

  type Tenant {
    id: Int!
    tenantId: String!
    name: String!
    plan: String!
    isActive: Boolean!
    config: JSON
    limits: TenantLimits
    usage: TenantUsage
    createdAt: DateTime!
  }

  type TenantLimits {
    maxRpm: Int!
    maxDailyRequests: Int!
    maxMonthlyBudget: Float!
    allowedProviders: [String!]
    allowedModels: [String!]
  }

  type TenantUsage {
    totalRequests: Int!
    todayRequests: Int!
    monthlySpend: Float!
    avgLatency: Float!
    avgQuality: Float!
  }

  # ─── Analytics Types ──────────────────────────────────────────────────────

  type PredictiveAnalytics {
    predictedLoad: [LoadPrediction!]
    predictedCost: [CostPrediction!]
    predictedQuality: [QualityPrediction!]
    anomalies: [Anomaly!]
    recommendations: [String!]
  }

  type LoadPrediction {
    timestamp: DateTime!
    predictedRpm: Float!
    confidence: Float!
    provider: String
  }

  type CostPrediction {
    period: String!
    predictedCost: Float!
    confidence: Float!
    breakdown: JSON
  }

  type QualityPrediction {
    provider: String!
    predictedScore: Float!
    trend: String!
    confidence: Float!
  }

  type Anomaly {
    type: String!
    severity: String!
    description: String!
    detectedAt: DateTime!
    affectedProvider: String
    suggestedAction: String
  }

  # ─── Event Bus Types ──────────────────────────────────────────────────────

  type EventBusStats {
    totalChannels: Int!
    totalSubscriptions: Int!
    eventsProcessed: Int!
    eventsPerSecond: Float!
    deadLetterCount: Int!
    backpressureActive: Boolean!
    channelStats: [ChannelStat!]
  }

  type ChannelStat {
    channel: String!
    subscribers: Int!
    eventsProcessed: Int!
    avgProcessingTime: Float!
  }

  # ─── Aggregated Stats ─────────────────────────────────────────────────────

  type DashboardStats {
    totalRequests: Int!
    totalProviders: Int!
    activeProviders: Int!
    avgLatency: Float!
    avgQuality: Float!
    totalCost: Float!
    cacheHitRate: Float!
    haluDetectionRate: Float!
    uptimePercent: Float!
    requestsToday: Int!
    costToday: Float!
  }

  # ─── Pagination ────────────────────────────────────────────────────────────

  type PageInfo {
    hasNextPage: Boolean!
    hasPreviousPage: Boolean!
    totalCount: Int!
    currentPage: Int!
    totalPages: Int!
  }

  type RequestConnection {
    edges: [Request!]!
    pageInfo: PageInfo!
  }

  type ProviderConnection {
    edges: [Provider!]!
    pageInfo: PageInfo!
  }

  # ─── Queries ──────────────────────────────────────────────────────────────

  type Query {
    # Dashboard
    dashboardStats(tenantId: String): DashboardStats!

    # Providers
    providers(isActive: Boolean, type: String, limit: Int, offset: Int): ProviderConnection!
    provider(id: Int!): Provider

    # Requests
    requests(
      providerId: Int
      model: String
      status: String
      threadId: String
      tenantId: String
      limit: Int
      offset: Int
      sortBy: String
      sortOrder: String
    ): RequestConnection!
    request(id: Int!): Request

    # Quality
    qualityResults(requestId: Int, minScore: Float, limit: Int): [QualityResult!]!

    # HaluGuard
    haluGuardResults(requestId: Int, isHallucination: Boolean, limit: Int): [HaluGuardResult!]!

    # Signals
    signalResults(requestId: Int, limit: Int): [SignalResult!]!

    # Memory
    conversationThreads(tenantId: String, limit: Int): [ConversationThread!]!
    conversationThread(threadId: String!): ConversationThread

    # Resources
    resourceSnapshots(limit: Int): [ResourceSnapshot!]!
    latestResourceSnapshot: ResourceSnapshot
    optimizationActions(status: String, limit: Int): [OptimizationAction!]!

    # Discovery
    discoveredProviders(status: String, limit: Int): [DiscoveredProvider!]!

    # Budget
    budgets(level: String, status: String): [Budget!]!
    budget(id: Int!): Budget

    # Fine-Tuning
    fineTuningJobs(status: String, limit: Int): [FineTuningJob!]!
    fineTuningJob(id: Int!): FineTuningJob

    # Plugins
    plugins(category: String, isActive: Boolean): [Plugin!]!
    plugin(id: Int!): Plugin
    pluginMarketplace(category: String, search: String): [Plugin!]!

    # Tenants
    tenants(isActive: Boolean): [Tenant!]!
    tenant(tenantId: String!): Tenant

    # Predictive Analytics
    predictiveAnalytics(
      timeRange: String
      providers: [String!]
      tenantId: String
    ): PredictiveAnalytics!

    # Event Bus
    eventBusStats: EventBusStats!

    # Query Optimizer
    cacheStats: JSON!
    compressionStats: JSON!
  }

  # ─── Mutations ─────────────────────────────────────────────────────────────

  type Mutation {
    # Routing
    routeRequest(
      prompt: String!
      model: String
      mode: String
      providerId: Int
      tenantId: String
      stream: Boolean
      maxTokens: Int
      temperature: Float
    ): Request!

    # Providers
    createProvider(
      name: String!
      type: String!
      apiKey: String
      baseUrl: String
      models: [String!]
      priority: Int
      weight: Int
    ): Provider!
    updateProvider(id: Int!, name: String, isActive: Boolean, priority: Int, weight: Int): Provider!
    deleteProvider(id: Int!): Boolean!

    # Quality
    evaluateQuality(requestId: Int!): QualityResult!

    # HaluGuard
    checkHallucination(requestId: Int!): HaluGuardResult!
    checkHallucinationDirect(prompt: String!, response: String!, context: String): HaluGuardResult!

    # Memory
    createThread(title: String, tenantId: String): ConversationThread!
    deleteThread(threadId: String!): Boolean!

    # Resources
    startAutopilot: Boolean!
    stopAutopilot: Boolean!
    triggerOptimization(type: String!, target: String!): OptimizationAction!

    # Discovery
    triggerScan(subnets: [String!]): [DiscoveredProvider!]!
    connectProvider(discoveredId: Int!): Provider!
    dismissProvider(discoveredId: Int!): Boolean!

    # Budget
    createBudget(
      level: String!
      targetId: String
      limitAmount: Float!
      period: String!
      alertThreshold: Float
      autoAction: String
    ): Budget!
    updateBudget(id: Int!, limitAmount: Float, alertThreshold: Float, autoAction: String): Budget!
    deleteBudget(id: Int!): Boolean!

    # Fine-Tuning
    startFineTuning(
      name: String!
      baseModel: String!
      datasetFilter: JSON
      epochs: Int
      learningRate: Float
    ): FineTuningJob!
    cancelFineTuning(id: Int!): Boolean!
    deployFineTunedModel(id: Int!): Provider!

    # Plugins
    installPlugin(name: String!, version: String): Plugin!
    uninstallPlugin(id: Int!): Boolean!
    enablePlugin(id: Int!): Plugin!
    disablePlugin(id: Int!): Plugin!
    configurePlugin(id: Int!, config: JSON!): Plugin!

    # Tenants
    createTenant(
      name: String!
      plan: String!
      config: JSON
      limits: JSON
    ): Tenant!
    updateTenant(tenantId: String!, name: String, plan: String, config: JSON, limits: JSON): Tenant!
    deleteTenant(tenantId: String!): Boolean!

    # Event Bus
    publishEvent(channel: String!, type: String!, payload: JSON!): Boolean!
    clearDeadLetters: Int!

    # Query Optimizer
    clearCache: Int!
    compressPrompt(prompt: String!, aggressiveness: Float): String!

    # Multi-Channel Orchestrator
    orchestrate(
      prompt: String!
      mode: String!
      providers: [Int!]
      tenantId: String
      timeout: Int
    ): JSON!
  }

  # ─── Subscriptions ────────────────────────────────────────────────────────

  type Subscription {
    requestCompleted(tenantId: String): Request!
    providerStatusChanged(providerId: Int): Provider!
    qualityEvaluated(minScore: Float): QualityResult!
    hallucinationDetected: HaluGuardResult!
    resourceAlert(severity: String): OptimizationAction!
    providerDiscovered: DiscoveredProvider!
    budgetAlert(level: String): Budget!
    optimizationApplied: OptimizationAction!
    fineTuningStatus(jobId: Int): FineTuningJob!
    eventBusEvent(channel: String!): JSON!
  }
`;

// ─── Resolvers ───────────────────────────────────────────────────────────────

function createResolvers(deps: {
  db: any;
  routerEngine: any;
  aiAnalyzer: any;
  decisionEngine: any;
  qualityEvaluator: any;
  haluGuard: any;
  signalEngine: any;
  memoryEngine: any;
  resourceIntelligence: any;
  providerDiscovery: any;
  loadDistributor: any;
  budgetManager: any;
  fineTuningPipeline: any;
  queryOptimizer: any;
  eventBus: any;
  multiChannelOrchestrator: any;
  pluginManager: any;
  tenantManager: any;
  predictiveAnalytics: any;
}) {
  return {
    Query: {
      dashboardStats: async (_: any, args: { tenantId?: string }) => {
        return deps.db.getDashboardStats(args.tenantId);
      },

      providers: async (_: any, args: any) => {
        const { isActive, type, limit = 50, offset = 0 } = args;
        const result = await deps.db.getProviders({ isActive, type, limit, offset });
        return {
          edges: result.items,
          pageInfo: {
            hasNextPage: offset + limit < result.total,
            hasPreviousPage: offset > 0,
            totalCount: result.total,
            currentPage: Math.floor(offset / limit) + 1,
            totalPages: Math.ceil(result.total / limit),
          },
        };
      },

      provider: async (_: any, args: { id: number }) => {
        return deps.db.getProvider(args.id);
      },

      requests: async (_: any, args: any) => {
        const { limit = 50, offset = 0, ...filters } = args;
        const result = await deps.db.getRequests({ ...filters, limit, offset });
        return {
          edges: result.items,
          pageInfo: {
            hasNextPage: offset + limit < result.total,
            hasPreviousPage: offset > 0,
            totalCount: result.total,
            currentPage: Math.floor(offset / limit) + 1,
            totalPages: Math.ceil(result.total / limit),
          },
        };
      },

      request: async (_: any, args: { id: number }) => {
        return deps.db.getRequest(args.id);
      },

      qualityResults: async (_: any, args: any) => {
        return deps.db.getQualityResults(args);
      },

      haluGuardResults: async (_: any, args: any) => {
        return deps.db.getHaluGuardResults(args);
      },

      signalResults: async (_: any, args: any) => {
        return deps.db.getSignalResults(args);
      },

      conversationThreads: async (_: any, args: any) => {
        return deps.memoryEngine.getThreads(args);
      },

      conversationThread: async (_: any, args: { threadId: string }) => {
        return deps.memoryEngine.getThread(args.threadId);
      },

      resourceSnapshots: async (_: any, args: { limit?: number }) => {
        return deps.resourceIntelligence.getSnapshots(args.limit || 100);
      },

      latestResourceSnapshot: async () => {
        return deps.resourceIntelligence.getLatestSnapshot();
      },

      optimizationActions: async (_: any, args: any) => {
        return deps.resourceIntelligence.getOptimizations(args);
      },

      discoveredProviders: async (_: any, args: any) => {
        return deps.providerDiscovery.getDiscovered(args);
      },

      budgets: async (_: any, args: any) => {
        return deps.budgetManager.getBudgets(args);
      },

      budget: async (_: any, args: { id: number }) => {
        return deps.budgetManager.getBudget(args.id);
      },

      fineTuningJobs: async (_: any, args: any) => {
        return deps.fineTuningPipeline.getJobs(args);
      },

      fineTuningJob: async (_: any, args: { id: number }) => {
        return deps.fineTuningPipeline.getJob(args.id);
      },

      plugins: async (_: any, args: any) => {
        return deps.pluginManager.getPlugins(args);
      },

      plugin: async (_: any, args: { id: number }) => {
        return deps.pluginManager.getPlugin(args.id);
      },

      pluginMarketplace: async (_: any, args: any) => {
        return deps.pluginManager.searchMarketplace(args);
      },

      tenants: async (_: any, args: any) => {
        return deps.tenantManager.getTenants(args);
      },

      tenant: async (_: any, args: { tenantId: string }) => {
        return deps.tenantManager.getTenant(args.tenantId);
      },

      predictiveAnalytics: async (_: any, args: any) => {
        return deps.predictiveAnalytics.getPredictions(args);
      },

      eventBusStats: async () => {
        return deps.eventBus.getStats();
      },

      cacheStats: async () => {
        return deps.queryOptimizer.getCacheStats();
      },

      compressionStats: async () => {
        return deps.queryOptimizer.getCompressionStats();
      },
    },

    Mutation: {
      routeRequest: async (_: any, args: any) => {
        const result = await deps.routerEngine.route(args);
        pubsub.publish(EVENTS.REQUEST_COMPLETED, { requestCompleted: result });
        return result;
      },

      createProvider: async (_: any, args: any) => {
        return deps.db.createProvider(args);
      },

      updateProvider: async (_: any, args: any) => {
        const { id, ...data } = args;
        const result = await deps.db.updateProvider(id, data);
        pubsub.publish(EVENTS.PROVIDER_STATUS_CHANGED, { providerStatusChanged: result });
        return result;
      },

      deleteProvider: async (_: any, args: { id: number }) => {
        await deps.db.deleteProvider(args.id);
        return true;
      },

      evaluateQuality: async (_: any, args: { requestId: number }) => {
        const result = await deps.qualityEvaluator.evaluate(args.requestId);
        pubsub.publish(EVENTS.QUALITY_EVALUATED, { qualityEvaluated: result });
        return result;
      },

      checkHallucination: async (_: any, args: { requestId: number }) => {
        const result = await deps.haluGuard.check(args.requestId);
        if (result.isHallucination) {
          pubsub.publish(EVENTS.HALLUCINATION_DETECTED, { hallucinationDetected: result });
        }
        return result;
      },

      checkHallucinationDirect: async (_: any, args: any) => {
        return deps.haluGuard.checkDirect(args);
      },

      createThread: async (_: any, args: any) => {
        return deps.memoryEngine.createThread(args);
      },

      deleteThread: async (_: any, args: { threadId: string }) => {
        await deps.memoryEngine.deleteThread(args.threadId);
        return true;
      },

      startAutopilot: async () => {
        deps.resourceIntelligence.startAutopilot();
        return true;
      },

      stopAutopilot: async () => {
        deps.resourceIntelligence.stopAutopilot();
        return true;
      },

      triggerOptimization: async (_: any, args: any) => {
        const result = await deps.resourceIntelligence.triggerOptimization(args);
        pubsub.publish(EVENTS.OPTIMIZATION_APPLIED, { optimizationApplied: result });
        return result;
      },

      triggerScan: async (_: any, args: { subnets?: string[] }) => {
        const results = await deps.providerDiscovery.scan(args.subnets);
        results.forEach((p: any) => {
          pubsub.publish(EVENTS.PROVIDER_DISCOVERED, { providerDiscovered: p });
        });
        return results;
      },

      connectProvider: async (_: any, args: { discoveredId: number }) => {
        return deps.providerDiscovery.connect(args.discoveredId);
      },

      dismissProvider: async (_: any, args: { discoveredId: number }) => {
        await deps.providerDiscovery.dismiss(args.discoveredId);
        return true;
      },

      createBudget: async (_: any, args: any) => {
        return deps.budgetManager.createBudget(args);
      },

      updateBudget: async (_: any, args: any) => {
        const { id, ...data } = args;
        return deps.budgetManager.updateBudget(id, data);
      },

      deleteBudget: async (_: any, args: { id: number }) => {
        await deps.budgetManager.deleteBudget(args.id);
        return true;
      },

      startFineTuning: async (_: any, args: any) => {
        const job = await deps.fineTuningPipeline.start(args);
        pubsub.publish(EVENTS.FINE_TUNING_STATUS, { fineTuningStatus: job });
        return job;
      },

      cancelFineTuning: async (_: any, args: { id: number }) => {
        await deps.fineTuningPipeline.cancel(args.id);
        return true;
      },

      deployFineTunedModel: async (_: any, args: { id: number }) => {
        return deps.fineTuningPipeline.deploy(args.id);
      },

      installPlugin: async (_: any, args: any) => {
        return deps.pluginManager.install(args);
      },

      uninstallPlugin: async (_: any, args: { id: number }) => {
        await deps.pluginManager.uninstall(args.id);
        return true;
      },

      enablePlugin: async (_: any, args: { id: number }) => {
        return deps.pluginManager.enable(args.id);
      },

      disablePlugin: async (_: any, args: { id: number }) => {
        return deps.pluginManager.disable(args.id);
      },

      configurePlugin: async (_: any, args: any) => {
        return deps.pluginManager.configure(args.id, args.config);
      },

      createTenant: async (_: any, args: any) => {
        return deps.tenantManager.create(args);
      },

      updateTenant: async (_: any, args: any) => {
        const { tenantId, ...data } = args;
        return deps.tenantManager.update(tenantId, data);
      },

      deleteTenant: async (_: any, args: { tenantId: string }) => {
        await deps.tenantManager.delete(args.tenantId);
        return true;
      },

      publishEvent: async (_: any, args: any) => {
        deps.eventBus.publish(args.channel, { type: args.type, payload: args.payload });
        return true;
      },

      clearDeadLetters: async () => {
        return deps.eventBus.clearDeadLetters();
      },

      clearCache: async () => {
        return deps.queryOptimizer.clearCache();
      },

      compressPrompt: async (_: any, args: any) => {
        return deps.queryOptimizer.compress(args.prompt, args.aggressiveness);
      },

      orchestrate: async (_: any, args: any) => {
        return deps.multiChannelOrchestrator.orchestrate(args);
      },
    },

    Subscription: {
      requestCompleted: {
        subscribe: withFilter(
          () => pubsub.asyncIterator([EVENTS.REQUEST_COMPLETED]),
          (payload, variables) => {
            if (!variables.tenantId) return true;
            return payload.requestCompleted.tenantId === variables.tenantId;
          }
        ),
      },

      providerStatusChanged: {
        subscribe: withFilter(
          () => pubsub.asyncIterator([EVENTS.PROVIDER_STATUS_CHANGED]),
          (payload, variables) => {
            if (!variables.providerId) return true;
            return payload.providerStatusChanged.id === variables.providerId;
          }
        ),
      },

      qualityEvaluated: {
        subscribe: withFilter(
          () => pubsub.asyncIterator([EVENTS.QUALITY_EVALUATED]),
          (payload, variables) => {
            if (!variables.minScore) return true;
            return payload.qualityEvaluated.score >= variables.minScore;
          }
        ),
      },

      hallucinationDetected: {
        subscribe: () => pubsub.asyncIterator([EVENTS.HALLUCINATION_DETECTED]),
      },

      resourceAlert: {
        subscribe: withFilter(
          () => pubsub.asyncIterator([EVENTS.RESOURCE_ALERT]),
          (payload, variables) => {
            if (!variables.severity) return true;
            return payload.resourceAlert.severity === variables.severity;
          }
        ),
      },

      providerDiscovered: {
        subscribe: () => pubsub.asyncIterator([EVENTS.PROVIDER_DISCOVERED]),
      },

      budgetAlert: {
        subscribe: withFilter(
          () => pubsub.asyncIterator([EVENTS.BUDGET_ALERT]),
          (payload, variables) => {
            if (!variables.level) return true;
            return payload.budgetAlert.level === variables.level;
          }
        ),
      },

      optimizationApplied: {
        subscribe: () => pubsub.asyncIterator([EVENTS.OPTIMIZATION_APPLIED]),
      },

      fineTuningStatus: {
        subscribe: withFilter(
          () => pubsub.asyncIterator([EVENTS.FINE_TUNING_STATUS]),
          (payload, variables) => {
            if (!variables.jobId) return true;
            return payload.fineTuningStatus.id === variables.jobId;
          }
        ),
      },

      eventBusEvent: {
        subscribe: (_: any, args: { channel: string }) => {
          return pubsub.asyncIterator([`EVENT_BUS_${args.channel.toUpperCase()}`]);
        },
      },
    },

    // ─── Field Resolvers ──────────────────────────────────────────────────

    Request: {
      provider: async (parent: any) => {
        if (parent.providerId) {
          return deps.db.getProvider(parent.providerId);
        }
        return null;
      },
    },

    ConversationThread: {
      summaries: async (parent: any) => {
        return deps.memoryEngine.getThreadSummaries(parent.threadId);
      },
    },
  };
}

// ─── Server Setup ────────────────────────────────────────────────────────────

export async function setupGraphQL(app: Express, httpServer: any, deps: any) {
  const schema = makeExecutableSchema({
    typeDefs,
    resolvers: createResolvers(deps),
  });

  // WebSocket server for subscriptions
  const wsServer = new WebSocketServer({
    server: httpServer,
    path: '/graphql',
  });

  const serverCleanup = useServer({ schema }, wsServer);

  // Apollo Server
  const server = new ApolloServer({
    schema,
    plugins: [
      {
        async serverWillStart() {
          return {
            async drainServer() {
              await serverCleanup.dispose();
            },
          };
        },
      },
    ],
    introspection: true,
    formatError: (error) => {
      console.error('[GraphQL Error]', error);
      return {
        message: error.message,
        locations: error.locations,
        path: error.path,
        extensions: {
          code: error.extensions?.code || 'INTERNAL_SERVER_ERROR',
        },
      };
    },
  });

  await server.start();

  app.use(
    '/graphql',
    expressMiddleware(server, {
      context: async ({ req }) => {
        const tenantId = req.headers['x-tenant-id'] as string | undefined;
        const apiKey = req.headers['x-api-key'] as string | undefined;
        return { tenantId, apiKey };
      },
    })
  );

  console.log('[GraphQL] Apollo Server ready at /graphql');
  console.log('[GraphQL] Subscriptions ready at ws://localhost:5000/graphql');

  return server;
}

export { typeDefs, createResolvers };
