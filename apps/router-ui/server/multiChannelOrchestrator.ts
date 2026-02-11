/**
 * Multi-Channel Orchestrator — Parallel Multi-Model Execution Engine
 *
 * Sends requests to ALL connected AI models simultaneously through the Event Bus,
 * collects responses in real-time, and uses AI to select/merge the best results.
 *
 * MODES:
 *
 * 1. RACE MODE
 *    - Fan-out to all providers simultaneously
 *    - Return the FIRST response that meets quality threshold
 *    - Cancel remaining requests (best latency)
 *
 * 2. CONSENSUS MODE
 *    - Fan-out to all providers simultaneously
 *    - Wait for all (or N) responses
 *    - AI selects the best response based on quality
 *
 * 3. MERGE MODE
 *    - Fan-out to all providers simultaneously
 *    - Wait for all (or N) responses
 *    - AI merges all responses into one superior answer
 *
 * 4. SPECIALIST MODE
 *    - AI classifies the task into sub-tasks
 *    - Routes each sub-task to the best specialist provider
 *    - AI merges specialist outputs into final answer
 *
 * 5. VALIDATION MODE
 *    - Send to primary provider
 *    - Fan-out response to N validators
 *    - AI aggregates validation verdicts
 *
 * 6. PIPELINE MODE
 *    - Chain providers sequentially: Provider A → Provider B → Provider C
 *    - Each provider refines the previous output
 *    - Event Bus streams data between pipeline stages
 *
 * All modes leverage the Event Bus for:
 * - Non-blocking parallel communication
 * - Real-time response streaming
 * - Backpressure handling
 * - Automatic timeout and error recovery
 */
import { invokeLLM } from "./_core/llm";
import { logger } from "./eventLogger";
import {
  bus, publish, subscribe, unsubscribe, fanOut, fanIn,
  CHANNELS, EVENTS,
  type BusMessage, type EventPriority,
} from "./eventBus";

// ─── Types ─────────────────────────────────────────────────────────

export type OrchestrationMode = "race" | "consensus" | "merge" | "specialist" | "validation" | "pipeline";

export interface OrchestrationRequest {
  prompt: string;
  mode: OrchestrationMode;
  providerIds?: number[];          // specific providers (null = all available)
  minResponses?: number;           // min responses before aggregation (default: all)
  timeoutMs?: number;              // max wait time (default: 30000)
  minQuality?: number;             // min quality threshold for race mode (default: 6)
  maxCost?: number;                // max total cost for all providers
  context?: string;                // additional context for AI merger
  pipelineStages?: PipelineStage[]; // for pipeline mode
  userId?: number;
  metadata?: Record<string, any>;
}

export interface PipelineStage {
  providerId: number;
  instruction: string;             // what this stage should do
  maxTokens?: number;
}

export interface ProviderResponse {
  providerId: number;
  providerName: string;
  content: string;
  latencyMs: number;
  tokensUsed: number;
  estimatedCost: number;
  quality?: number;                // 0-9 if evaluated
  error?: string;
  receivedAt: number;
}

export interface OrchestrationResult {
  orchestrationId: string;
  mode: OrchestrationMode;
  finalContent: string;
  selectedProviderId?: number;     // for race/consensus
  providerResponses: ProviderResponse[];
  totalProviders: number;
  respondedProviders: number;
  failedProviders: number;
  totalLatencyMs: number;
  fastestLatencyMs: number;
  totalCost: number;
  aiReasoning?: string;            // why AI chose/merged this way
  qualityScore?: number;
  timestamp: Date;
}

// ─── Configuration ─────────────────────────────────────────────────

export interface OrchestratorConfig {
  enabled: boolean;
  defaultMode: OrchestrationMode;
  defaultTimeoutMs: number;
  defaultMinQuality: number;
  maxParallelProviders: number;    // max providers to fan-out to (default: 20)
  enableAiMerging: boolean;        // use AI to merge responses
  enableAiSelection: boolean;      // use AI to select best response
  enableQualityEval: boolean;      // evaluate quality of each response
  costTrackingEnabled: boolean;
  maxTotalCostPerRequest: number;  // max cost across all providers (default: 1.0)
}

