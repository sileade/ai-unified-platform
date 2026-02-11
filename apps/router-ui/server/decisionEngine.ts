/**
 * Decision Engine — Automated decision-making based on:
 * 1. AI Analyzer findings and recommendations
 * 2. Real-time provider health monitoring
 * 3. Historical performance patterns
 *
 * Makes and applies decisions: reroute, disable, rehabilitate, adjust priority, etc.
 */
import { invokeLLM } from "./_core/llm";
import {
  createAiDecision, updateAiDecision, getAiDecisions,
  getProviderPerformance, getLatestHealthSnapshots,
  getProvider, updateProvider, listProviders,
} from "./db";
import { logger } from "./eventLogger";
import { notifyOwner } from "./_core/notification";

type DecisionType = "reroute" | "disable" | "rehabilitate" | "adjust_priority" | "adjust_threshold" | "scale" | "alert" | "quarantine";

interface DecisionContext {
  findings?: any[];
  recommendations?: any[];
  healthSnapshots?: any[];
  providerPerformance?: any[];
  triggerEvent?: string;
}

/**
 * Process analysis results and generate decisions
 */
export async function processAnalysisResults(
  analysisId: number,
  findings: any[],
  recommendations: any[],
  context: DecisionContext = {}
): Promise<number[]> {
  const decisionIds: number[] = [];

  // Process critical findings first
  const criticalFindings = findings.filter((f: any) => f.severity === "critical" || f.severity === "high");

  for (const finding of criticalFindings) {
    const decision = await generateDecision(finding, recommendations, context);
    if (decision) {
      const result = await createAiDecision({
        analysisId,
        type: decision.type as DecisionType,
        providerId: decision.providerId ?? null,
        severity: decision.severity,
        reasoning: decision.reasoning,
        action: decision.action,
        outcome: "pending",
      });
      if (result) {
        decisionIds.push(result.id);
        logger.decisionMade(decision.type, decision.providerId, decision.reasoning);
      }
    }
  }

  // Process recommendations
  for (const rec of recommendations.filter((r: any) => r.priority === "high")) {
    const decision = await recommendationToDecision(rec);
    if (decision) {
      const result = await createAiDecision({
        analysisId,
        type: decision.type as DecisionType,
        providerId: decision.providerId ?? null,
        severity: "medium",
        reasoning: decision.reasoning,
        action: decision.action,
        outcome: "pending",
      });
      if (result) decisionIds.push(result.id);
    }
  }

  return decisionIds;
}

/**
 * Auto-evaluate provider health and make immediate decisions
 */
export async function evaluateProviderHealth(): Promise<void> {
  const providers = await listProviders();
  const performance = await getProviderPerformance();
  const healthSnapshots = await getLatestHealthSnapshots();

  for (const provider of providers) {
    const perf = performance.find(p => p.id === provider.id);
    const health = healthSnapshots.find((h: any) => h.providerId === provider.id);

    if (!perf) continue;

    // Check for critical conditions
    if (perf.avgScore < 3 && perf.totalRequests > 5) {
      // Very low quality — quarantine
      await createAndApplyDecision({
        type: "quarantine",
        providerId: provider.id,
        severity: "high",
        reasoning: `Provider "${provider.name}" has critically low average score (${perf.avgScore.toFixed(1)}/9) across ${perf.totalRequests} requests. Quarantining to prevent further low-quality responses.`,
        action: { newStatus: "inactive", previousStatus: provider.status },
      });
    } else if (health && (health as any).consecutiveFailures >= 3) {
      // Multiple consecutive failures — disable
      await createAndApplyDecision({
        type: "disable",
        providerId: provider.id,
        severity: "critical",
        reasoning: `Provider "${provider.name}" has ${(health as any).consecutiveFailures} consecutive failures. Disabling to prevent further errors.`,
        action: { newStatus: "error", previousStatus: provider.status },
      });

      // Notify owner
      await notifyOwner({
        title: `Provider "${provider.name}" disabled`,
        content: `Provider has been automatically disabled due to ${(health as any).consecutiveFailures} consecutive failures. Please check the provider configuration and API status.`,
      });
    } else if (provider.status === "error" && health && (health as any).isHealthy) {
      // Provider was in error but health check shows recovery
      await createAndApplyDecision({
        type: "rehabilitate",
        providerId: provider.id,
        severity: "medium",
        reasoning: `Provider "${provider.name}" was in error state but latest health check shows recovery. Re-enabling with reduced priority.`,
        action: { newStatus: "active", previousStatus: provider.status, newPriority: Math.max(1, provider.priority - 2) },
      });
    }
  }
}

/**
 * Apply a pending decision
 */
