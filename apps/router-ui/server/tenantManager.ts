/**
 * Multi-Tenancy Manager
 * Full tenant isolation, management, rate limiting, and usage tracking
 * Supports per-tenant configuration, budgets, provider access, and quotas
 */

import { db } from './db';
import { eq, and, sql, desc, gte } from 'drizzle-orm';
import * as schema from '../drizzle/schema';
import crypto from 'crypto';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface TenantConfig {
  allowedProviders: string[];
  allowedModels: string[];
  defaultModel?: string;
  defaultProvider?: string;
  qualityThreshold: number;
  haluGuardEnabled: boolean;
  cacheEnabled: boolean;
  compressionEnabled: boolean;
  customSystemPrompt?: string;
  webhookUrl?: string;
  metadata: Record<string, any>;
}

export interface TenantLimits {
  maxRpm: number;
  maxDailyRequests: number;
  maxMonthlyRequests: number;
  maxMonthlyBudget: number;
  maxConcurrentRequests: number;
  maxTokensPerRequest: number;
  maxContextWindow: number;
  rateLimitBurst: number;
}

export interface TenantUsage {
  totalRequests: number;
  todayRequests: number;
  monthRequests: number;
  monthlySpend: number;
  avgLatency: number;
  avgQuality: number;
  cacheHitRate: number;
  topModels: Array<{ model: string; count: number }>;
  topProviders: Array<{ provider: string; count: number }>;
}

export interface TenantPlan {
  name: string;
  limits: TenantLimits;
  features: string[];
  price: number;
}

// ─── Default Plans ───────────────────────────────────────────────────────────

const DEFAULT_PLANS: Record<string, TenantPlan> = {
  free: {
    name: 'Free',
    limits: {
      maxRpm: 10,
      maxDailyRequests: 100,
      maxMonthlyRequests: 1000,
      maxMonthlyBudget: 5,
      maxConcurrentRequests: 2,
      maxTokensPerRequest: 4096,
      maxContextWindow: 8192,
      rateLimitBurst: 5,
    },
    features: ['basic_routing', 'quality_eval'],
    price: 0,
  },
  starter: {
    name: 'Starter',
    limits: {
      maxRpm: 60,
      maxDailyRequests: 1000,
      maxMonthlyRequests: 20000,
      maxMonthlyBudget: 50,
      maxConcurrentRequests: 10,
      maxTokensPerRequest: 8192,
      maxContextWindow: 32768,
      rateLimitBurst: 20,
    },
    features: ['basic_routing', 'quality_eval', 'halu_guard', 'memory', 'cache'],
    price: 29,
  },
  pro: {
    name: 'Pro',
    limits: {
      maxRpm: 300,
      maxDailyRequests: 10000,
      maxMonthlyRequests: 200000,
      maxMonthlyBudget: 500,
      maxConcurrentRequests: 50,
      maxTokensPerRequest: 32768,
      maxContextWindow: 131072,
      rateLimitBurst: 100,
    },
    features: [
      'basic_routing', 'quality_eval', 'halu_guard', 'memory', 'cache',
      'signals', 'fine_tuning', 'discovery', 'load_balancer', 'analytics',
    ],
    price: 99,
  },
  enterprise: {
    name: 'Enterprise',
    limits: {
      maxRpm: 1000,
      maxDailyRequests: 100000,
      maxMonthlyRequests: 2000000,
      maxMonthlyBudget: 10000,
      maxConcurrentRequests: 200,
      maxTokensPerRequest: 131072,
      maxContextWindow: 1048576,
      rateLimitBurst: 500,
    },
    features: [
      'basic_routing', 'quality_eval', 'halu_guard', 'memory', 'cache',
      'signals', 'fine_tuning', 'discovery', 'load_balancer', 'analytics',
      'multi_channel', 'event_bus', 'mcp_gateway', 'custom_lora', 'sso',
    ],
    price: 499,
  },
};

// ─── Rate Limiter ────────────────────────────────────────────────────────────

class TenantRateLimiter {
  private windows: Map<string, { count: number; resetAt: number }> = new Map();
  private concurrent: Map<string, number> = new Map();