const DEFAULT_CONFIG: OrchestratorConfig = {
  enabled: true,
  defaultMode: "consensus",
  defaultTimeoutMs: 30000,
  defaultMinQuality: 6,
  maxParallelProviders: 20,
  enableAiMerging: true,
  enableAiSelection: true,
  enableQualityEval: true,
  costTrackingEnabled: true,
  maxTotalCostPerRequest: 1.0,
};

// ─── State ─────────────────────────────────────────────────────────

let config = { ...DEFAULT_CONFIG };

// Active orchestrations
const activeOrchestrations: Map<string, {
  request: OrchestrationRequest;
  responses: ProviderResponse[];
  startTime: number;
  status: "running" | "aggregating" | "completed" | "failed";
}> = new Map();

// History
const orchestrationHistory: OrchestrationResult[] = [];

// Connected provider registry (updated by Discovery/Load Distributor)
const availableProviders: Map<number, {
  id: number;
  name: string;
  type: string;
  endpoint: string;
  isHealthy: boolean;
  channel: string;
}> = new Map();

// ─── Provider Registry ─────────────────────────────────────────────

export function registerProvider(id: number, name: string, type: string, endpoint: string): void {
  const channel = CHANNELS.PROVIDER(name.toLowerCase().replace(/\s+/g, "_"));
  availableProviders.set(id, { id, name, type, endpoint, isHealthy: true, channel });
}

export function unregisterProvider(id: number): void {
  availableProviders.delete(id);
}

export function setProviderHealth(id: number, healthy: boolean): void {
  const p = availableProviders.get(id);
  if (p) p.isHealthy = healthy;
}

// ─── Core Orchestration ────────────────────────────────────────────

/**
 * Main orchestration entry point.
 * Sends request to multiple AI models simultaneously and aggregates results.
 */
