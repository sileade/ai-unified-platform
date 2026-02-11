/**
 * ═══════════════════════════════════════════════════════════════════════
 *  Gateway Rate Limiter
 *  Configurable rate limiting at the gateway level with support for
 *  global, per-user, per-tenant, per-provider, and per-endpoint scopes.
 * ═══════════════════════════════════════════════════════════════════════
 */

import { getDb } from "./db";
import { rateLimitRules, type RateLimitRule } from "../drizzle/schema";
import { eq, and, desc } from "drizzle-orm";

// ─── Types ──────────────────────────────────────────────────────────

export type RateLimitScope = "global" | "per_user" | "per_tenant" | "per_provider" | "per_endpoint";
export type ThrottleStrategy = "reject" | "queue" | "degrade";

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  retryAfterMs?: number;
  strategy: ThrottleStrategy;
  ruleId?: number;
  ruleName?: string;
}

export interface RateLimitBucket {
  count: number;
  windowStart: number;
  queue: Array<{ resolve: (value: boolean) => void; timestamp: number }>;
}

// ─── In-Memory Buckets ──────────────────────────────────────────────

const buckets = new Map<string, RateLimitBucket>();

function getBucketKey(scope: RateLimitScope, scopeId: string | null): string {
  return `${scope}:${scopeId || "default"}`;
}

function getBucket(key: string, windowSeconds: number): RateLimitBucket {
  const now = Date.now();
  let bucket = buckets.get(key);

  if (!bucket || (now - bucket.windowStart) >= windowSeconds * 1000) {
    bucket = { count: 0, windowStart: now, queue: [] };
    buckets.set(key, bucket);
  }

  return bucket;
}

// ─── Core Rate Limiting ─────────────────────────────────────────────

export async function checkRateLimit(
  scope: RateLimitScope,
  scopeId?: string
): Promise<RateLimitCheckResult> {
  const db = await getDb();

  // Default: allow if no DB
  if (!db) return { allowed: true, remaining: Infinity, resetAt: new Date(), strategy: "reject" };

  // Find applicable rules
  const rules = await db.select().from(rateLimitRules)
    .where(and(
      eq(rateLimitRules.scope, scope),
      eq(rateLimitRules.isActive, true)
    ));

  // Also check global rules
  const globalRules = scope !== "global"
    ? await db.select().from(rateLimitRules)
        .where(and(eq(rateLimitRules.scope, "global"), eq(rateLimitRules.isActive, true)))
    : [];

  const allRules = [...rules, ...globalRules];

  if (allRules.length === 0) {
    return { allowed: true, remaining: Infinity, resetAt: new Date(), strategy: "reject" };
  }

  // Check each rule — most restrictive wins
  let mostRestrictive: RateLimitCheckResult = {
    allowed: true,
    remaining: Infinity,
    resetAt: new Date(),
    strategy: "reject",
  };

  for (const rule of allRules) {
    // Skip if scopeId doesn't match (for scoped rules)
    if (rule.scopeId && scopeId && rule.scopeId !== scopeId) continue;

    const bucketKey = getBucketKey(rule.scope, rule.scopeId || scopeId || null);
    const bucket = getBucket(bucketKey, rule.windowSeconds);

    const remaining = rule.maxRequests - bucket.count;
    const resetAt = new Date(bucket.windowStart + rule.windowSeconds * 1000);

    if (remaining <= 0) {
      // Rate limit exceeded
      const retryAfterMs = (bucket.windowStart + rule.windowSeconds * 1000) - Date.now();

      if (rule.throttleStrategy === "queue") {
        // Queue the request
        const queueResult = await new Promise<boolean>((resolve) => {
          const timeout = setTimeout(() => resolve(false), Math.min(retryAfterMs, 30000));
          bucket.queue.push({
            resolve: (val) => { clearTimeout(timeout); resolve(val); },
            timestamp: Date.now(),
          });
        });

        if (!queueResult) {
          return {
            allowed: false,
            remaining: 0,
            resetAt,
            retryAfterMs,
            strategy: "queue",
            ruleId: rule.id,
            ruleName: rule.name,
          };
        }
      } else if (rule.throttleStrategy === "degrade") {
        // Allow but mark as degraded
        return {
          allowed: true,
          remaining: 0,
          resetAt,
          strategy: "degrade",
          ruleId: rule.id,
          ruleName: rule.name,
        };
      } else {
        // Reject
        if (remaining < mostRestrictive.remaining) {
          mostRestrictive = {
            allowed: false,
            remaining: 0,
            resetAt,
            retryAfterMs,
            strategy: rule.throttleStrategy,
            ruleId: rule.id,
            ruleName: rule.name,
          };
        }
        continue;
      }
    }

    // Increment counter
    bucket.count += 1;

    if (remaining - 1 < mostRestrictive.remaining) {
      mostRestrictive = {
        allowed: mostRestrictive.allowed !== false,
        remaining: remaining - 1,
        resetAt,
        strategy: rule.throttleStrategy,
        ruleId: rule.id,
        ruleName: rule.name,
      };
    }
  }

  return mostRestrictive;
}

// ─── Process queued requests when window resets ─────────────────────

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.queue.length > 0) {
      // Process queued requests
      while (bucket.queue.length > 0) {
        const queued = bucket.queue.shift();
        if (queued && now - queued.timestamp < 30000) {
          queued.resolve(true);
          bucket.count += 1;
        }
      }
    }
  }
}, 1000);

// ─── CRUD Operations ────────────────────────────────────────────────

export async function createRule(data: {
  name: string;
  scope: RateLimitScope;
  scopeId?: string;
  maxRequests: number;
  windowSeconds: number;
  burstLimit?: number;
  throttleStrategy?: ThrottleStrategy;
}): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [inserted] = await db.insert(rateLimitRules).values({
    name: data.name,
    scope: data.scope,
    scopeId: data.scopeId || null,
    maxRequests: data.maxRequests,
    windowSeconds: data.windowSeconds,
    burstLimit: data.burstLimit || null,
    throttleStrategy: data.throttleStrategy || "reject",
    isActive: true,
  });

  return inserted.insertId;
}

export async function updateRule(id: number, data: Partial<{
  name: string;
  maxRequests: number;
  windowSeconds: number;
  burstLimit: number;
  throttleStrategy: ThrottleStrategy;
  isActive: boolean;
}>): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.update(rateLimitRules).set(data).where(eq(rateLimitRules.id, id));
}

export async function deleteRule(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(rateLimitRules).where(eq(rateLimitRules.id, id));
}

export async function listRules() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(rateLimitRules).orderBy(desc(rateLimitRules.createdAt));
}

export async function getRule(id: number) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(rateLimitRules).where(eq(rateLimitRules.id, id));
  return rows[0] || null;
}

// ─── Statistics ─────────────────────────────────────────────────────

export async function getRateLimitStats() {
  const db = await getDb();
  if (!db) return { totalRules: 0, activeRules: 0, activeBuckets: buckets.size, totalQueued: 0 };

  const rules = await db.select().from(rateLimitRules);
  const activeRules = rules.filter(r => r.isActive);
  const totalQueued = [...buckets.values()].reduce((s, b) => s + b.queue.length, 0);

  return {
    totalRules: rules.length,
    activeRules: activeRules.length,
    activeBuckets: buckets.size,
    totalQueued,
  };
}

// ─── Cleanup ────────────────────────────────────────────────────────

export function clearBuckets(): void {
  buckets.clear();
}
