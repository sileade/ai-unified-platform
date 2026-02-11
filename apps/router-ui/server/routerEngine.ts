import {
  createRequest, updateRequest, createResponse, updateResponse,
  getActiveProviders, getProvider, updateProviderStats,
  addTrainingEntry, getActiveRoutingRules, getAgent, incrementAgentRuns,
} from "./db";
import { callProvider } from "./providerAdapter";
import { evaluateResponse } from "./qualityEvaluator";
import { notifyOwner } from "./_core/notification";
import type { Provider } from "../drizzle/schema";

export interface RouteOptions {
  prompt: string;
  systemPrompt?: string;
  mode: "single" | "parallel" | "agent";
  userId?: number;
  agentId?: number;
  providerId?: number;        // force specific provider
  providerIds?: number[];     // for parallel mode
  minScore?: number;
  maxRetries?: number;
}

export interface RouteResult {
  requestId: number;
  bestResponse: {
    content: string;
    score: number;
    reason: string;
    providerId: number;
    providerName: string;
    latencyMs: number;
    retryNumber: number;
  } | null;
  allResponses: Array<{
    providerId: number;
    providerName: string;
    content: string;
    score: number;
    reason: string;
    latencyMs: number;
    status: string;
  }>;
  status: "completed" | "failed";
  totalRetries: number;
}

/**
 * Main routing function — distributes requests, evaluates quality, retries if needed.
 */
export async function routeRequest(options: RouteOptions): Promise<RouteResult> {
  const minScore = options.minScore ?? 7;
  const maxRetries = options.maxRetries ?? 3;

  // Create the request record
  const { id: requestId } = await createRequest({
    prompt: options.prompt,
    systemPrompt: options.systemPrompt,
    mode: options.mode,
    status: "processing",
    userId: options.userId,
    agentId: options.agentId,
    minScore,
    maxRetries,
  });

  try {
    let result: RouteResult;

    switch (options.mode) {
      case "parallel":
        result = await handleParallel(requestId, options, minScore, maxRetries);
        break;
      case "agent":
        result = await handleAgent(requestId, options, minScore, maxRetries);
        break;
      default:
        result = await handleSingle(requestId, options, minScore, maxRetries);
    }

    // Update request with final result
    await updateRequest(requestId, {
      status: result.status,
      finalScore: result.bestResponse?.score ?? null,
      selectedProviderId: result.bestResponse?.providerId ?? null,
      totalRetries: result.totalRetries,
      completedAt: new Date(),
    });

    // Check if all providers failed — notify owner
    if (result.status === "failed") {
      await notifyOwner({
        title: "AI Router: All providers failed",
        content: `Request #${requestId} failed after ${result.totalRetries} retries. Prompt: "${options.prompt.substring(0, 200)}..."`,
      }).catch(() => {});
    }

    return result;
  } catch (error) {
    await updateRequest(requestId, { status: "failed", completedAt: new Date() });
    throw error;
  }
}

/**
 * Single mode — pick best provider, send request, evaluate, retry if needed.
 */
async function handleSingle(
  requestId: number,
  options: RouteOptions,
  minScore: number,
  maxRetries: number
): Promise<RouteResult> {
  const provider = options.providerId
    ? await getProvider(options.providerId)
    : await selectBestProvider(options.prompt);

  if (!provider) {
    return { requestId, bestResponse: null, allResponses: [], status: "failed", totalRetries: 0 };
  }

  return await processWithRetries(requestId, [provider], options, minScore, maxRetries);
}

/**
 * Parallel mode — send to multiple providers simultaneously, pick best result.
 */
async function handleParallel(
  requestId: number,
  options: RouteOptions,
  minScore: number,
  maxRetries: number
): Promise<RouteResult> {
  let targetProviders: Provider[];

  if (options.providerIds && options.providerIds.length > 0) {
    const providerPromises = options.providerIds.map(id => getProvider(id));
    const results = await Promise.all(providerPromises);
    targetProviders = results.filter((p): p is Provider => p !== undefined);
  } else {
    targetProviders = await getActiveProviders();
  }

  if (targetProviders.length === 0) {
    return { requestId, bestResponse: null, allResponses: [], status: "failed", totalRetries: 0 };
  }

  return await processWithRetries(requestId, targetProviders, options, minScore, maxRetries);
}

/**
 * Agent mode — use agent's system prompt and provider configuration.
 */
async function handleAgent(
  requestId: number,
  options: RouteOptions,
  minScore: number,
  maxRetries: number
): Promise<RouteResult> {
  if (!options.agentId) {
    return { requestId, bestResponse: null, allResponses: [], status: "failed", totalRetries: 0 };
  }

  const agent = await getAgent(options.agentId);
  if (!agent) {
    return { requestId, bestResponse: null, allResponses: [], status: "failed", totalRetries: 0 };
  }

  // Use agent's system prompt
  const agentOptions = {
    ...options,
    systemPrompt: agent.systemPrompt,
    minScore: agent.minScore,
    maxRetries: agent.maxRetries,
  };

  // Get agent's providers or fall back to all active
  let targetProviders: Provider[];
  const agentProviderIds = agent.providerIds as number[] | null;
  if (agentProviderIds && agentProviderIds.length > 0) {
    const providerPromises = agentProviderIds.map(id => getProvider(id));
    const results = await Promise.all(providerPromises);
    targetProviders = results.filter((p): p is Provider => p !== undefined);
  } else {
    targetProviders = await getActiveProviders();
  }

  if (targetProviders.length === 0) {
    return { requestId, bestResponse: null, allResponses: [], status: "failed", totalRetries: 0 };
  }

  const result = await processWithRetries(requestId, targetProviders, agentOptions, agent.minScore, agent.maxRetries);

  // Update agent stats
  if (result.bestResponse) {
    await incrementAgentRuns(options.agentId, result.bestResponse.score);
  }

  return result;
}