export async function orchestrate(request: OrchestrationRequest): Promise<OrchestrationResult> {
  const orchId = `orch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const startTime = Date.now();
  const mode = request.mode || config.defaultMode;
  const timeout = request.timeoutMs || config.defaultTimeoutMs;

  // Track active orchestration
  activeOrchestrations.set(orchId, {
    request,
    responses: [],
    startTime,
    status: "running",
  });

  try {
    // Get target providers
    const providers = getTargetProviders(request);
    if (providers.length === 0) {
      throw new Error("No available providers for orchestration");
    }

    logger.info("orchestrator", "started",
      `Orchestration ${orchId} started: mode=${mode}, providers=${providers.length}, timeout=${timeout}ms`);

    let result: OrchestrationResult;

    switch (mode) {
      case "race":
        result = await executeRace(orchId, request, providers, timeout);
        break;
      case "consensus":
        result = await executeConsensus(orchId, request, providers, timeout);
        break;
      case "merge":
        result = await executeMerge(orchId, request, providers, timeout);
        break;
      case "specialist":
        result = await executeSpecialist(orchId, request, providers, timeout);
        break;
      case "validation":
        result = await executeValidation(orchId, request, providers, timeout);
        break;
      case "pipeline":
        result = await executePipeline(orchId, request, timeout);
        break;
      default:
        result = await executeConsensus(orchId, request, providers, timeout);
    }

    // Update tracking
    const orch = activeOrchestrations.get(orchId);
    if (orch) orch.status = "completed";

    // Save to history
    orchestrationHistory.push(result);
    if (orchestrationHistory.length > 500) orchestrationHistory.splice(0, 250);

    logger.info("orchestrator", "completed",
      `Orchestration ${orchId} completed: mode=${mode}, responses=${result.respondedProviders}/${result.totalProviders}, latency=${result.totalLatencyMs}ms`);

    return result;

  } catch (error) {
    const orch = activeOrchestrations.get(orchId);
    if (orch) orch.status = "failed";

    logger.error("orchestrator", "failed", `Orchestration ${orchId} failed: ${error}`);
    throw error;
  } finally {
    // Clean up after a delay
    setTimeout(() => activeOrchestrations.delete(orchId), 60000);
  }
}

// ─── Mode Implementations ──────────────────────────────────────────

/**
 * RACE MODE: First good response wins.
 */
async function executeRace(
  orchId: string,
  request: OrchestrationRequest,
  providers: typeof availableProviders extends Map<any, infer V> ? V[] : never[],
  timeout: number,
): Promise<OrchestrationResult> {
  const startTime = Date.now();
  const minQuality = request.minQuality || config.defaultMinQuality;
  const responses: ProviderResponse[] = [];
  const correlationId = `race_${orchId}`;

  return new Promise((resolve) => {
    let resolved = false;

    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        unsubscribe(subId);
        // Return best response we have, or error
        const best = responses.sort((a, b) => (b.quality || 0) - (a.quality || 0))[0];
        resolve(buildResult(orchId, "race", request, responses, providers.length, startTime, best?.content || "Timeout: no responses received"));
      }
    }, timeout);

    // Subscribe to response channel
    const subId = subscribe(CHANNELS.ORCH_RESPONSE, async (msg: BusMessage<ProviderResponse>) => {
      if (msg.correlationId !== correlationId) return;

      const resp = msg.payload;
      responses.push(resp);

      // Check if response meets quality threshold
      if (!resp.error && (resp.quality === undefined || resp.quality >= minQuality)) {
        if (!resolved) {
          resolved = true;
          clearTimeout(timer);
          unsubscribe(subId);
          resolve(buildResult(orchId, "race", request, responses, providers.length, startTime, resp.content, resp.providerId));
        }
      }
    }, { module: "orchestrator-race", priority: "high" });

    // Fan-out to all providers
    for (const provider of providers) {
      sendToProvider(provider, request.prompt, correlationId, orchId);
    }
  });
}

/**
 * CONSENSUS MODE: AI picks the best from all responses.
 */
async function executeConsensus(
  orchId: string,
  request: OrchestrationRequest,
  providers: typeof availableProviders extends Map<any, infer V> ? V[] : never[],
  timeout: number,
): Promise<OrchestrationResult> {
  const startTime = Date.now();
  const minResponses = request.minResponses || Math.max(1, Math.ceil(providers.length * 0.6));
  const correlationId = `consensus_${orchId}`;

  // Collect responses via Event Bus
  const responses = await collectResponses(correlationId, providers, request.prompt, timeout, minResponses);

  // AI selects the best
  let finalContent = "";
  let selectedProviderId: number | undefined;
  let reasoning = "";

  if (responses.length === 1) {
    finalContent = responses[0].content;
    selectedProviderId = responses[0].providerId;
    reasoning = "Only one response received";
  } else if (responses.length > 1 && config.enableAiSelection) {
    const selection = await aiSelectBest(request.prompt, responses, request.context);
    finalContent = selection.content;
    selectedProviderId = selection.providerId;
    reasoning = selection.reasoning;
  } else if (responses.length > 0) {
    // Fallback: pick highest quality
    const best = responses.sort((a, b) => (b.quality || 0) - (a.quality || 0))[0];
    finalContent = best.content;
    selectedProviderId = best.providerId;
    reasoning = "Selected by highest quality score (AI selection disabled)";
  }

  return buildResult(orchId, "consensus", request, responses, providers.length, startTime, finalContent, selectedProviderId, reasoning);
}

/**
 * MERGE MODE: AI combines all responses into one superior answer.
 */
async function executeMerge(
  orchId: string,
  request: OrchestrationRequest,
  providers: typeof availableProviders extends Map<any, infer V> ? V[] : never[],
  timeout: number,
): Promise<OrchestrationResult> {
  const startTime = Date.now();
  const minResponses = request.minResponses || Math.max(2, Math.ceil(providers.length * 0.5));
  const correlationId = `merge_${orchId}`;

  const responses = await collectResponses(correlationId, providers, request.prompt, timeout, minResponses);

  let finalContent = "";
  let reasoning = "";

  if (responses.length === 1) {
    finalContent = responses[0].content;
    reasoning = "Only one response — no merge needed";
  } else if (responses.length > 1 && config.enableAiMerging) {
    const merged = await aiMergeResponses(request.prompt, responses, request.context);
    finalContent = merged.content;
    reasoning = merged.reasoning;
  } else if (responses.length > 0) {
    finalContent = responses.sort((a, b) => (b.quality || 0) - (a.quality || 0))[0].content;
    reasoning = "Merge disabled, returning best response";
  }

  return buildResult(orchId, "merge", request, responses, providers.length, startTime, finalContent, undefined, reasoning);
}

/**
 * SPECIALIST MODE: AI splits task, routes sub-tasks to specialists.
 */
async function executeSpecialist(
  orchId: string,
  request: OrchestrationRequest,
  providers: typeof availableProviders extends Map<any, infer V> ? V[] : never[],
  timeout: number,
): Promise<OrchestrationResult> {
  const startTime = Date.now();

  // Step 1: AI decomposes the task into sub-tasks
  const subtasks = await aiDecomposeTask(request.prompt, providers);

  // Step 2: Send each sub-task to its specialist provider via Event Bus
  const responses: ProviderResponse[] = [];
  const subtaskPromises = subtasks.map(async (subtask) => {
    const provider = providers.find(p => p.id === subtask.providerId) || providers[0];
    const correlationId = `specialist_${orchId}_${subtask.providerId}`;

    const subResponses = await collectResponses(
      correlationId, [provider], subtask.prompt, timeout, 1
    );

    if (subResponses.length > 0) {
      responses.push({
        ...subResponses[0],
        content: `[${subtask.role}]: ${subResponses[0].content}`,
      });
    }
  });

  await Promise.allSettled(subtaskPromises);

  // Step 3: AI merges specialist outputs
  let finalContent = "";
  let reasoning = "";

  if (responses.length > 0 && config.enableAiMerging) {
    const merged = await aiMergeResponses(
      request.prompt,
      responses,
      "These are specialist responses for different aspects of the task. Merge them into a cohesive final answer."
    );
    finalContent = merged.content;
    reasoning = `Decomposed into ${subtasks.length} sub-tasks, ${responses.length} specialists responded. ${merged.reasoning}`;
  } else if (responses.length > 0) {
    finalContent = responses.map(r => r.content).join("\n\n");
    reasoning = "Specialist outputs concatenated (AI merge disabled)";
  }

  return buildResult(orchId, "specialist", request, responses, providers.length, startTime, finalContent, undefined, reasoning);
}

/**
 * VALIDATION MODE: Primary response validated by multiple models.
 */
async function executeValidation(
  orchId: string,
  request: OrchestrationRequest,
  providers: typeof availableProviders extends Map<any, infer V> ? V[] : never[],
  timeout: number,
): Promise<OrchestrationResult> {
  const startTime = Date.now();

  // Step 1: Get primary response from first provider
  const primaryProvider = providers[0];
  const primaryCorrelation = `validation_primary_${orchId}`;
  const primaryResponses = await collectResponses(primaryCorrelation, [primaryProvider], request.prompt, timeout, 1);

  if (primaryResponses.length === 0) {
    return buildResult(orchId, "validation", request, [], providers.length, startTime, "Primary provider failed to respond");
  }

  const primaryResponse = primaryResponses[0];
  const validators = providers.slice(1, Math.min(providers.length, 5)); // up to 4 validators

  // Step 2: Fan-out to validators
  const validationPrompt = `VALIDATE THIS RESPONSE.

Original question: ${request.prompt.slice(0, 500)}

Response to validate:
${primaryResponse.content.slice(0, 2000)}

Rate accuracy 0-9, list any errors or improvements. Return JSON:
{"score": number, "issues": string[], "improvements": string[], "verdict": "valid"|"partially_valid"|"invalid"}`;

  const validationCorrelation = `validation_check_${orchId}`;
  const validationResponses = await collectResponses(
    validationCorrelation, validators, validationPrompt, timeout, Math.max(1, Math.ceil(validators.length * 0.5))
  );

  // Step 3: Aggregate validation results
  const allResponses = [primaryResponse, ...validationResponses];
  let reasoning = `Primary: ${primaryProvider.name}. Validators: ${validationResponses.length}/${validators.length} responded.`;

  // If validators found issues, AI can refine
  const hasIssues = validationResponses.some(r => r.content.includes('"invalid"') || r.content.includes('"partially_valid"'));

  let finalContent = primaryResponse.content;
  if (hasIssues && config.enableAiMerging) {
    const refined = await aiMergeResponses(
      request.prompt,
      allResponses,
      "The first response is the primary answer. Subsequent responses are validation results. Refine the primary answer based on validator feedback."
    );
    finalContent = refined.content;
    reasoning += ` Issues found, AI refined. ${refined.reasoning}`;
  } else {
    reasoning += " All validators approved.";
  }

  return buildResult(orchId, "validation", request, allResponses, providers.length, startTime, finalContent, primaryProvider.id, reasoning);
}

/**
 * PIPELINE MODE: Sequential chain of providers, each refining the output.
 */
async function executePipeline(
  orchId: string,
  request: OrchestrationRequest,
  timeout: number,
): Promise<OrchestrationResult> {
  const startTime = Date.now();
  const stages = request.pipelineStages || [];
  const responses: ProviderResponse[] = [];

  if (stages.length === 0) {
    return buildResult(orchId, "pipeline", request, [], 0, startTime, "No pipeline stages defined");
  }

  let currentInput = request.prompt;

  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i];
    const provider = availableProviders.get(stage.providerId);
    if (!provider || !provider.isHealthy) continue;

    const stagePrompt = `${stage.instruction}\n\nInput:\n${currentInput}`;
    const correlationId = `pipeline_${orchId}_stage${i}`;

    const stageResponses = await collectResponses(
      correlationId, [provider], stagePrompt,
      Math.max(5000, timeout / stages.length), 1
    );

    if (stageResponses.length > 0) {
      responses.push({
        ...stageResponses[0],
        content: `[Stage ${i + 1}: ${stage.instruction.slice(0, 50)}]: ${stageResponses[0].content}`,
      });
      currentInput = stageResponses[0].content; // feed to next stage

      // Publish stage completion to Event Bus
      publish(CHANNELS.ORCH_RESPONSE, EVENTS.ORCH_RESPONSE_IN, {
        orchestrationId: orchId,
        stage: i + 1,
        providerId: provider.id,
        content: stageResponses[0].content,
      }, { source: "orchestrator-pipeline", correlationId: orchId });
    }
  }

  const reasoning = `Pipeline: ${stages.length} stages, ${responses.length} completed successfully`;
  return buildResult(orchId, "pipeline", request, responses, stages.length, startTime, currentInput, undefined, reasoning);
}

// ─── Response Collection via Event Bus ─────────────────────────────

async function collectResponses(
  correlationId: string,
  providers: Array<{ id: number; name: string; type: string; endpoint: string; isHealthy: boolean; channel: string }>,
  prompt: string,
  timeout: number,
  minResponses: number,
): Promise<ProviderResponse[]> {
  const responses: ProviderResponse[] = [];

  return new Promise((resolve) => {
    let resolved = false;

    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        unsubscribe(subId);
        resolve(responses);
      }
    }, timeout);

    const subId = subscribe(CHANNELS.ORCH_RESPONSE, async (msg: BusMessage<ProviderResponse>) => {
      if (msg.correlationId !== correlationId) return;

      responses.push(msg.payload);

      if (responses.length >= minResponses && !resolved) {
        // Wait a short grace period for additional responses
        setTimeout(() => {
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            unsubscribe(subId);
            resolve(responses);
          }
        }, Math.min(2000, timeout * 0.1)); // 10% of timeout or 2s grace
      }
    }, { module: "orchestrator-collector" });

    // Send to all providers via Event Bus
    for (const provider of providers) {
      sendToProvider(provider, prompt, correlationId, correlationId);
    }
  });
}

/**
 * Send a request to a provider through the Event Bus.
 * The provider adapter subscribes to its channel and processes requests.
 */
function sendToProvider(
  provider: { id: number; name: string; type: string; endpoint: string; channel: string },
  prompt: string,
  correlationId: string,
  orchId: string,
): void {
  publish(provider.channel, EVENTS.REQUEST_RECEIVED, {
    prompt,
    providerId: provider.id,
    providerName: provider.name,
    orchId,
  }, {
    priority: "high",
    source: "orchestrator",
    correlationId,
    replyTo: CHANNELS.ORCH_RESPONSE,
  });
}

// ─── AI Functions ──────────────────────────────────────────────────

async function aiSelectBest(
  prompt: string,
  responses: ProviderResponse[],
  context?: string,
): Promise<{ content: string; providerId: number; reasoning: string }> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are a Response Quality Judge. Multiple AI providers answered the same question. Select the BEST response.
Consider: accuracy, completeness, clarity, relevance, helpfulness.
Return JSON:
- "selectedIndex": number (0-based index of best response)
- "reasoning": string (why this response is best)
- "qualityScores": number[] (0-9 score for each response)`,
        },
        {
          role: "user",
          content: `ORIGINAL PROMPT: ${prompt.slice(0, 500)}
${context ? `CONTEXT: ${context}\n` : ""}
RESPONSES:
${responses.map((r, i) => `--- Response ${i} (${r.providerName}, ${r.latencyMs}ms) ---\n${r.content.slice(0, 1500)}`).join("\n\n")}`,
        },
      ],
    });

    const content = result.choices[0]?.message?.content;
    if (content) {
      // Try to parse JSON from response
      const jsonMatch = (content as string).match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const idx = Math.min(parsed.selectedIndex || 0, responses.length - 1);
        return {
          content: responses[idx].content,
          providerId: responses[idx].providerId,
          reasoning: parsed.reasoning || "AI selected best response",
        };
      }
    }
  } catch { /* fallback below */ }

  // Fallback: highest quality or first
  const best = responses.sort((a, b) => (b.quality || 0) - (a.quality || 0))[0];
  return { content: best.content, providerId: best.providerId, reasoning: "Fallback: selected by quality score" };
}