  checkRateLimit(tenantId: string, limits: TenantLimits): { allowed: boolean; retryAfter?: number } {
    const now = Date.now();
    const windowKey = `${tenantId}:rpm`;
    const window = this.windows.get(windowKey);

    if (!window || now > window.resetAt) {
      this.windows.set(windowKey, { count: 1, resetAt: now + 60000 });
      return { allowed: true };
    }

    if (window.count >= limits.maxRpm) {
      const retryAfter = Math.ceil((window.resetAt - now) / 1000);
      return { allowed: false, retryAfter };
    }

    window.count++;
    return { allowed: true };
  }

  acquireConcurrent(tenantId: string, limits: TenantLimits): boolean {
    const current = this.concurrent.get(tenantId) || 0;
    if (current >= limits.maxConcurrentRequests) return false;
    this.concurrent.set(tenantId, current + 1);
    return true;
  }

  releaseConcurrent(tenantId: string): void {
    const current = this.concurrent.get(tenantId) || 0;
    this.concurrent.set(tenantId, Math.max(0, current - 1));
  }

  getDailyCount(tenantId: string): number {
    const key = `${tenantId}:daily:${new Date().toISOString().split('T')[0]}`;
    return this.windows.get(key)?.count || 0;
  }

  incrementDaily(tenantId: string): void {
    const key = `${tenantId}:daily:${new Date().toISOString().split('T')[0]}`;
    const window = this.windows.get(key);
    if (window) {
      window.count++;
    } else {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(0, 0, 0, 0);
      this.windows.set(key, { count: 1, resetAt: tomorrow.getTime() });
    }
  }

  // Cleanup old windows periodically
  cleanup(): void {
    const now = Date.now();
    for (const [key, window] of this.windows) {
      if (now > window.resetAt + 86400000) {
        this.windows.delete(key);
      }
    }
  }
}

// ─── Tenant Manager ──────────────────────────────────────────────────────────

export class TenantManager {
  private rateLimiter = new TenantRateLimiter();
  private tenantCache: Map<string, { tenant: any; cachedAt: number }> = new Map();
  private readonly CACHE_TTL = 60000; // 1 minute

  constructor() {
    // Cleanup rate limiter every 10 minutes
    setInterval(() => this.rateLimiter.cleanup(), 600000);
  }

  // ─── CRUD Operations ──────────────────────────────────────────────────

  async create(data: {
    name: string;
    plan: string;
    config?: Partial<TenantConfig>;
    limits?: Partial<TenantLimits>;
    adminEmail?: string;
  }): Promise<any> {
    const tenantId = `tenant_${crypto.randomBytes(12).toString('hex')}`;
    const apiKey = `ak_${crypto.randomBytes(24).toString('hex')}`;
    const plan = DEFAULT_PLANS[data.plan] || DEFAULT_PLANS.free;

    const defaultConfig: TenantConfig = {
      allowedProviders: [],
      allowedModels: [],
      qualityThreshold: 6,
      haluGuardEnabled: true,
      cacheEnabled: true,
      compressionEnabled: false,
      metadata: {},
      ...data.config,
    };

    const mergedLimits: TenantLimits = {
      ...plan.limits,
      ...data.limits,
    };

    const tenant = {
      tenantId,
      name: data.name,
      plan: data.plan,
      apiKey,
      isActive: true,
      config: JSON.stringify(defaultConfig),
      limits: JSON.stringify(mergedLimits),
      features: JSON.stringify(plan.features),
      adminEmail: data.adminEmail || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await db.insert(schema.tenants).values(tenant);

    console.log(`[TenantManager] Created tenant: ${data.name} (${tenantId}) on ${data.plan} plan`);

    return {
      ...tenant,
      config: defaultConfig,
      limits: mergedLimits,
      features: plan.features,
    };
  }

  async getTenant(tenantId: string): Promise<any> {
    // Check cache
    const cached = this.tenantCache.get(tenantId);
    if (cached && Date.now() - cached.cachedAt < this.CACHE_TTL) {
      return cached.tenant;
    }

    const [tenant] = await db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.tenantId, tenantId))
      .limit(1);

    if (!tenant) return null;

    const parsed = {
      ...tenant,
      config: JSON.parse(tenant.config as string),
      limits: JSON.parse(tenant.limits as string),
      features: JSON.parse(tenant.features as string),
    };

