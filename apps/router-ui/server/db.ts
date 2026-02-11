import { eq, desc, sql, and, gte, lte, asc } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  InsertUser, users,
  providers, InsertProvider, Provider,
  requests, InsertRequest,
  responses, InsertResponse,
  agents, InsertAgent,
  trainingBoxEntries, InsertTrainingBoxEntry,
  routingRules, InsertRoutingRule,
  systemLogs, InsertSystemLog,
  analysisSessions, InsertAnalysisSession,
  aiDecisions, InsertAiDecision,
  healthSnapshots, InsertHealthSnapshot,
  webhooks, InsertWebhook,
  abTestSessions, InsertAbTestSession,
  providerGroups, InsertProviderGroup,
  systemSettings, InsertSystemSetting,
  parallelInferenceRuns, InsertParallelInferenceRun,
  selfLearningPatterns, InsertSelfLearningPattern,
  selfLearningLog, InsertSelfLearningLogEntry,
  requestIndex, InsertRequestIndexEntry,
  knowledgeEntries, InsertKnowledgeEntry,
  rateLimitRules, InsertRateLimitRule,
} from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ─── Users ───────────────────────────────────────────────────────────
export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) { console.warn("[Database] Cannot upsert user: database not available"); return; }
  try {
    const values: InsertUser = { openId: user.openId };
    const updateSet: Record<string, unknown> = {};
    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];
    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };
    textFields.forEach(assignNullable);
    if (user.lastSignedIn !== undefined) { values.lastSignedIn = user.lastSignedIn; updateSet.lastSignedIn = user.lastSignedIn; }
    if (user.role !== undefined) { values.role = user.role; updateSet.role = user.role; } else if (user.openId === ENV.ownerOpenId) { values.role = 'admin'; updateSet.role = 'admin'; }
    if (!values.lastSignedIn) values.lastSignedIn = new Date();
    if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();
    await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
  } catch (error) { console.error("[Database] Failed to upsert user:", error); throw error; }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

// ─── Providers ───────────────────────────────────────────────────────
export async function listProviders() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(providers).orderBy(asc(providers.priority));
}

export async function getProvider(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(providers).where(eq(providers.id, id)).limit(1);
  return result[0];
}

export async function getActiveProviders() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(providers).where(eq(providers.status, "active")).orderBy(asc(providers.priority));
}

export async function createProvider(data: InsertProvider) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(providers).values(data);
  return { id: result[0].insertId };
}

export async function updateProvider(id: number, data: Partial<InsertProvider>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.update(providers).set(data).where(eq(providers.id, id));
}

export async function deleteProvider(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.delete(providers).where(eq(providers.id, id));
}

export async function updateProviderStats(id: number, score: number, latencyMs: number, tokens: number) {
  const db = await getDb();
  if (!db) return;
  await db.update(providers).set({
    totalRequests: sql`${providers.totalRequests} + 1`,
    totalTokens: sql`${providers.totalTokens} + ${tokens}`,
    avgScore: sql`(${providers.avgScore} * ${providers.totalRequests} + ${score}) / (${providers.totalRequests} + 1)`,
    avgLatency: sql`(${providers.avgLatency} * ${providers.totalRequests} + ${latencyMs}) / (${providers.totalRequests} + 1)`,
  }).where(eq(providers.id, id));
}

// ─── Requests ────────────────────────────────────────────────────────
export async function createRequest(data: InsertRequest) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(requests).values(data);
  return { id: result[0].insertId };
}

export async function getRequest(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(requests).where(eq(requests.id, id)).limit(1);
  return result[0];
}

export async function listRequests(limit = 50, offset = 0) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(requests).orderBy(desc(requests.createdAt)).limit(limit).offset(offset);
}

export async function updateRequest(id: number, data: Partial<InsertRequest>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.update(requests).set(data).where(eq(requests.id, id));
}

// ─── Responses ───────────────────────────────────────────────────────
export async function createResponse(data: InsertResponse) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(responses).values(data);
  return { id: result[0].insertId };
}

export async function getResponsesByRequest(requestId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(responses).where(eq(responses.requestId, requestId)).orderBy(desc(responses.score));
}

export async function updateResponse(id: number, data: Partial<InsertResponse>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.update(responses).set(data).where(eq(responses.id, id));
}

// ─── Agents ──────────────────────────────────────────────────────────
export async function listAgents() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(agents).orderBy(desc(agents.createdAt));
}

export async function getAgent(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(agents).where(eq(agents.id, id)).limit(1);
  return result[0];
}

export async function createAgent(data: InsertAgent) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(agents).values(data);
  return { id: result[0].insertId };
}

export async function updateAgent(id: number, data: Partial<InsertAgent>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.update(agents).set(data).where(eq(agents.id, id));
}