async function aiMergeResponses(
  prompt: string,
  responses: ProviderResponse[],
  context?: string,
): Promise<{ content: string; reasoning: string }> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are a Response Synthesis Engine. Multiple AI providers answered the same question.
Your job: merge ALL responses into ONE superior, comprehensive answer.
- Take the best parts from each response
- Resolve any contradictions (prefer the most accurate version)
- Ensure the final answer is complete, well-structured, and coherent
- Do NOT mention that multiple providers were used
${context ? `Additional context: ${context}` : ""}

Return JSON:
- "mergedContent": string (the final merged answer)
- "reasoning": string (how you merged and what you took from each)`,
        },
        {
          role: "user",
          content: `ORIGINAL PROMPT: ${prompt.slice(0, 500)}

RESPONSES TO MERGE:
${responses.map((r, i) => `--- Response ${i} (${r.providerName}) ---\n${r.content.slice(0, 2000)}`).join("\n\n")}`,
        },
      ],
    });

    const content = result.choices[0]?.message?.content;
    if (content) {
      const jsonMatch = (content as string).match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          content: parsed.mergedContent || content as string,
          reasoning: parsed.reasoning || "AI merged responses",
        };
      }
      return { content: content as string, reasoning: "AI merge (raw output)" };
    }
  } catch { /* fallback below */ }

  return {
    content: responses.sort((a, b) => (b.quality || 0) - (a.quality || 0))[0]?.content || "",
    reasoning: "Merge failed, returning best single response",
  };
}

async function aiDecomposeTask(
  prompt: string,
  providers: Array<{ id: number; name: string; type: string }>,
): Promise<Array<{ providerId: number; prompt: string; role: string }>> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are a Task Decomposition Engine. Break the user's request into specialized sub-tasks and assign each to the most suitable AI provider.

Available providers:
${providers.map(p => `- ID ${p.id}: ${p.name} (${p.type})`).join("\n")}

Return JSON array:
[{ "providerId": number, "prompt": "specific sub-task prompt", "role": "specialist role name" }]

Rules:
- Each sub-task should be self-contained
- Assign based on provider strengths (code models for code, creative for writing, etc.)
- 2-5 sub-tasks maximum
- If task can't be decomposed, return single task assigned to best provider`,
        },
        { role: "user", content: prompt.slice(0, 1000) },
      ],
    });

    const content = result.choices[0]?.message?.content;
    if (content) {
      const jsonMatch = (content as string).match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    }
  } catch { /* fallback */ }

  // Fallback: send entire task to first provider
  return [{ providerId: providers[0].id, prompt, role: "general" }];
}