    this.tenantCache.set(tenantId, { tenant: parsed, cachedAt: Date.now() });
    return parsed;
  }

  async getTenantByApiKey(apiKey: string): Promise<any> {
    const [tenant] = await db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.apiKey, apiKey))
      .limit(1);

    if (!tenant) return null;

    return {
      ...tenant,
      config: JSON.parse(tenant.config as string),
      limits: JSON.parse(tenant.limits as string),
      features: JSON.parse(tenant.features as string),
    };
  }

  async getTenants(filters?: { isActive?: boolean }): Promise<any[]> {
    let query = db.select().from(schema.tenants);

    if (filters?.isActive !== undefined) {
      query = query.where(eq(schema.tenants.isActive, filters.isActive)) as any;
    }

    const tenants = await query.orderBy(desc(schema.tenants.createdAt));

    return tenants.map((t) => ({
      ...t,
      config: JSON.parse(t.config as string),
      limits: JSON.parse(t.limits as string),
      features: JSON.parse(t.features as string),
    }));
  }

  async update(tenantId: string, data: {
    name?: string;
    plan?: string;
    config?: Partial<TenantConfig>;
    limits?: Partial<TenantLimits>;
    isActive?: boolean;
  }): Promise<any> {
    const tenant = await this.getTenant(tenantId);
    if (!tenant) throw new Error(`Tenant not found: ${tenantId}`);

    const updates: any = { updatedAt: new Date() };

    if (data.name) updates.name = data.name;
    if (data.isActive !== undefined) updates.isActive = data.isActive;

    if (data.plan) {
      updates.plan = data.plan;
      const plan = DEFAULT_PLANS[data.plan] || DEFAULT_PLANS.free;
      updates.limits = JSON.stringify({ ...plan.limits, ...data.limits });
      updates.features = JSON.stringify(plan.features);
    }

    if (data.config) {
      updates.config = JSON.stringify({ ...tenant.config, ...data.config });
    }

    if (data.limits && !data.plan) {
      updates.limits = JSON.stringify({ ...tenant.limits, ...data.limits });
    }

    await db
      .update(schema.tenants)
      .set(updates)
      .where(eq(schema.tenants.tenantId, tenantId));

    // Invalidate cache
    this.tenantCache.delete(tenantId);

    console.log(`[TenantManager] Updated tenant: ${tenantId}`);
    return this.getTenant(tenantId);
  }

  async delete(tenantId: string): Promise<void> {
    await db.delete(schema.tenants).where(eq(schema.tenants.tenantId, tenantId));
    this.tenantCache.delete(tenantId);
    console.log(`[TenantManager] Deleted tenant: ${tenantId}`);
  }

  async rotateApiKey(tenantId: string): Promise<string> {
    const newApiKey = `ak_${crypto.randomBytes(24).toString('hex')}`;
    await db
      .update(schema.tenants)
      .set({ apiKey: newApiKey, updatedAt: new Date() })
      .where(eq(schema.tenants.tenantId, tenantId));
    this.tenantCache.delete(tenantId);
    return newApiKey;
  }

  // ─── Access Control ───────────────────────────────────────────────────

  async authorizeRequest(tenantId: string, request: {
    provider?: string;
    model?: string;
    feature?: string;
    tokens?: number;
  }): Promise<{ authorized: boolean; reason?: string }> {
    const tenant = await this.getTenant(tenantId);
    if (!tenant) return { authorized: false, reason: 'Tenant not found' };
    if (!tenant.isActive) return { authorized: false, reason: 'Tenant is inactive' };

    const config: TenantConfig = tenant.config;
    const limits: TenantLimits = tenant.limits;

    // Check provider access
    if (request.provider && config.allowedProviders.length > 0) {
      if (!config.allowedProviders.includes(request.provider)) {
        return { authorized: false, reason: `Provider ${request.provider} not allowed for this tenant` };
      }
    }

    // Check model access
    if (request.model && config.allowedModels.length > 0) {
      if (!config.allowedModels.includes(request.model)) {
        return { authorized: false, reason: `Model ${request.model} not allowed for this tenant` };
      }
    }

    // Check feature access
    if (request.feature) {
      const features: string[] = tenant.features;
      if (!features.includes(request.feature)) {
        return { authorized: false, reason: `Feature ${request.feature} not available on ${tenant.plan} plan` };
      }
    }

    // Check token limit
    if (request.tokens && request.tokens > limits.maxTokensPerRequest) {
      return { authorized: false, reason: `Token count ${request.tokens} exceeds limit ${limits.maxTokensPerRequest}` };
    }

    // Check rate limit
    const rateCheck = this.rateLimiter.checkRateLimit(tenantId, limits);
    if (!rateCheck.allowed) {
      return { authorized: false, reason: `Rate limit exceeded. Retry after ${rateCheck.retryAfter}s` };
    }

    // Check daily limit
    const dailyCount = this.rateLimiter.getDailyCount(tenantId);
    if (dailyCount >= limits.maxDailyRequests) {
      return { authorized: false, reason: 'Daily request limit exceeded' };
    }

    // Check concurrent limit
    if (!this.rateLimiter.acquireConcurrent(tenantId, limits)) {
      return { authorized: false, reason: 'Concurrent request limit exceeded' };
    }

    return { authorized: true };
  }

  releaseRequest(tenantId: string): void {
    this.rateLimiter.releaseConcurrent(tenantId);
  }

  recordRequest(tenantId: string): void {
    this.rateLimiter.incrementDaily(tenantId);
  }

  // ─── Usage Tracking ───────────────────────────────────────────────────

  async getUsage(tenantId: string): Promise<TenantUsage> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [totalResult] = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.routingLogs)
      .where(eq(schema.routingLogs.tenantId, tenantId));

    const [todayResult] = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.routingLogs)
      .where(and(
        eq(schema.routingLogs.tenantId, tenantId),
        gte(schema.routingLogs.createdAt, today)
      ));

    const [monthResult] = await db
      .select({
        count: sql<number>`count(*)`,
        spend: sql<number>`COALESCE(SUM(cost), 0)`,
        avgLatency: sql<number>`COALESCE(AVG(latency), 0)`,
        avgQuality: sql<number>`COALESCE(AVG(quality_score), 0)`,
      })
      .from(schema.routingLogs)
      .where(and(
        eq(schema.routingLogs.tenantId, tenantId),
        gte(schema.routingLogs.createdAt, monthStart)
      ));

    const [cacheResult] = await db
      .select({
        total: sql<number>`count(*)`,
        hits: sql<number>`SUM(CASE WHEN cached = true THEN 1 ELSE 0 END)`,
      })
      .from(schema.routingLogs)
      .where(eq(schema.routingLogs.tenantId, tenantId));

    return {
      totalRequests: totalResult?.count || 0,
      todayRequests: todayResult?.count || 0,
      monthRequests: monthResult?.count || 0,
      monthlySpend: monthResult?.spend || 0,
      avgLatency: monthResult?.avgLatency || 0,
      avgQuality: monthResult?.avgQuality || 0,
      cacheHitRate: cacheResult?.total ? (cacheResult.hits || 0) / cacheResult.total : 0,
      topModels: [],
      topProviders: [],
    };
  }

  // ─── Middleware ────────────────────────────────────────────────────────

  middleware() {
    return async (req: any, res: any, next: any) => {
      const tenantId = req.headers['x-tenant-id'] as string;
      const apiKey = req.headers['x-api-key'] as string;

      if (!tenantId && !apiKey) {
        // No multi-tenancy header — pass through (single-tenant mode)
        req.tenantId = null;
        return next();
      }

      let tenant;
      if (apiKey) {
        tenant = await this.getTenantByApiKey(apiKey);
      } else if (tenantId) {
        tenant = await this.getTenant(tenantId);
      }

      if (!tenant) {
        return res.status(401).json({ error: 'Invalid tenant credentials' });
      }

      if (!tenant.isActive) {
        return res.status(403).json({ error: 'Tenant is inactive' });
      }

      req.tenantId = tenant.tenantId;
      req.tenant = tenant;
      next();
    };
  }

  // ─── Plans ────────────────────────────────────────────────────────────

  getPlans(): Record<string, TenantPlan> {
    return DEFAULT_PLANS;
  }

  getPlan(planName: string): TenantPlan | null {
    return DEFAULT_PLANS[planName] || null;
  }
}

export const tenantManager = new TenantManager();
