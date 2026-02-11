/**
 * Recovery Manager — Detects provider failures and manages rehabilitation:
 * 1. Periodic health checks on all providers
 * 2. Tracks consecutive failures and error rates
 * 3. Quarantines failing providers
 * 4. Runs test requests to check if quarantined providers have recovered
 * 5. Gradually rehabilitates recovered providers
 */
import {
  listProviders, updateProvider, getProvider,
  createHealthSnapshot, getLatestHealthSnapshots,
  getProviderPerformance,
} from "./db";
import { testProviderConnection } from "./providerAdapter";
import { logger } from "./eventLogger";
import { evaluateProviderHealth } from "./decisionEngine";
import { notifyOwner } from "./_core/notification";

interface ProviderHealthState {
  providerId: number;
  consecutiveFailures: number;
  lastCheckTime: number;
  isRecovering: boolean;
  recoveryAttempts: number;
}

// In-memory health tracking (supplements DB snapshots)
const healthStates = new Map<number, ProviderHealthState>();

/**
 * Run health check on all providers and create snapshots
 */
export async function runHealthChecks(): Promise<void> {
  const providers = await listProviders();
  const performance = await getProviderPerformance();

  for (const provider of providers) {
    const perf = performance.find(p => p.id === provider.id);
    let state = healthStates.get(provider.id) || {
      providerId: provider.id,
      consecutiveFailures: 0,
      lastCheckTime: 0,
      isRecovering: false,
      recoveryAttempts: 0,
    };

    try {
      // Test connection
      const testResult = await testProviderConnection(provider);
      const isHealthy = testResult.success;

      if (isHealthy) {
        state.consecutiveFailures = 0;
      } else {
        state.consecutiveFailures++;
      }
      state.lastCheckTime = Date.now();

      // Calculate health metrics
      const errorRate = perf ? (perf.totalRequests > 0 ? 1 - ((perf.totalRequests - (state.consecutiveFailures)) / perf.totalRequests) : 0) : 0;
      const successRate = 1 - Math.min(errorRate, 1);

      // Determine status
      let status: "healthy" | "degraded" | "failing" | "down" | "recovering" | "quarantined" = "healthy";
      if (state.isRecovering) status = "recovering";
      else if (provider.status === "inactive" && state.consecutiveFailures > 5) status = "quarantined";
      else if (state.consecutiveFailures >= 5) status = "down";
      else if (state.consecutiveFailures >= 3) status = "failing";
      else if (state.consecutiveFailures >= 1 || (perf && perf.avgScore < 5)) status = "degraded";

      // Create health snapshot
      await createHealthSnapshot({
        providerId: provider.id,
        isHealthy,
        responseTimeMs: testResult.latencyMs || null,
        errorRate: Math.min(errorRate, 1),
        successRate: Math.max(successRate, 0),
        avgScore: perf?.avgScore || 0,
        requestsInWindow: perf?.totalRequests || 0,
        consecutiveFailures: state.consecutiveFailures,
        status,
        details: {
          testLatency: testResult.latencyMs,
          testSuccess: testResult.success,
          providerStatus: provider.status,
        },
      });

      healthStates.set(provider.id, state);

      // Log status changes
      if (status === "down" || status === "failing") {
        logger.providerFailed(provider.id, `Health check: ${state.consecutiveFailures} consecutive failures, status: ${status}`);
      }
    } catch (error: any) {
      state.consecutiveFailures++;
      state.lastCheckTime = Date.now();
      healthStates.set(provider.id, state);

      logger.providerError(provider.id, undefined, `Health check failed: ${error.message}`);

      await createHealthSnapshot({
        providerId: provider.id,
        isHealthy: false,
        errorRate: 1,
        successRate: 0,
        avgScore: perf?.avgScore || 0,
        requestsInWindow: perf?.totalRequests || 0,
        consecutiveFailures: state.consecutiveFailures,
        status: "down",
        details: { error: error.message },
      });
    }
  }

  // Run decision engine evaluation after health checks
  await evaluateProviderHealth();
}

/**
 * Attempt to recover quarantined/disabled providers
 */
export async function attemptRecovery(): Promise<{ recovered: number[]; stillDown: number[] }> {
  const providers = await listProviders();
  const disabledProviders = providers.filter(p => p.status === "inactive" || p.status === "error");
  const recovered: number[] = [];
  const stillDown: number[] = [];

  for (const provider of disabledProviders) {
    let state = healthStates.get(provider.id);
    if (!state) {
      state = { providerId: provider.id, consecutiveFailures: 0, lastCheckTime: 0, isRecovering: false, recoveryAttempts: 0 };
    }

    // Skip if too many recovery attempts
    if (state.recoveryAttempts >= 5) {
      stillDown.push(provider.id);
      continue;
    }

    logger.recoveryStarted(provider.id);
    state.isRecovering = true;
    state.recoveryAttempts++;
    healthStates.set(provider.id, state);

    try {
      // Test if provider is responsive
      const testResult = await testProviderConnection(provider);

      if (testResult.success) {
        // Provider is back — rehabilitate with reduced priority
        const newPriority = Math.max(1, provider.priority - 2);
        await updateProvider(provider.id, { status: "active", priority: newPriority });

        state.consecutiveFailures = 0;
        state.isRecovering = false;
        healthStates.set(provider.id, state);

        recovered.push(provider.id);
        logger.recoveryCompleted(provider.id, true);

        await createHealthSnapshot({
          providerId: provider.id,
          isHealthy: true,
          responseTimeMs: testResult.latencyMs,
          errorRate: 0,
          successRate: 1,
          avgScore: 0,
          requestsInWindow: 0,
          consecutiveFailures: 0,
          status: "recovering",
          details: { recoveryAttempt: state.recoveryAttempts, testLatency: testResult.latencyMs },
        });
      } else {
        state.isRecovering = false;
        healthStates.set(provider.id, state);
        stillDown.push(provider.id);
        logger.recoveryCompleted(provider.id, false);
      }
    } catch (error: any) {
      state.isRecovering = false;
      healthStates.set(provider.id, state);
      stillDown.push(provider.id);
      logger.recoveryCompleted(provider.id, false);
    }
  }

  // Notify if all providers are down
  if (stillDown.length > 0 && recovered.length === 0 && disabledProviders.length === providers.length) {
    await notifyOwner({
      title: "CRITICAL: All AI providers are down",
      content: `All ${providers.length} providers are currently disabled or in error state. No requests can be processed. Immediate attention required.`,
    });
    logger.critical("recovery", "all_providers_down", `All ${providers.length} providers are down`);
  }

  return { recovered, stillDown };
}

/**
 * Get current health state for a provider (from memory)
 */
export function getProviderHealthState(providerId: number): ProviderHealthState | null {
  return healthStates.get(providerId) || null;
}

/**
 * Get all health states
 */
export function getAllHealthStates(): ProviderHealthState[] {
  return Array.from(healthStates.values());
}

/**
 * Reset recovery attempts for a provider (manual intervention)
 */
export function resetRecoveryAttempts(providerId: number): void {
  const state = healthStates.get(providerId);
  if (state) {
    state.recoveryAttempts = 0;
    state.consecutiveFailures = 0;
    state.isRecovering = false;
    healthStates.set(providerId, state);
    logger.info("recovery", "recovery.reset", `Recovery attempts reset for provider ${providerId}`, { providerId });
  }
}