export async function deleteAgent(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.delete(agents).where(eq(agents.id, id));
}

export async function incrementAgentRuns(id: number, score: number) {
  const db = await getDb();
  if (!db) return;
  await db.update(agents).set({
    totalRuns: sql`${agents.totalRuns} + 1`,
    avgScore: sql`(${agents.avgScore} * ${agents.totalRuns} + ${score}) / (${agents.totalRuns} + 1)`,
  }).where(eq(agents.id, id));
}

// ─── Training Box ────────────────────────────────────────────────────
export async function addTrainingEntry(data: InsertTrainingBoxEntry) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(trainingBoxEntries).values(data);
  return { id: result[0].insertId };
}

export async function getTrainingEntriesByProvider(providerId: number, limit = 100, offset = 0) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(trainingBoxEntries)
    .where(eq(trainingBoxEntries.providerId, providerId))
    .orderBy(desc(trainingBoxEntries.createdAt))
    .limit(limit).offset(offset);
}

export async function getTrainingStats(providerId: number) {
  const db = await getDb();
  if (!db) return { total: 0, avgScore: 0, useful: 0 };
  const result = await db.select({
    total: sql<number>`COUNT(*)`,
    avgScore: sql<number>`COALESCE(AVG(score), 0)`,
    useful: sql<number>`SUM(CASE WHEN isUseful = true THEN 1 ELSE 0 END)`,
  }).from(trainingBoxEntries).where(eq(trainingBoxEntries.providerId, providerId));
  return result[0] || { total: 0, avgScore: 0, useful: 0 };
}

// ─── Routing Rules ───────────────────────────────────────────────────
export async function listRoutingRules() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(routingRules).orderBy(asc(routingRules.priority));
}

export async function createRoutingRule(data: InsertRoutingRule) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db.insert(routingRules).values(data);
  return { id: result[0].insertId };
}

export async function updateRoutingRule(id: number, data: Partial<InsertRoutingRule>) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.update(routingRules).set(data).where(eq(routingRules.id, id));
}

export async function deleteRoutingRule(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db.delete(routingRules).where(eq(routingRules.id, id));
}

export async function getActiveRoutingRules() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(routingRules).where(eq(routingRules.isActive, true)).orderBy(asc(routingRules.priority));
}

// ─── Analytics ───────────────────────────────────────────────────────
export async function getDashboardStats() {
  const db = await getDb();
  if (!db) return { totalRequests: 0, totalProviders: 0, avgScore: 0, totalAgents: 0, avgLatency: 0, completedRequests: 0 };
  const [reqStats] = await db.select({
    totalRequests: sql<number>`COUNT(*)`,
    avgScore: sql<number>`COALESCE(AVG(finalScore), 0)`,
    completedRequests: sql<number>`SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END)`,
  }).from(requests);
  const [provStats] = await db.select({
    totalProviders: sql<number>`COUNT(*)`,
  }).from(providers);
  const [agentStats] = await db.select({
    totalAgents: sql<number>`COUNT(*)`,
  }).from(agents);
  const [latencyStats] = await db.select({
    avgLatency: sql<number>`COALESCE(AVG(latencyMs), 0)`,
  }).from(responses);
  return {
    totalRequests: reqStats?.totalRequests || 0,
    totalProviders: provStats?.totalProviders || 0,
    avgScore: reqStats?.avgScore || 0,
    totalAgents: agentStats?.totalAgents || 0,
    avgLatency: latencyStats?.avgLatency || 0,
    completedRequests: reqStats?.completedRequests || 0,
  };
}

export async function getProviderPerformance() {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    id: providers.id,
    name: providers.name,
    type: providers.type,
    model: providers.model,
    status: providers.status,
    totalRequests: providers.totalRequests,
    avgScore: providers.avgScore,
    avgLatency: providers.avgLatency,
    totalTokens: providers.totalTokens,
  }).from(providers).orderBy(desc(providers.avgScore));
}

export async function getRecentRequests(limit = 20) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(requests).orderBy(desc(requests.createdAt)).limit(limit);
}

export async function getRequestCountByDay(days = 7) {
  const db = await getDb();
  if (!db) return [];
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  return db.select({
    date: sql<string>`DATE(createdAt)`,
    count: sql<number>`COUNT(*)`,
    avgScore: sql<number>`COALESCE(AVG(finalScore), 0)`,
  }).from(requests)
    .where(gte(requests.createdAt, startDate))
    .groupBy(sql`DATE(createdAt)`)
    .orderBy(sql`DATE(createdAt)`);
}

// ─── System Logs (Dozzle-style) ─────────────────────────────────────
export async function createSystemLog(log: InsertSystemLog) {
  const db = await getDb();
  if (!db) return null;
  const [result] = await db.insert(systemLogs).values(log).$returningId();
  return result;
}

