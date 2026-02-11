import { getDb } from "./db";
import { providers, healthSnapshots } from "../drizzle/schema";
import { eq } from "drizzle-orm";
import { testProviderConnection } from "./providerAdapter";
import { dispatchWebhookEvent, emitAllProvidersFailing, emitProviderFailed, emitProviderRecovered } from "./webhookManager";
import { logger } from "./eventLogger";

let schedulerInterval: ReturnType<typeof setInterval> | null = null;
let isRunning = false;

/**
 * Run health check for all active providers.
 */
export async function runHealthChecks(): Promise<{
  checked: number;
  healthy: number;
  degraded: number;
  failing: number;
}> {
  const db = await getDb();
  if (!db) return { checked: 0, healthy: 0, degraded: 0, failing: 0 };

  const activeProviders = await db.select().from(providers).where(eq(providers.status, "active"));
  // Also check error/discovering providers
  const errorProviders = await db.select().from(providers).where(eq(providers.status, "error"));
  const allProviders = [...activeProviders, ...errorProviders];

  let healthy = 0;
  let degraded = 0;
  let failing = 0;

  for (const provider of allProviders) {
    try {
      const result = await testProviderConnection(provider);

      // Determine health status
      let status: "healthy" | "degraded" | "failing" | "down" = "healthy";
      if (!result.success) {
        status = "down";
        failing++;
      } else if (result.latencyMs > provider.timeoutMs * 0.7) {
        status = "degraded";
        degraded++;
      } else {
        healthy++;
      }

      // Get previous snapshot for comparison
      const prevSnapshots = await db.select()
        .from(healthSnapshots)
        .where(eq(healthSnapshots.providerId, provider.id))
        .orderBy(healthSnapshots.createdAt)
        .limit(1);
      const prevStatus = prevSnapshots[0]?.status;

      // Save health snapshot
      await db.insert(healthSnapshots).values({
        providerId: provider.id,
        isHealthy: result.success,
        responseTimeMs: result.latencyMs,
        errorRate: result.success ? 0 : 1,
        successRate: result.success ? 1 : 0,
        avgScore: provider.avgScore,
        requestsInWindow: 0,
        consecutiveFailures: result.success ? 0 : (prevSnapshots[0]?.consecutiveFailures || 0) + 1,
        status,
      });

      // Update provider lastHealthCheck
      await db.update(providers)
        .set({ lastHealthCheck: new Date() })
        .where(eq(providers.id, provider.id));

      // Emit events for status changes
      if (!result.success && prevStatus !== "down" && prevStatus !== "failing") {
        await emitProviderFailed(provider.name, result.error || "Connection failed");
        await logger.error("health-scheduler", "provider.health_check_failed", `Health check failed for ${provider.name}: ${result.error || "Unknown error"}`, { providerId: provider.id });
      } else if (result.success && (prevStatus === "down" || prevStatus === "failing")) {
        await emitProviderRecovered(provider.name);
        await logger.info("health-scheduler", "provider.recovered", `Provider ${provider.name} recovered after health check`, { providerId: provider.id });
      }
    } catch (error) {
      failing++;
      await logger.error("health-scheduler", "health_check.error", `Health check error for ${provider.name}: ${String(error)}`, { providerId: provider.id });
    }
  }

  // If all providers are failing, emit critical alert
  if (allProviders.length > 0 && failing === allProviders.length) {
    await emitAllProvidersFailing();
  }

  await logger.info("health-scheduler", "health_check.completed", `Health check completed: ${healthy} healthy, ${degraded} degraded, ${failing} failing out of ${allProviders.length} providers`);

  return { checked: allProviders.length, healthy, degraded, failing };
}

/**
 * Start periodic health checks.
 */
export function startHealthScheduler(intervalMinutes: number = 5): void {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
  }
  isRunning = true;
  schedulerInterval = setInterval(async () => {
    if (!isRunning) return;
    try {
      await runHealthChecks();
    } catch (error) {
      console.error("[HealthScheduler] Error:", error);
    }
  }, intervalMinutes * 60 * 1000);

  console.log(`[HealthScheduler] Started with ${intervalMinutes}min interval`);
}

/**
 * Stop periodic health checks.
 */
export function stopHealthScheduler(): void {
  isRunning = false;
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
  console.log("[HealthScheduler] Stopped");
}

export function isSchedulerRunning(): boolean {
  return isRunning;
}