/**
 * Core processing loop with quality evaluation and retries.
 * Sends to all providers in parallel, evaluates each, retries if none meet minScore.
 */
async function processWithRetries(
  requestId: number,
  targetProviders: Provider[],
  options: RouteOptions,
  minScore: number,
  maxRetries: number
): Promise<RouteResult> {
  const allResponses: RouteResult["allResponses"] = [];
  let bestResponse: RouteResult["bestResponse"] = null;
  let totalRetries = 0;

  for (let retry = 0; retry <= maxRetries; retry++) {
    // Send to all target providers in parallel
    const providerResults = await Promise.allSettled(
      targetProviders.map(async (provider) => {
        const providerResponse = await callProvider(
          provider,
          options.prompt,
          options.systemPrompt
        );

        // Save response to DB
        const { id: responseId } = await createResponse({
          requestId,
          providerId: provider.id,
          content: providerResponse.content,
          latencyMs: providerResponse.latencyMs,
          promptTokens: providerResponse.promptTokens,
          completionTokens: providerResponse.completionTokens,
          totalTokens: providerResponse.totalTokens,
          retryNumber: retry,
          status: providerResponse.error ? "error" : "success",
          errorMessage: providerResponse.error || null,
        });

        if (providerResponse.error) {
          return {
            providerId: provider.id,
            providerName: provider.name,
            content: "",
            score: 0,
            reason: providerResponse.error,
            latencyMs: providerResponse.latencyMs,
            status: "error",
            responseId,
          };
        }

        // Evaluate quality
        const evaluation = await evaluateResponse(
          options.prompt,
          providerResponse.content,
          minScore
        );

        // Update response with score
        await updateResponse(responseId, {
          score: evaluation.score,
          evaluationReason: evaluation.reason,
          status: evaluation.isAcceptable ? "success" : "rejected",
        });

        // Update provider stats
        await updateProviderStats(
          provider.id,
          evaluation.score,
          providerResponse.latencyMs,
          providerResponse.totalTokens
        );

        // Add to training box
        await addTrainingEntry({
          providerId: provider.id,
          requestId,
          responseId,
          prompt: options.prompt,
          response: providerResponse.content,
          score: evaluation.score,
          isUseful: evaluation.isAcceptable,
        });

        return {
          providerId: provider.id,
          providerName: provider.name,
          content: providerResponse.content,
          score: evaluation.score,
          reason: evaluation.reason,
          latencyMs: providerResponse.latencyMs,
          status: evaluation.isAcceptable ? "success" : "rejected",
          responseId,
        };
      })
    );

    // Collect results
    for (const result of providerResults) {
      if (result.status === "fulfilled") {
        allResponses.push(result.value);

        // Track best response
        if (
          result.value.score > (bestResponse?.score ?? -1) &&
          result.value.status !== "error"
        ) {
          bestResponse = {
            content: result.value.content,
            score: result.value.score,
            reason: result.value.reason,
            providerId: result.value.providerId,
            providerName: result.value.providerName,
            latencyMs: result.value.latencyMs,
            retryNumber: retry,
          };
        }
      }
    }

    // Check if we have an acceptable response
    if (bestResponse && bestResponse.score >= minScore) {
      return {
        requestId,
        bestResponse,
        allResponses,
        status: "completed",
        totalRetries: retry,
      };
    }

    totalRetries = retry;
  }

  // Return best available even if below threshold
  return {
    requestId,
    bestResponse,
    allResponses,
    status: bestResponse ? "completed" : "failed",
    totalRetries,
  };
}

/**
 * Select the best provider based on routing rules and historical performance.
 */
async function selectBestProvider(prompt: string): Promise<Provider | undefined> {
  // Check routing rules first
  const rules = await getActiveRoutingRules();
  for (const rule of rules) {
    if (rule.pattern) {
      try {
        const regex = new RegExp(rule.pattern, "i");
        if (regex.test(prompt)) {
          if (rule.preferredProviderId) {
            const provider = await getProvider(rule.preferredProviderId);
            if (provider && provider.status === "active") return provider;
          }
          if (rule.fallbackProviderId) {
            const provider = await getProvider(rule.fallbackProviderId);
            if (provider && provider.status === "active") return provider;
          }
        }
      } catch {
        // Invalid regex, skip rule
      }
    }
  }

  // Fall back to best performing active provider
  const activeProviders = await getActiveProviders();
  if (activeProviders.length === 0) return undefined;

  // Sort by weighted score: avgScore * 0.7 + (1 - normalized latency) * 0.3
  const maxLatency = Math.max(...activeProviders.map(p => p.avgLatency || 1));
  const scored = activeProviders.map(p => ({
    provider: p,
    weightedScore: (p.avgScore || 5) * 0.7 + (1 - (p.avgLatency || 0) / (maxLatency || 1)) * 0.3 * 9,
  }));
  scored.sort((a, b) => b.weightedScore - a.weightedScore);

  return scored[0].provider;
}