// ─── Result Builder ────────────────────────────────────────────────

function buildResult(
  orchId: string,
  mode: OrchestrationMode,
  request: OrchestrationRequest,
  responses: ProviderResponse[],
  totalProviders: number,
  startTime: number,
  finalContent: string,
  selectedProviderId?: number,
  reasoning?: string,
): OrchestrationResult {
  const successResponses = responses.filter(r => !r.error);
  const failedResponses = responses.filter(r => !!r.error);

  return {
    orchestrationId: orchId,
    mode,
    finalContent,
    selectedProviderId,
    providerResponses: responses,
    totalProviders,
    respondedProviders: successResponses.length,
    failedProviders: failedResponses.length,
    totalLatencyMs: Date.now() - startTime,
    fastestLatencyMs: successResponses.length > 0
      ? Math.min(...successResponses.map(r => r.latencyMs))
      : 0,
    totalCost: responses.reduce((sum, r) => sum + r.estimatedCost, 0),
    aiReasoning: reasoning,
    qualityScore: successResponses.length > 0
      ? successResponses.reduce((sum, r) => sum + (r.quality || 0), 0) / successResponses.length
      : undefined,
    timestamp: new Date(),
  };
}

// ─── Provider Adapter (connects providers to Event Bus) ────────────

/**
 * Initialize provider adapters that listen on the Event Bus
 * and forward requests to actual AI providers.
 */
