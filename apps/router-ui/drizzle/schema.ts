import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, json, float, bigint, boolean } from "drizzle-orm/mysql-core";

// ─── Users ───────────────────────────────────────────────────────────
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ─── AI Providers ────────────────────────────────────────────────────
export const providers = mysqlTable("providers", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  type: mysqlEnum("type", [
    "openai", "anthropic", "google", "mistral", "groq",
    "ollama", "lmstudio", "vllm", "textgen", "openrouter",
    "openai_compatible", "custom"
  ]).notNull(),
  connectionMode: mysqlEnum("connectionMode", ["local", "remote"]).default("remote").notNull(),
  apiKey: text("apiKey"),
  baseUrl: varchar("baseUrl", { length: 512 }),
  model: varchar("model", { length: 128 }).notNull(),
  availableModels: json("availableModels"), // cached list of models from endpoint
  status: mysqlEnum("status", ["active", "inactive", "error", "discovering"]).default("active").notNull(),
  maxRetries: int("maxRetries").default(3).notNull(),
  timeoutMs: int("timeoutMs").default(30000).notNull(),
  priority: int("priority").default(5).notNull(),
  groupId: int("groupId"),
  rateLimit: int("rateLimit"), // max requests per minute
  costPerInputToken: float("costPerInputToken"), // cost in USD per 1K tokens
  costPerOutputToken: float("costPerOutputToken"),
  totalCost: float("totalCost").default(0).notNull(),
  config: json("config"), // { temperature, maxTokens, topP, etc. }
  totalRequests: int("totalRequests").default(0).notNull(),
  totalTokens: bigint("totalTokens", { mode: "number" }).default(0).notNull(),
  avgScore: float("avgScore").default(0).notNull(),
  avgLatency: float("avgLatency").default(0).notNull(),
  lastHealthCheck: timestamp("lastHealthCheck"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Provider = typeof providers.$inferSelect;
export type InsertProvider = typeof providers.$inferInsert;

// ─── Provider Groups ────────────────────────────────────────────────
export const providerGroups = mysqlTable("provider_groups", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  description: text("description"),
  taskType: varchar("taskType", { length: 64 }), // coding, creative, analysis, translation, etc.
  strategy: mysqlEnum("strategy", ["round_robin", "priority", "random", "least_loaded", "best_score"]).default("priority").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ProviderGroup = typeof providerGroups.$inferSelect;
export type InsertProviderGroup = typeof providerGroups.$inferInsert;

// ─── Requests ────────────────────────────────────────────────────────
export const requests = mysqlTable("requests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId"),
  prompt: text("prompt").notNull(),
  systemPrompt: text("systemPrompt"),
  mode: mysqlEnum("mode", ["single", "parallel", "agent"]).default("single").notNull(),
  status: mysqlEnum("status", ["pending", "processing", "completed", "failed"]).default("pending").notNull(),
  selectedProviderId: int("selectedProviderId"),
  selectedResponseId: int("selectedResponseId"),
  finalScore: float("finalScore"),
  totalRetries: int("totalRetries").default(0).notNull(),
  maxRetries: int("maxRetries").default(3).notNull(),
  minScore: int("minScore").default(7).notNull(),
  agentId: int("agentId"),
  metadata: json("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
});

export type Request = typeof requests.$inferSelect;
export type InsertRequest = typeof requests.$inferInsert;

// ─── Responses ───────────────────────────────────────────────────────
export const responses = mysqlTable("responses", {
  id: int("id").autoincrement().primaryKey(),
  requestId: int("requestId").notNull(),
  providerId: int("providerId").notNull(),
  content: text("content"),
  score: float("score"),
  latencyMs: int("latencyMs"),
  promptTokens: int("promptTokens"),
  completionTokens: int("completionTokens"),
  totalTokens: int("totalTokens"),
  retryNumber: int("retryNumber").default(0).notNull(),
  status: mysqlEnum("status", ["pending", "success", "error", "rejected"]).default("pending").notNull(),
  errorMessage: text("errorMessage"),
  evaluationReason: text("evaluationReason"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Response = typeof responses.$inferSelect;
export type InsertResponse = typeof responses.$inferInsert;

// ─── Agents ──────────────────────────────────────────────────────────
export const agents = mysqlTable("agents", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  description: text("description"),
  systemPrompt: text("systemPrompt").notNull(),
  providerIds: json("providerIds"),
  mode: mysqlEnum("mode", ["single", "parallel", "chain"]).default("single").notNull(),
  minScore: int("minScore").default(7).notNull(),
  maxRetries: int("maxRetries").default(3).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  config: json("config"),
  totalRuns: int("totalRuns").default(0).notNull(),
  avgScore: float("avgScore").default(0).notNull(),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Agent = typeof agents.$inferSelect;
export type InsertAgent = typeof agents.$inferInsert;

// ─── Training Box ────────────────────────────────────────────────────
export const trainingBoxEntries = mysqlTable("training_box_entries", {
  id: int("id").autoincrement().primaryKey(),
  providerId: int("providerId").notNull(),
  requestId: int("requestId").notNull(),
  responseId: int("responseId").notNull(),
  prompt: text("prompt").notNull(),
  response: text("response"),
  score: float("score"),
  category: varchar("category", { length: 64 }),
  tags: json("tags"),
  isUseful: boolean("isUseful").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type TrainingBoxEntry = typeof trainingBoxEntries.$inferSelect;
export type InsertTrainingBoxEntry = typeof trainingBoxEntries.$inferInsert;

// ─── Routing Rules ───────────────────────────────────────────────────
export const routingRules = mysqlTable("routing_rules", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  pattern: text("pattern"),
  category: varchar("category", { length: 64 }),
  preferredProviderId: int("preferredProviderId"),
  fallbackProviderId: int("fallbackProviderId"),
  minScore: int("minScore").default(7).notNull(),
  priority: int("priority").default(5).notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  config: json("config"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type RoutingRule = typeof routingRules.$inferSelect;
export type InsertRoutingRule = typeof routingRules.$inferInsert;

// ─── System Event Logs (Dozzle-style) ───────────────────────────────
export const systemLogs = mysqlTable("system_logs", {
  id: int("id").autoincrement().primaryKey(),
  level: mysqlEnum("level", ["debug", "info", "warn", "error", "critical"]).default("info").notNull(),
  source: varchar("source", { length: 128 }).notNull(), // e.g. 'router', 'provider:openai', 'analyzer', 'recovery'
  providerId: int("providerId"),
  requestId: int("requestId"),
  event: varchar("event", { length: 128 }).notNull(), // e.g. 'request.sent', 'response.scored', 'provider.failed'
  message: text("message").notNull(),
  details: json("details"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type SystemLog = typeof systemLogs.$inferSelect;
export type InsertSystemLog = typeof systemLogs.$inferInsert;

// ─── AI Analysis Sessions ───────────────────────────────────────────
export const analysisSessions = mysqlTable("analysis_sessions", {
  id: int("id").autoincrement().primaryKey(),
  scope: mysqlEnum("scope", ["branch", "global"]).notNull(), // branch = single provider, global = whole system
  providerId: int("providerId"), // null for global scope
  status: mysqlEnum("status", ["running", "completed", "failed"]).default("running").notNull(),
  findings: json("findings"), // array of insights
  recommendations: json("recommendations"), // array of recommended actions
  metrics: json("metrics"), // snapshot of metrics at analysis time
  learnings: json("learnings"), // what the system learned from this analysis
  summary: text("summary"),
  triggerReason: varchar("triggerReason", { length: 256 }), // why analysis was triggered
  durationMs: int("durationMs"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
});

export type AnalysisSession = typeof analysisSessions.$inferSelect;
export type InsertAnalysisSession = typeof analysisSessions.$inferInsert;

// ─── AI Decisions ───────────────────────────────────────────────────
export const aiDecisions = mysqlTable("ai_decisions", {
  id: int("id").autoincrement().primaryKey(),
  analysisId: int("analysisId"),
  type: mysqlEnum("type", [
    "reroute",        // redirect traffic from one provider to another
    "disable",        // disable a failing provider
    "rehabilitate",   // re-enable a recovered provider
    "adjust_priority",// change provider priority
    "adjust_threshold",// change quality threshold
    "scale",          // switch to parallel mode
    "alert",          // send notification to owner
    "quarantine",     // isolate provider for testing
  ]).notNull(),
  providerId: int("providerId"),
  severity: mysqlEnum("severity", ["low", "medium", "high", "critical"]).default("medium").notNull(),
  reasoning: text("reasoning").notNull(), // AI explanation of why this decision was made
  action: json("action"), // structured action payload
  outcome: mysqlEnum("outcome", ["pending", "applied", "rejected", "reverted"]).default("pending").notNull(),
  appliedAt: timestamp("appliedAt"),
  revertedAt: timestamp("revertedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AiDecision = typeof aiDecisions.$inferSelect;
export type InsertAiDecision = typeof aiDecisions.$inferInsert;

// ─── Provider Health Snapshots ──────────────────────────────────────
export const healthSnapshots = mysqlTable("health_snapshots", {
  id: int("id").autoincrement().primaryKey(),
  providerId: int("providerId").notNull(),
  isHealthy: boolean("isHealthy").default(true).notNull(),
  responseTimeMs: int("responseTimeMs"),
  errorRate: float("errorRate").default(0).notNull(), // 0.0 - 1.0
  successRate: float("successRate").default(1).notNull(),
  avgScore: float("avgScore").default(0).notNull(),
  requestsInWindow: int("requestsInWindow").default(0).notNull(),
  consecutiveFailures: int("consecutiveFailures").default(0).notNull(),
  status: mysqlEnum("status", ["healthy", "degraded", "failing", "down", "recovering", "quarantined"]).default("healthy").notNull(),
  details: json("details"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type HealthSnapshot = typeof healthSnapshots.$inferSelect;
export type InsertHealthSnapshot = typeof healthSnapshots.$inferInsert;

// ─── Webhooks ───────────────────────────────────────────────────────
export const webhooks = mysqlTable("webhooks", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  url: varchar("url", { length: 1024 }).notNull(),
  type: mysqlEnum("type", ["telegram", "slack", "discord", "custom"]).default("custom").notNull(),
  events: json("events"), // array of event types to listen for
  headers: json("headers"), // custom headers for the webhook
  isActive: boolean("isActive").default(true).notNull(),
  secret: varchar("secret", { length: 256 }), // for HMAC verification
  lastTriggeredAt: timestamp("lastTriggeredAt"),
  failureCount: int("failureCount").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Webhook = typeof webhooks.$inferSelect;
export type InsertWebhook = typeof webhooks.$inferInsert;

// ─── A/B Test Sessions ──────────────────────────────────────────────
export const abTestSessions = mysqlTable("ab_test_sessions", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  prompt: text("prompt").notNull(),
  systemPrompt: text("systemPrompt"),
  providerIds: json("providerIds").notNull(), // array of provider IDs to compare
  status: mysqlEnum("status", ["pending", "running", "completed", "failed"]).default("pending").notNull(),
  results: json("results"), // array of { providerId, content, score, latencyMs }
  winnerId: int("winnerId"), // provider that won the A/B test
  summary: text("summary"), // AI-generated comparison summary
  userId: int("userId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
});

export type AbTestSession = typeof abTestSessions.$inferSelect;
export type InsertAbTestSession = typeof abTestSessions.$inferInsert;

// ─── System Settings ────────────────────────────────────────────────
export const systemSettings = mysqlTable("system_settings", {
  id: int("id").autoincrement().primaryKey(),
  key: varchar("settingKey", { length: 128 }).notNull().unique(),
  value: text("value").notNull(),
  description: text("description"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type SystemSetting = typeof systemSettings.$inferSelect;
export type InsertSystemSetting = typeof systemSettings.$inferInsert;

// ─── Conversation Threads (Memory Engine) ──────────────────────────
export const conversationThreads = mysqlTable("conversation_threads", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId"),
  title: varchar("title", { length: 256 }),
  runningSummary: text("runningSummary"),          // accumulated summary of all requests in thread
  topicFingerprint: json("topicFingerprint"),       // extracted key topics/entities for fast comparison
  totalRequests: int("totalRequests").default(0).notNull(),
  avgScore: float("avgScore").default(0).notNull(),
  dominantDomain: varchar("dominantDomain", { length: 64 }),  // coding, creative, analysis, etc.
  dominantProviderId: int("dominantProviderId"),    // provider that performed best in this thread
  status: mysqlEnum("status", ["active", "archived", "expired"]).default("active").notNull(),
  lastActivityAt: timestamp("lastActivityAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ConversationThread = typeof conversationThreads.$inferSelect;
export type InsertConversationThread = typeof conversationThreads.$inferInsert;

// ─── Request Summaries (per-request digests for fast comparison) ───
export const requestSummaries = mysqlTable("request_summaries", {
  id: int("id").autoincrement().primaryKey(),
  requestId: int("requestId").notNull(),
  threadId: int("threadId"),
  summary: text("summary").notNull(),              // concise summary of this request+response
  keyEntities: json("keyEntities"),                 // extracted entities: names, numbers, concepts
  intent: varchar("intent", { length: 128 }),       // classified intent of the request
  sentiment: varchar("sentiment", { length: 32 }),  // positive, negative, neutral
  similarityToThread: float("similarityToThread"),  // 0-1 how related to thread summary
  isContextShift: boolean("isContextShift").default(false).notNull(), // topic changed significantly
  tokensSaved: int("tokensSaved").default(0).notNull(),  // tokens saved by using summary instead of full history
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type RequestSummary = typeof requestSummaries.$inferSelect;
export type InsertRequestSummary = typeof requestSummaries.$inferInsert;

// ─── HaluGuard Results ─────────────────────────────────────────────
export const haluGuardResults = mysqlTable("haluguard_results", {
  id: int("id").autoincrement().primaryKey(),
  requestId: int("requestId").notNull(),
  responseId: int("responseId").notNull(),
  verdict: mysqlEnum("verdict", ["clean", "suspicious", "hallucinated"]).notNull(),
  confidenceScore: float("confidenceScore").notNull(),
  flaggedSpans: json("flaggedSpans"),
  summary: text("summary"),
  stagesCompleted: int("stagesCompleted").default(1).notNull(),
  processingTimeMs: int("processingTimeMs"),
  scoreAdjustment: float("scoreAdjustment"),       // how much the quality score was adjusted
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type HaluGuardResult = typeof haluGuardResults.$inferSelect;
export type InsertHaluGuardResult = typeof haluGuardResults.$inferInsert;

// ─── Signal Routing Logs ───────────────────────────────────────────
export const signalRoutingLogs = mysqlTable("signal_routing_logs", {
  id: int("id").autoincrement().primaryKey(),
  requestId: int("requestId").notNull(),
  signals: json("signals"),                         // full signal bundle
  signalWeights: json("signalWeights"),             // weight breakdown per signal type
  selectedProviderId: int("selectedProviderId"),
  fallbackProviderIds: json("fallbackProviderIds"),
  confidence: float("confidence"),
  plugins: json("plugins"),                         // which plugins were activated
  processingTimeMs: int("processingTimeMs"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type SignalRoutingLog = typeof signalRoutingLogs.$inferSelect;
export type InsertSignalRoutingLog = typeof signalRoutingLogs.$inferInsert;

// ─── Fine-Tuning Jobs ──────────────────────────────────────────────
export const fineTuningJobs = mysqlTable("fine_tuning_jobs", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  baseModel: varchar("baseModel", { length: 128 }).notNull(),
  providerId: int("providerId"),
  status: mysqlEnum("status", ["preparing", "uploading", "training", "completed", "failed", "cancelled"]).default("preparing").notNull(),
  datasetSize: int("datasetSize").default(0).notNull(),
  datasetFilters: json("datasetFilters"),           // minScore, categories, providers used for filtering
  trainingConfig: json("trainingConfig"),            // epochs, learning_rate, batch_size, etc.
  externalJobId: varchar("externalJobId", { length: 256 }), // OpenAI job ID or other provider reference
  resultModel: varchar("resultModel", { length: 256 }),     // resulting fine-tuned model name
  metrics: json("metrics"),                          // loss, accuracy, etc.
  errorMessage: text("errorMessage"),
  startedAt: timestamp("startedAt"),
  completedAt: timestamp("completedAt"),
  createdBy: int("createdBy"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type FineTuningJob = typeof fineTuningJobs.$inferSelect;
export type InsertFineTuningJob = typeof fineTuningJobs.$inferInsert;

// ─── MCP Servers Registry ──────────────────────────────────────────
export const mcpServers = mysqlTable("mcp_servers", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  description: text("description"),
  endpoint: varchar("endpoint", { length: 512 }).notNull(),
  transport: mysqlEnum("transport", ["stdio", "sse", "websocket"]).default("sse").notNull(),
  status: mysqlEnum("status", ["active", "inactive", "error", "discovering"]).default("discovering").notNull(),
  tools: json("tools"),                              // cached tool definitions
  authType: mysqlEnum("authType", ["api_key", "oauth", "none"]).default("none").notNull(),
  tags: json("tags"),
  rateLimit: int("rateLimit"),
  totalCalls: int("totalCalls").default(0).notNull(),
  avgLatencyMs: float("avgLatencyMs").default(0).notNull(),
  errorRate: float("errorRate").default(0).notNull(),
  lastHealthCheck: timestamp("lastHealthCheck"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type McpServer = typeof mcpServers.$inferSelect;
export type InsertMcpServer = typeof mcpServers.$inferInsert;

// ─── Resource Intelligence Snapshots ──────────────────────────────
export const resourceSnapshots = mysqlTable("resource_snapshots", {
  id: int("id").autoincrement().primaryKey(),
  hostMetrics: json("hostMetrics").notNull(),          // CPU, RAM, GPU, VRAM, disk, load, temp
  providerProfiles: json("providerProfiles"),          // per-provider resource usage
  networkMetrics: json("networkMetrics"),               // latency to providers, bandwidth
  overallHealth: mysqlEnum("overallHealth", ["healthy", "degraded", "critical"]).default("healthy").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ResourceSnapshot = typeof resourceSnapshots.$inferSelect;
export type InsertResourceSnapshot = typeof resourceSnapshots.$inferInsert;

// ─── AI Optimization Actions ──────────────────────────────────────
export const optimizationActions = mysqlTable("optimization_actions", {
  id: int("id").autoincrement().primaryKey(),
  snapshotId: int("snapshotId"),                       // linked resource snapshot
  actionType: varchar("actionType", { length: 64 }).notNull(),
  priority: mysqlEnum("priority", ["immediate", "high", "medium", "low"]).default("medium").notNull(),
  targetProviderId: int("targetProviderId"),
  description: text("description").notNull(),
  reasoning: text("reasoning"),
  expectedImpact: json("expectedImpact"),              // latency, ram, cost, throughput savings
  autoExecuted: boolean("autoExecuted").default(false).notNull(),
  executionResult: mysqlEnum("executionResult", ["success", "failed", "skipped", "pending"]).default("pending").notNull(),
  executionMessage: text("executionMessage"),
  confidence: float("confidence"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type OptimizationAction = typeof optimizationActions.$inferSelect;
export type InsertOptimizationAction = typeof optimizationActions.$inferInsert;

// ─── Query Optimization Cache Metadata ────────────────────────────
export const queryCacheEntries = mysqlTable("query_cache_entries", {
  id: int("id").autoincrement().primaryKey(),
  promptHash: varchar("promptHash", { length: 128 }).notNull(),
  originalPrompt: text("originalPrompt").notNull(),
  cachedResponse: text("cachedResponse").notNull(),
  providerId: int("providerId"),
  qualityScore: float("qualityScore"),
  hitCount: int("hitCount").default(0).notNull(),
  compressionRatio: float("compressionRatio"),
  tokensSaved: int("tokensSaved").default(0).notNull(),
  lastAccessedAt: timestamp("lastAccessedAt").defaultNow().notNull(),
  expiresAt: timestamp("expiresAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type QueryCacheEntry = typeof queryCacheEntries.$inferSelect;
export type InsertQueryCacheEntry = typeof queryCacheEntries.$inferInsert;

// ─── Discovered Providers ─────────────────────────────────────────
export const discoveredProviders = mysqlTable("discovered_providers", {
  id: int("id").autoincrement().primaryKey(),
  discoveryId: varchar("discoveryId", { length: 256 }).notNull().unique(),
  source: mysqlEnum("source", ["local_network", "subnet_scan", "openrouter_catalog", "huggingface", "api_key_detection", "manual", "mcp_discovery"]).notNull(),
  name: varchar("name", { length: 256 }).notNull(),
  type: varchar("type", { length: 64 }).notNull(),
  endpoint: varchar("endpoint", { length: 512 }).notNull(),
  models: json("models"),                              // array of discovered models
  hardware: json("hardware"),                          // GPU, VRAM, RAM, CPU profile
  capabilities: json("capabilities"),                  // context window, vision, tools, etc.
  benchmarkResult: json("benchmarkResult"),             // benchmark scores and tests
  aiEvaluation: json("aiEvaluation"),                  // AI verdict, use cases, config
  status: mysqlEnum("status", ["discovered", "profiling", "benchmarking", "evaluating", "approved", "connected", "rejected", "lost"]).default("discovered").notNull(),
  rejectionReason: text("rejectionReason"),
  connectedProviderId: int("connectedProviderId"),     // FK to providers table after connection
  lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
  lastProfiledAt: timestamp("lastProfiledAt"),
  discoveredAt: timestamp("discoveredAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type DiscoveredProviderRow = typeof discoveredProviders.$inferSelect;
export type InsertDiscoveredProvider = typeof discoveredProviders.$inferInsert;

// ─── Load Distribution Decisions ──────────────────────────────────
export const loadDistributionDecisions = mysqlTable("load_distribution_decisions", {
  id: int("id").autoincrement().primaryKey(),
  requestId: varchar("requestId", { length: 128 }).notNull(),
  selectedProviderId: int("selectedProviderId").notNull(),
  fallbackProviderIds: json("fallbackProviderIds"),
  strategy: varchar("strategy", { length: 64 }).notNull(),
  taskDomain: varchar("taskDomain", { length: 64 }),
  taskComplexity: varchar("taskComplexity", { length: 32 }),
  taskIntent: varchar("taskIntent", { length: 64 }),
  reasoning: text("reasoning"),
  confidence: float("confidence"),
  estimatedLatencyMs: int("estimatedLatencyMs"),
  estimatedCost: float("estimatedCost"),
  actualLatencyMs: int("actualLatencyMs"),
  actualQuality: float("actualQuality"),
  actualCost: float("actualCost"),
  wasSuccessful: boolean("wasSuccessful"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type LoadDistributionDecision = typeof loadDistributionDecisions.$inferSelect;
export type InsertLoadDistributionDecision = typeof loadDistributionDecisions.$inferInsert;

// ─── Provider Weight History ──────────────────────────────────────
export const providerWeightHistory = mysqlTable("provider_weight_history", {
  id: int("id").autoincrement().primaryKey(),
  providerId: int("providerId").notNull(),
  weight: float("weight").notNull(),
  categoryWeights: json("categoryWeights"),
  reasoning: text("reasoning"),
  trigger: varchar("trigger", { length: 64 }),         // periodic_rebalance, manual, discovery
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ProviderWeightHistoryRow = typeof providerWeightHistory.$inferSelect;
export type InsertProviderWeightHistory = typeof providerWeightHistory.$inferInsert;

// ─── Orchestration Sessions ──────────────────────────────────────
export const orchestrationSessions = mysqlTable("orchestration_sessions", {
  id: int("id").autoincrement().primaryKey(),
  orchestrationId: varchar("orchestrationId", { length: 128 }).notNull().unique(),
  mode: mysqlEnum("mode", ["race", "consensus", "merge", "specialist", "validation", "pipeline"]).notNull(),
  prompt: text("prompt").notNull(),
  finalContent: text("finalContent"),
  selectedProviderId: int("selectedProviderId"),
  totalProviders: int("totalProviders").default(0).notNull(),
  respondedProviders: int("respondedProviders").default(0).notNull(),
  failedProviders: int("failedProviders").default(0).notNull(),
  totalLatencyMs: int("totalLatencyMs"),
  fastestLatencyMs: int("fastestLatencyMs"),
  totalCost: float("totalCost").default(0).notNull(),
  aiReasoning: text("aiReasoning"),
  qualityScore: float("qualityScore"),
  providerResponses: json("providerResponses"),       // full array of ProviderResponse objects
  userId: int("userId"),
  status: mysqlEnum("status", ["running", "aggregating", "completed", "failed"]).default("running").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
});

export type OrchestrationSession = typeof orchestrationSessions.$inferSelect;
export type InsertOrchestrationSession = typeof orchestrationSessions.$inferInsert;

// ─── Event Bus Messages Log ──────────────────────────────────────
export const eventBusMessages = mysqlTable("event_bus_messages", {
  id: int("id").autoincrement().primaryKey(),
  messageId: varchar("messageId", { length: 128 }).notNull(),
  channel: varchar("channel", { length: 256 }).notNull(),
  event: varchar("event", { length: 128 }).notNull(),
  priority: mysqlEnum("priority", ["critical", "high", "normal", "low", "background"]).default("normal").notNull(),
  source: varchar("source", { length: 128 }),
  correlationId: varchar("correlationId", { length: 256 }),
  delivered: boolean("delivered").default(false).notNull(),
  deliveryLatencyMs: int("deliveryLatencyMs"),
  error: text("error"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type EventBusMessage = typeof eventBusMessages.$inferSelect;
export type InsertEventBusMessage = typeof eventBusMessages.$inferInsert;

// ─── Fallback Rules Log ──────────────────────────────────────
export const fallbackRulesLog = mysqlTable("fallback_rules_log", {
  id: int("id").autoincrement().primaryKey(),
  module: varchar("module", { length: 64 }).notNull(),
  action: varchar("action", { length: 128 }).notNull(),
  method: varchar("method", { length: 32 }).default("rule-based").notNull(),
  inputSummary: text("inputSummary"),
  outputSummary: text("outputSummary"),
  reason: varchar("reason", { length: 256 }),
  fallbackActive: boolean("fallbackActive").default(true).notNull(),
  llmAvailable: boolean("llmAvailable").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type FallbackRulesLogEntry = typeof fallbackRulesLog.$inferSelect;
export type InsertFallbackRulesLogEntry = typeof fallbackRulesLog.$inferInsert;

// ─── Embedded Model Requests ──────────────────────────────────────
export const embeddedModelRequests = mysqlTable("embedded_model_requests", {
  id: int("id").autoincrement().primaryKey(),
  task: varchar("task", { length: 64 }).notNull(),
  model: varchar("model", { length: 128 }).notNull(),
  runtime: varchar("runtime", { length: 32 }).notNull(),
  promptLength: int("promptLength").notNull(),
  responseLength: int("responseLength").notNull(),
  tokensUsed: int("tokensUsed"),
  latencyMs: int("latencyMs").notNull(),
  fromCache: boolean("fromCache").default(false).notNull(),
  success: boolean("success").default(true).notNull(),
  error: text("error"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type EmbeddedModelRequest = typeof embeddedModelRequests.$inferSelect;
export type InsertEmbeddedModelRequest = typeof embeddedModelRequests.$inferInsert;

// ─── v3.0: Tenants ──────────────────────────────────────────────────
export const tenants = mysqlTable("tenants", {
  id: int("id").autoincrement().primaryKey(),
  tenantId: varchar("tenantId", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 256 }).notNull(),
  plan: varchar("plan", { length: 32 }).notNull().default("free"),
  status: varchar("status", { length: 32 }).notNull().default("active"),
  config: json("config"),
  apiKeyHash: varchar("apiKeyHash", { length: 256 }),
  requestCount: int("requestCount").default(0).notNull(),
  tokenCount: int("tokenCount").default(0).notNull(),
  costTotal: varchar("costTotal", { length: 32 }).default("0"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type Tenant = typeof tenants.$inferSelect;
export type InsertTenant = typeof tenants.$inferInsert;

// ─── v3.0: Plugins ──────────────────────────────────────────────────
export const plugins = mysqlTable("plugins", {
  id: int("id").autoincrement().primaryKey(),
  pluginId: varchar("pluginId", { length: 128 }).notNull().unique(),
  name: varchar("name", { length: 256 }).notNull(),
  version: varchar("version", { length: 32 }).notNull(),
  category: varchar("category", { length: 64 }).notNull(),
  author: varchar("author", { length: 128 }),
  description: text("description"),
  status: varchar("status", { length: 32 }).notNull().default("available"),
  config: json("config"),
  installedAt: timestamp("installedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Plugin = typeof plugins.$inferSelect;
export type InsertPlugin = typeof plugins.$inferInsert;

// ─── v3.0: Predictions ─────────────────────────────────────────────
export const predictions = mysqlTable("predictions", {
  id: int("id").autoincrement().primaryKey(),
  type: varchar("type", { length: 64 }).notNull(),
  metric: varchar("metric", { length: 128 }).notNull(),
  providerId: varchar("providerId", { length: 128 }),
  predictedValue: varchar("predictedValue", { length: 64 }).notNull(),
  actualValue: varchar("actualValue", { length: 64 }),
  confidence: varchar("confidence", { length: 16 }).notNull(),
  horizon: varchar("horizon", { length: 32 }),
  model: varchar("model", { length: 64 }).notNull(),
  accuracy: varchar("accuracy", { length: 16 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Prediction = typeof predictions.$inferSelect;
export type InsertPrediction = typeof predictions.$inferInsert;

// ─── v3.0: WebSocket Sessions ───────────────────────────────────────
export const wsSessions = mysqlTable("ws_sessions", {
  id: int("id").autoincrement().primaryKey(),
  clientId: varchar("clientId", { length: 128 }).notNull(),
  channels: json("channels"),
  connectedAt: timestamp("connectedAt").defaultNow().notNull(),
  disconnectedAt: timestamp("disconnectedAt"),
  messagesReceived: int("messagesReceived").default(0).notNull(),
  messagesSent: int("messagesSent").default(0).notNull(),
  tenantId: varchar("tenantId", { length: 64 }),
});

export type WsSession = typeof wsSessions.$inferSelect;
export type InsertWsSession = typeof wsSessions.$inferInsert;

// ─── v3.0: Broker Messages Log ──────────────────────────────────────
export const brokerMessages = mysqlTable("broker_messages", {
  id: int("id").autoincrement().primaryKey(),
  stream: varchar("stream", { length: 64 }).notNull(),
  subject: varchar("subject", { length: 128 }).notNull(),
  data: json("data"),
  headers: json("headers"),
  sequence: int("sequence").notNull(),
  consumedBy: json("consumedBy"),
  deadLettered: boolean("deadLettered").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type BrokerMessageLog = typeof brokerMessages.$inferSelect;
export type InsertBrokerMessageLog = typeof brokerMessages.$inferInsert;

// ═══════════════════════════════════════════════════════════════════
// ─── Blog / Telegram Bot Module (from ai-admin-panel) ─────────────
// ═══════════════════════════════════════════════════════════════════

// Settings table for Hugo API and LLM configuration
export const settings = mysqlTable("settings", {
  id: int("id").autoincrement().primaryKey(),
  key: varchar("key", { length: 128 }).notNull().unique(),
  value: text("value").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Setting = typeof settings.$inferSelect;

// Local article cache / metadata
export const articles = mysqlTable("articles", {
  id: int("id").autoincrement().primaryKey(),
  filename: varchar("filename", { length: 512 }).notNull().unique(),
  title: varchar("title", { length: 512 }).notNull(),
  slug: varchar("slug", { length: 512 }),
  description: text("description"),
  content: text("content"),
  tags: text("tags"),
  categories: text("categories"),
  draft: boolean("draft").default(false),
  hugoUrl: varchar("hugoUrl", { length: 1024 }),
  coverImage: varchar("coverImage", { length: 1024 }),
  syncedAt: timestamp("syncedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Article = typeof articles.$inferSelect;
export type InsertArticle = typeof articles.$inferInsert;

// AI generation history
export const aiGenerations = mysqlTable("ai_generations", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  type: mysqlEnum("type", ["article_generate", "article_edit", "image_generate", "seo_optimize", "assistant", "chat"]).notNull(),
  prompt: text("prompt").notNull(),
  result: text("result"),
  model: varchar("model", { length: 256 }),
  tokensUsed: int("tokensUsed"),
  status: mysqlEnum("status", ["pending", "completed", "failed"]).default("pending").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AiGeneration = typeof aiGenerations.$inferSelect;
export type InsertAiGeneration = typeof aiGenerations.$inferInsert;


// ─── Parallel Inference Runs ────────────────────────────────────────
export const parallelInferenceRuns = mysqlTable("parallel_inference_runs", {
  id: int("id").autoincrement().primaryKey(),
  requestHash: varchar("requestHash", { length: 64 }).notNull(),
  prompt: text("prompt").notNull(),
  systemPrompt: text("systemPrompt"),
  strategy: mysqlEnum("strategy", ["best_quality", "fastest", "consensus", "cost_optimal", "custom"]).default("best_quality").notNull(),
  providerIds: json("providerIds").notNull(), // array of provider IDs
  results: json("results"), // array of { providerId, content, latencyMs, tokens, score, error }
  winnerId: int("winnerId"), // provider that produced the best result
  winnerContent: text("winnerContent"),
  consensusScore: float("consensusScore"), // 0-1, how much models agreed
  totalLatencyMs: int("totalLatencyMs"),
  totalCost: float("totalCost"),
  status: mysqlEnum("status", ["pending", "running", "completed", "failed"]).default("pending").notNull(),
  metadata: json("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ParallelInferenceRun = typeof parallelInferenceRuns.$inferSelect;
export type InsertParallelInferenceRun = typeof parallelInferenceRuns.$inferInsert;

// ─── Self-Learning Patterns ─────────────────────────────────────────
export const selfLearningPatterns = mysqlTable("self_learning_patterns", {
  id: int("id").autoincrement().primaryKey(),
  patternType: mysqlEnum("patternType", [
    "model_preference", "cost_optimization", "quality_trend",
    "latency_pattern", "error_pattern", "prompt_category", "time_pattern"
  ]).notNull(),
  category: varchar("category", { length: 128 }), // e.g. "code_generation", "translation", "summarization"
  providerId: int("providerId"),
  confidence: float("confidence").default(0).notNull(), // 0-1
  sampleSize: int("sampleSize").default(0).notNull(),
  patternData: json("patternData").notNull(), // { bestProvider, avgScore, avgLatency, conditions, etc. }
  recommendation: text("recommendation"), // human-readable recommendation
  appliedCount: int("appliedCount").default(0).notNull(),
  successRate: float("successRate").default(0).notNull(), // 0-1
  isActive: boolean("isActive").default(true).notNull(),
  lastUpdated: timestamp("lastUpdated").defaultNow().onUpdateNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type SelfLearningPattern = typeof selfLearningPatterns.$inferSelect;
export type InsertSelfLearningPattern = typeof selfLearningPatterns.$inferInsert;

// ─── Self-Learning Training Log ─────────────────────────────────────
export const selfLearningLog = mysqlTable("self_learning_log", {
  id: int("id").autoincrement().primaryKey(),
  patternId: int("patternId"),
  action: mysqlEnum("action", ["pattern_created", "pattern_updated", "routing_adjusted", "model_promoted", "model_demoted", "cache_hit", "feedback_applied"]).notNull(),
  details: json("details"),
  impact: json("impact"), // { costSaved, latencyReduced, qualityImproved }
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type SelfLearningLogEntry = typeof selfLearningLog.$inferSelect;
export type InsertSelfLearningLogEntry = typeof selfLearningLog.$inferInsert;

// ─── Request Index ──────────────────────────────────────────────────
export const requestIndex = mysqlTable("request_index", {
  id: int("id").autoincrement().primaryKey(),
  requestId: int("requestId"),
  promptHash: varchar("promptHash", { length: 64 }).notNull(),
  promptPreview: varchar("promptPreview", { length: 512 }).notNull(),
  promptLength: int("promptLength").notNull(),
  category: varchar("category", { length: 128 }),
  subcategory: varchar("subcategory", { length: 128 }),
  language: varchar("language", { length: 16 }),
  sentiment: mysqlEnum("sentiment", ["positive", "negative", "neutral", "mixed"]),
  complexity: mysqlEnum("complexity", ["simple", "moderate", "complex", "expert"]),
  keywords: json("keywords"), // extracted keywords array
  entities: json("entities"), // extracted named entities
  providerId: int("providerId"),
  responseQuality: float("responseQuality"), // 0-10
  responseLatencyMs: int("responseLatencyMs"),
  responseCost: float("responseCost"),
  cachedResponseId: int("cachedResponseId"), // if this was served from cache
  searchVector: text("searchVector"), // TF-IDF or simple token vector for similarity search
  accessCount: int("accessCount").default(1).notNull(),
  lastAccessedAt: timestamp("lastAccessedAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type RequestIndexEntry = typeof requestIndex.$inferSelect;
export type InsertRequestIndexEntry = typeof requestIndex.$inferInsert;

// ─── Knowledge Base ─────────────────────────────────────────────────
export const knowledgeEntries = mysqlTable("knowledge_entries", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 256 }).notNull(),
  content: text("content").notNull(),
  source: mysqlEnum("source", ["auto_generated", "manual", "from_requests", "imported"]).default("auto_generated").notNull(),
  sourceRequestIds: json("sourceRequestIds"), // array of request IDs that contributed
  category: varchar("category", { length: 128 }),
  tags: json("tags"), // array of tags
  quality: float("quality").default(0).notNull(), // 0-10
  usageCount: int("usageCount").default(0).notNull(),
  isVerified: boolean("isVerified").default(false).notNull(),
  searchVector: text("searchVector"),
  metadata: json("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type KnowledgeEntry = typeof knowledgeEntries.$inferSelect;
export type InsertKnowledgeEntry = typeof knowledgeEntries.$inferInsert;

// ─── Rate Limit Rules ───────────────────────────────────────────────
export const rateLimitRules = mysqlTable("rate_limit_rules", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  scope: mysqlEnum("scope", ["global", "per_user", "per_tenant", "per_provider", "per_endpoint"]).default("global").notNull(),
  scopeId: varchar("scopeId", { length: 128 }), // user ID, tenant ID, etc.
  maxRequests: int("maxRequests").notNull(),
  windowSeconds: int("windowSeconds").notNull(), // time window in seconds
  burstLimit: int("burstLimit"), // max burst above rate
  throttleStrategy: mysqlEnum("throttleStrategy", ["reject", "queue", "degrade"]).default("reject").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  currentCount: int("currentCount").default(0).notNull(),
  windowStart: timestamp("windowStart"),
  metadata: json("metadata"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type RateLimitRule = typeof rateLimitRules.$inferSelect;
export type InsertRateLimitRule = typeof rateLimitRules.$inferInsert;