export async function applyDecision(decisionId: number): Promise<boolean> {
  const decisions = await getAiDecisions({ limit: 1 });
  const decision = decisions.find((d: any) => d.id === decisionId);
  if (!decision || decision.outcome !== "pending") return false;

  try {
    const action = decision.action as any;

    switch (decision.type) {
      case "disable":
      case "quarantine":
        if (decision.providerId) {
          await updateProvider(decision.providerId, { status: "inactive" });
          logger.providerFailed(decision.providerId, `Decision #${decisionId}: ${decision.type}`);
        }
        break;

      case "rehabilitate":
        if (decision.providerId) {
          await updateProvider(decision.providerId, {
            status: "active",
            ...(action?.newPriority ? { priority: action.newPriority } : {}),
          });
          logger.providerRecovered(decision.providerId);
        }
        break;

      case "adjust_priority":
        if (decision.providerId && action?.newPriority) {
          await updateProvider(decision.providerId, { priority: action.newPriority });
        }
        break;

      case "reroute":
        // Rerouting is handled by changing priorities
        if (action?.fromProviderId) {
          await updateProvider(action.fromProviderId, { priority: 1 });
        }
        if (action?.toProviderId) {
          await updateProvider(action.toProviderId, { priority: 10 });
        }
        break;

      case "alert":
        await notifyOwner({
          title: `AI Router Alert: ${decision.severity}`,
          content: decision.reasoning,
        });
        break;

      default:
        break;
    }

    await updateAiDecision(decisionId, { outcome: "applied", appliedAt: new Date() });
    logger.decisionApplied(decisionId, decision.type);
    return true;
  } catch (error: any) {
    logger.error("decision", "decision.apply_failed", `Failed to apply decision #${decisionId}: ${error.message}`);
    return false;
  }
}

/**
 * Revert a previously applied decision
 */
export async function revertDecision(decisionId: number): Promise<boolean> {
  const decisions = await getAiDecisions({ limit: 200 });
  const decision = decisions.find((d: any) => d.id === decisionId);
  if (!decision || decision.outcome !== "applied") return false;

  try {
    const action = decision.action as any;

    // Restore previous state
    if (decision.providerId && action?.previousStatus) {
      await updateProvider(decision.providerId, { status: action.previousStatus });
    }

    await updateAiDecision(decisionId, { outcome: "reverted", revertedAt: new Date() });
    logger.info("decision", "decision.reverted", `Decision #${decisionId} reverted`);
    return true;
  } catch (error: any) {
    logger.error("decision", "decision.revert_failed", `Failed to revert decision #${decisionId}: ${error.message}`);
    return false;
  }
}

// ─── Internal helpers ───────────────────────────────────────────────

async function createAndApplyDecision(params: {
  type: DecisionType;
  providerId: number;
  severity: "low" | "medium" | "high" | "critical";
  reasoning: string;
  action: any;
}): Promise<void> {
  const result = await createAiDecision({
    type: params.type,
    providerId: params.providerId,
    severity: params.severity,
    reasoning: params.reasoning,
    action: params.action,
    outcome: "pending",
  });
  if (result) {
    logger.decisionMade(params.type, params.providerId, params.reasoning);
    await applyDecision(result.id);
  }
}

async function generateDecision(finding: any, recommendations: any[], context: DecisionContext) {
  // Map finding types to decision types
  if (finding.type === "anomaly" && finding.severity === "critical") {
    return {
      type: "alert" as DecisionType,
      severity: "critical" as const,
      reasoning: `Critical anomaly detected: ${finding.title}. ${finding.description}`,
      action: { finding },
      providerId: finding.providerId,
    };
  }

  if (finding.type === "warning" && finding.description?.toLowerCase().includes("fail")) {
    return {
      type: "disable" as DecisionType,
      severity: "high" as const,
      reasoning: `Warning indicates failure pattern: ${finding.title}. ${finding.description}`,
      action: { finding },
      providerId: finding.providerId,
    };
  }

  return null;
}

function recommendationToDecision(rec: any) {
  const actionMap: Record<string, DecisionType> = {
    "disable": "disable",
    "reroute": "reroute",
    "rehabilitate": "rehabilitate",
    "adjust": "adjust_priority",
    "scale": "scale",
    "alert": "alert",
    "quarantine": "quarantine",
  };

  const actionKey = Object.keys(actionMap).find(k => rec.action?.toLowerCase().includes(k));
  if (!actionKey) return null;

  return {
    type: actionMap[actionKey],
    reasoning: `Based on recommendation: ${rec.action}. Reason: ${rec.reason}`,
    action: { recommendation: rec },
    providerId: rec.providerId,
  };
}