export function initProviderAdapters(): void {
  // Subscribe to all provider channels
  subscribe(CHANNELS.PROVIDER_ALL, async (msg: BusMessage) => {
    if (msg.event !== EVENTS.REQUEST_RECEIVED) return;

    const { prompt, providerId, providerName, orchId } = msg.payload;
    const startTime = Date.now();

    try {
      // Call the actual AI provider
      const result = await invokeLLM({
        messages: [{ role: "user", content: prompt }],
        // Provider-specific config would be applied here
      });

      const content = result.choices[0]?.message?.content || "";
      const tokensUsed = (result.usage?.total_tokens || 0);

      const response: ProviderResponse = {
        providerId,
        providerName,
        content: content as string,
        latencyMs: Date.now() - startTime,
        tokensUsed,
        estimatedCost: tokensUsed * 0.000002, // rough estimate
        receivedAt: Date.now(),
      };

      // Publish response back via Event Bus
      if (msg.replyTo) {
        publish(msg.replyTo, EVENTS.ORCH_RESPONSE_IN, response, {
          source: `provider-adapter:${providerName}`,
          correlationId: msg.correlationId,
          priority: "high",
        });
      }

    } catch (error) {
      // Publish error response
      if (msg.replyTo) {
        publish(msg.replyTo, EVENTS.ORCH_RESPONSE_IN, {
          providerId,
          providerName,
          content: "",
          latencyMs: Date.now() - startTime,
          tokensUsed: 0,
          estimatedCost: 0,
          error: `${error}`,
          receivedAt: Date.now(),
        } as ProviderResponse, {
          source: `provider-adapter:${providerName}`,
          correlationId: msg.correlationId,
          priority: "high",
        });
      }
    }
  }, { module: "provider-adapter", maxConcurrent: 50 });
}