export async function getSystemLogs(opts: {
  level?: string;
  source?: string;
  providerId?: number;
  event?: string;
  limit?: number;
  since?: Date;
}) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (opts.level) conditions.push(eq(systemLogs.level, opts.level as any));
  if (opts.source) conditions.push(eq(systemLogs.source, opts.source));
  if (opts.providerId) conditions.push(eq(systemLogs.providerId, opts.providerId));
  if (opts.event) conditions.push(eq(systemLogs.event, opts.event));
  if (opts.since) conditions.push(gte(systemLogs.createdAt, opts.since));
  const query = db.select().from(systemLogs);
  if (conditions.length > 0) {
    return (query as any).where(and(...conditions)).orderBy(desc(systemLogs.createdAt)).limit(opts.limit || 200);
  }
  return query.orderBy(desc(systemLogs.createdAt)).limit(opts.limit || 200);
}

export async function getLogStats() {
  const db = await getDb();
  if (!db) return { total: 0, errors: 0, warnings: 0, critical: 0 };
  const [stats] = await db.select({
    total: sql<number>`COUNT(*)`,
    errors: sql<number>`SUM(CASE WHEN level = 'error' THEN 1 ELSE 0 END)`,
    warnings: sql<number>`SUM(CASE WHEN level = 'warn' THEN 1 ELSE 0 END)`,
    critical: sql<number>`SUM(CASE WHEN level = 'critical' THEN 1 ELSE 0 END)`,
  }).from(systemLogs);
  return {
    total: stats?.total || 0,
    errors: stats?.errors || 0,
    warnings: stats?.warnings || 0,
    critical: stats?.critical || 0,
  };
}

// ─── Analysis Sessions ──────────────────────────────────────────────
export async function createAnalysisSession(session: InsertAnalysisSession) {
  const db = await getDb();
  if (!db) return null;
  const [result] = await db.insert(analysisSessions).values(session).$returningId();
  return result;
}

export async function updateAnalysisSession(id: number, data: Partial<InsertAnalysisSession>) {
  const db = await getDb();
  if (!db) return;
  await db.update(analysisSessions).set(data).where(eq(analysisSessions.id, id));
}

export async function getAnalysisSessions(opts: { scope?: string; providerId?: number; limit?: number }) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (opts.scope) conditions.push(eq(analysisSessions.scope, opts.scope as any));
  if (opts.providerId) conditions.push(eq(analysisSessions.providerId, opts.providerId));
  const query = db.select().from(analysisSessions);
  if (conditions.length > 0) {
    return (query as any).where(and(...conditions)).orderBy(desc(analysisSessions.createdAt)).limit(opts.limit || 50);
  }
  return query.orderBy(desc(analysisSessions.createdAt)).limit(opts.limit || 50);
}

export async function getAnalysisSession(id: number) {
  const db = await getDb();
  if (!db) return null;
  const [session] = await db.select().from(analysisSessions).where(eq(analysisSessions.id, id)).limit(1);
  return session || null;
}

// ─── AI Decisions ───────────────────────────────────────────────────
export async function createAiDecision(decision: InsertAiDecision) {
  const db = await getDb();
  if (!db) return null;
  const [result] = await db.insert(aiDecisions).values(decision).$returningId();
  return result;
}

export async function updateAiDecision(id: number, data: Partial<InsertAiDecision>) {
  const db = await getDb();
  if (!db) return;
  await db.update(aiDecisions).set(data).where(eq(aiDecisions.id, id));
}

export async function getAiDecisions(opts: { type?: string; providerId?: number; outcome?: string; limit?: number }) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [];
  if (opts.type) conditions.push(eq(aiDecisions.type, opts.type as any));
  if (opts.providerId) conditions.push(eq(aiDecisions.providerId, opts.providerId));
  if (opts.outcome) conditions.push(eq(aiDecisions.outcome, opts.outcome as any));
  const query = db.select().from(aiDecisions);
  if (conditions.length > 0) {
    return (query as any).where(and(...conditions)).orderBy(desc(aiDecisions.createdAt)).limit(opts.limit || 100);
  }
  return query.orderBy(desc(aiDecisions.createdAt)).limit(opts.limit || 100);
}

export async function getDecisionStats() {
  const db = await getDb();
  if (!db) return { total: 0, applied: 0, pending: 0, reverted: 0 };
  const [stats] = await db.select({
    total: sql<number>`COUNT(*)`,
    applied: sql<number>`SUM(CASE WHEN outcome = 'applied' THEN 1 ELSE 0 END)`,
    pending: sql<number>`SUM(CASE WHEN outcome = 'pending' THEN 1 ELSE 0 END)`,
    reverted: sql<number>`SUM(CASE WHEN outcome = 'reverted' THEN 1 ELSE 0 END)`,
  }).from(aiDecisions);
  return {
    total: stats?.total || 0,
    applied: stats?.applied || 0,
    pending: stats?.pending || 0,
    reverted: stats?.reverted || 0,
  };
}