// ─── Helper ────────────────────────────────────────────────────────

function getTargetProviders(request: OrchestrationRequest) {
  let providers = Array.from(availableProviders.values()).filter(p => p.isHealthy);

  if (request.providerIds && request.providerIds.length > 0) {
    providers = providers.filter(p => request.providerIds!.includes(p.id));
  }

  return providers.slice(0, config.maxParallelProviders);
}

// ─── Query APIs ────────────────────────────────────────────────────

export function getActiveOrchestrations(): Array<{
  id: string;
  mode: OrchestrationMode;
  status: string;
  responses: number;
  elapsedMs: number;
}> {
  return Array.from(activeOrchestrations.entries()).map(([id, orch]) => ({
    id,
    mode: orch.request.mode,
    status: orch.status,
    responses: orch.responses.length,
    elapsedMs: Date.now() - orch.startTime,
  }));
}

export function getOrchestrationHistory(limit = 50): OrchestrationResult[] {
  return orchestrationHistory.slice(-limit);
}

export function getRegisteredProviders(): Array<{ id: number; name: string; type: string; healthy: boolean; channel: string }> {
  return Array.from(availableProviders.values()).map(p => ({
    id: p.id,
    name: p.name,
    type: p.type,
    healthy: p.isHealthy,
    channel: p.channel,
  }));
}

export function getOrchestratorStats(): {
  totalOrchestrations: number;
  activeOrchestrations: number;
  registeredProviders: number;
  healthyProviders: number;
  modeDistribution: Record<string, number>;
  avgLatencyMs: number;
  avgResponseCount: number;
  avgCost: number;
  successRate: number;
} {
  const modeDist: Record<string, number> = {};
  let totalLatency = 0;
  let totalResponses = 0;
  let totalCost = 0;
  let successCount = 0;

  for (const result of orchestrationHistory) {
    modeDist[result.mode] = (modeDist[result.mode] || 0) + 1;
    totalLatency += result.totalLatencyMs;
    totalResponses += result.respondedProviders;
    totalCost += result.totalCost;
    if (result.respondedProviders > 0) successCount++;
  }

  const count = orchestrationHistory.length || 1;
  const providers = Array.from(availableProviders.values());

  return {
    totalOrchestrations: orchestrationHistory.length,
    activeOrchestrations: activeOrchestrations.size,
    registeredProviders: providers.length,
    healthyProviders: providers.filter(p => p.isHealthy).length,
    modeDistribution: modeDist,
    avgLatencyMs: totalLatency / count,
    avgResponseCount: totalResponses / count,
    avgCost: totalCost / count,
    successRate: orchestrationHistory.length > 0 ? successCount / orchestrationHistory.length : 0,
  };
}

export function getOrchestratorConfig(): OrchestratorConfig {
  return { ...config };
}

export function updateOrchestratorConfig(updates: Partial<OrchestratorConfig>): OrchestratorConfig {
  config = { ...config, ...updates };
  return config;
}