// ─── Health Snapshots ───────────────────────────────────────────────
export async function createHealthSnapshot(snapshot: InsertHealthSnapshot) {
  const db = await getDb();
  if (!db) return null;
  const [result] = await db.insert(healthSnapshots).values(snapshot).$returningId();
  return result;
}

export async function getHealthSnapshots(providerId: number, limit = 50) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(healthSnapshots)
    .where(eq(healthSnapshots.providerId, providerId))
    .orderBy(desc(healthSnapshots.createdAt))
    .limit(limit);
}

export async function getLatestHealthSnapshots() {
  const db = await getDb();
  if (!db) return [];
  // Get the latest snapshot for each provider
  return db.select().from(healthSnapshots)
    .where(
      sql`(providerId, createdAt) IN (SELECT providerId, MAX(createdAt) FROM health_snapshots GROUP BY providerId)`
    );
}

export async function getProviderHealthHistory(providerId: number, hours = 24) {
  const db = await getDb();
  if (!db) return [];
  const since = new Date();
  since.setHours(since.getHours() - hours);
  return db.select().from(healthSnapshots)
    .where(and(
      eq(healthSnapshots.providerId, providerId),
      gte(healthSnapshots.createdAt, since)
    ))
    .orderBy(asc(healthSnapshots.createdAt));
}

// ─── Webhooks ──────────────────────────────────────────────────────────
export async function listWebhooks() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(webhooks).orderBy(desc(webhooks.createdAt));
}

export async function getWebhook(id: number) {
  const db = await getDb();
  if (!db) return null;
  const [wh] = await db.select().from(webhooks).where(eq(webhooks.id, id)).limit(1);
  return wh || null;
}

export async function createWebhook(data: InsertWebhook) {
  const db = await getDb();
  if (!db) return null;
  const [result] = await db.insert(webhooks).values(data).$returningId();
  return result;
}

export async function updateWebhook(id: number, data: Partial<InsertWebhook>) {
  const db = await getDb();
  if (!db) return;
  await db.update(webhooks).set(data).where(eq(webhooks.id, id));
}

export async function deleteWebhook(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(webhooks).where(eq(webhooks.id, id));
}

// ─── A/B Test Sessions ─────────────────────────────────────────────────
export async function listAbTests(limit = 50) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(abTestSessions).orderBy(desc(abTestSessions.createdAt)).limit(limit);
}

export async function getAbTest(id: number) {
  const db = await getDb();
  if (!db) return null;
  const [test] = await db.select().from(abTestSessions).where(eq(abTestSessions.id, id)).limit(1);
  return test || null;
}

export async function createAbTest(data: InsertAbTestSession) {
  const db = await getDb();
  if (!db) return null;
  const [result] = await db.insert(abTestSessions).values(data).$returningId();
  return result;
}

export async function updateAbTest(id: number, data: Partial<InsertAbTestSession>) {
  const db = await getDb();
  if (!db) return;
  await db.update(abTestSessions).set(data).where(eq(abTestSessions.id, id));
}

// ─── Provider Groups ───────────────────────────────────────────────────
export async function listProviderGroups() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(providerGroups).orderBy(desc(providerGroups.createdAt));
}

export async function getProviderGroup(id: number) {
  const db = await getDb();
  if (!db) return null;
  const [group] = await db.select().from(providerGroups).where(eq(providerGroups.id, id)).limit(1);
  return group || null;
}

export async function createProviderGroup(data: InsertProviderGroup) {
  const db = await getDb();
  if (!db) return null;
  const [result] = await db.insert(providerGroups).values(data).$returningId();
  return result;
}

export async function updateProviderGroup(id: number, data: Partial<InsertProviderGroup>) {
  const db = await getDb();
  if (!db) return;
  await db.update(providerGroups).set(data).where(eq(providerGroups.id, id));
}

export async function deleteProviderGroup(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(providerGroups).where(eq(providerGroups.id, id));
}

// ─── System Settings ───────────────────────────────────────────────────
export async function getSettings() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(systemSettings);
}

export async function getSetting(key: string) {
  const db = await getDb();
  if (!db) return null;
  const [setting] = await db.select().from(systemSettings).where(eq(systemSettings.key, key)).limit(1);
  return setting || null;
}

export async function upsertSetting(key: string, value: string, description?: string) {
  const db = await getDb();
  if (!db) return;
  const existing = await getSetting(key);
  if (existing) {
    await db.update(systemSettings).set({ value, updatedAt: new Date() }).where(eq(systemSettings.key, key));
  } else {
    await db.insert(systemSettings).values({ key, value, description });
  }
}
