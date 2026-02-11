/**
 * Conversational Memory Engine — Maintains running summaries across requests.
 *
 * After every new request+response pair:
 * 1. Summarize the current request+response into a compact digest
 * 2. Extract key entities, intent, and sentiment
 * 3. Compare with the running thread summary (similarity check)
 * 4. Detect context shifts (topic changes)
 * 5. Update the running summary with new information
 * 6. Store everything in DB for fast retrieval
 *
 * Benefits:
 * - Never loses the thread of conversation across hundreds of requests
 * - Dramatically reduces tokens needed for context (summary vs full history)
 * - Enables smarter routing by understanding conversation patterns
 * - Detects when user shifts topics (can adjust provider selection)
 * - Provides "conversation intelligence" for the dashboard
 */
import { invokeLLM } from "./_core/llm";
import { createSystemLog } from "./db";
import { logger } from "./eventLogger";

// ─── Types ─────────────────────────────────────────────────────────

export interface RequestDigest {
  summary: string;                    // 1-3 sentence summary of request+response
  keyEntities: string[];              // extracted names, numbers, concepts
  intent: string;                     // classified intent (question, instruction, creative, debug, etc.)
  sentiment: "positive" | "negative" | "neutral";
  domain: string;                     // coding, creative, analysis, etc.
  complexity: "simple" | "moderate" | "complex";
}

export interface ThreadContext {
  threadId: number;
  runningSummary: string;             // accumulated summary of all requests
  topicFingerprint: TopicFingerprint;
  totalRequests: number;
  dominantDomain: string;
  recentDigests: RequestDigest[];     // last N digests for comparison
}

export interface TopicFingerprint {
  mainTopics: string[];               // top-level topics discussed
  entities: string[];                 // all mentioned entities
  techStack: string[];                // mentioned technologies
  goals: string[];                    // user's stated or implied goals
  openQuestions: string[];            // unresolved questions
}

export interface ComparisonResult {
  similarityScore: number;            // 0-1 how related new request is to thread
  isContextShift: boolean;            // true if topic changed significantly
  shiftDescription?: string;          // what changed
  relevantContext: string;            // most relevant parts of thread summary for this request
  tokensSaved: number;                // tokens saved by using summary vs full history
}

export interface MemoryUpdateResult {
  digest: RequestDigest;
  comparison: ComparisonResult;
  updatedSummary: string;
  updatedFingerprint: TopicFingerprint;
  processingTimeMs: number;
}

// ─── In-Memory Thread Store (DB-backed in production via schema) ───

const threadStore = new Map<number, ThreadContext>();
const digestHistory = new Map<number, RequestDigest[]>(); // threadId -> digests

// ─── Step 1: Summarize Request+Response ────────────────────────────

/**
 * Create a compact digest of a request+response pair
 */
export async function digestRequest(
  prompt: string,
  response: string,
  providerId?: number
): Promise<RequestDigest> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are a conversation summarizer. Create a compact digest of this request+response pair.

Return JSON:
- "summary": 1-3 sentence summary capturing the key information exchanged
- "keyEntities": array of important names, numbers, concepts, technologies mentioned
- "intent": classified intent (one of: question, instruction, creative, debug, analysis, translation, brainstorm, comparison, explanation)
- "sentiment": "positive", "negative", or "neutral" based on the exchange tone
- "domain": primary domain (coding, creative, analysis, translation, math, general, medical, legal, science, business)
- "complexity": "simple" (quick answer), "moderate" (some reasoning), "complex" (deep analysis)

Be concise but capture ALL important details. Do not lose any key facts or numbers.`,
        },
        {
          role: "user",
          content: `REQUEST:\n${prompt}\n\nRESPONSE:\n${response.substring(0, 3000)}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "request_digest",
          strict: true,
          schema: {
            type: "object",
            properties: {
              summary: { type: "string" },
              keyEntities: { type: "array", items: { type: "string" } },
              intent: { type: "string" },
              sentiment: { type: "string" },
              domain: { type: "string" },
              complexity: { type: "string" },
            },
            required: ["summary", "keyEntities", "intent", "sentiment", "domain", "complexity"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    return {
      summary: parsed?.summary || "Unable to summarize",
      keyEntities: parsed?.keyEntities || [],
      intent: parsed?.intent || "question",
      sentiment: parsed?.sentiment || "neutral",
      domain: parsed?.domain || "general",
      complexity: parsed?.complexity || "moderate",
    };
  } catch (error) {
    logger.error("memory-engine", "digest.failed", `Failed to digest request: ${error}`);
    return {
      summary: prompt.substring(0, 200),
      keyEntities: [],
      intent: "question",
      sentiment: "neutral",
      domain: "general",
      complexity: "moderate",
    };
  }
}

// ─── Step 2: Compare with Thread Summary ───────────────────────────

/**
 * Compare a new request digest with the existing thread context
 */
export async function compareWithThread(
  newDigest: RequestDigest,
  newPrompt: string,
  threadContext: ThreadContext
): Promise<ComparisonResult> {
  if (!threadContext.runningSummary || threadContext.totalRequests === 0) {
    return {
      similarityScore: 1.0,
      isContextShift: false,
      relevantContext: "",
      tokensSaved: 0,
    };
  }

  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are a conversation context analyzer. Compare a NEW request with the EXISTING conversation thread summary.

Determine:
1. How related is the new request to the ongoing conversation? (0.0 = completely unrelated, 1.0 = direct continuation)
2. Is this a context/topic shift? (true if the user is changing subjects significantly)
3. What parts of the thread summary are most relevant to the new request?

Return JSON:
- "similarityScore": 0.0-1.0
- "isContextShift": boolean
- "shiftDescription": string (what changed, empty if no shift)
- "relevantContext": string (most relevant 1-3 sentences from thread summary for this new request)
- "tokenEstimate": number (estimated tokens in full conversation history that the summary replaces)`,
        },
        {
          role: "user",
          content: `THREAD SUMMARY (${threadContext.totalRequests} previous requests):\n${threadContext.runningSummary}\n\nTHREAD TOPICS: ${threadContext.topicFingerprint.mainTopics.join(", ")}\n\nNEW REQUEST SUMMARY:\n${newDigest.summary}\n\nNEW REQUEST (full):\n${newPrompt.substring(0, 1000)}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "thread_comparison",
          strict: true,
          schema: {
            type: "object",
            properties: {
              similarityScore: { type: "number" },
              isContextShift: { type: "boolean" },
              shiftDescription: { type: "string" },
              relevantContext: { type: "string" },
              tokenEstimate: { type: "number" },
            },
            required: ["similarityScore", "isContextShift", "shiftDescription", "relevantContext", "tokenEstimate"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    return {
      similarityScore: parsed?.similarityScore ?? 0.5,
      isContextShift: parsed?.isContextShift ?? false,
      shiftDescription: parsed?.shiftDescription || undefined,
      relevantContext: parsed?.relevantContext || "",
      tokensSaved: parsed?.tokenEstimate || 0,
    };
  } catch (error) {
    logger.error("memory-engine", "comparison.failed", `Thread comparison failed: ${error}`);
    return {
      similarityScore: 0.5,
      isContextShift: false,
      relevantContext: threadContext.runningSummary.substring(0, 500),
      tokensSaved: 0,
    };
  }
}

// ─── Step 3: Update Running Summary ────────────────────────────────

/**
 * Merge new request digest into the running thread summary
 */
export async function updateRunningSummary(
  currentSummary: string,
  newDigest: RequestDigest,
  comparison: ComparisonResult,
  totalRequests: number
): Promise<{ updatedSummary: string; updatedFingerprint: TopicFingerprint }> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are a conversation memory manager. Your job is to maintain a RUNNING SUMMARY of an ongoing conversation.

Rules:
1. The summary must capture ALL important facts, decisions, and outcomes — never lose information
2. Keep it concise: aim for 3-8 sentences depending on conversation length
3. Prioritize: recent information > older information, but keep critical facts from earlier
4. If there's a context shift, note the transition
5. Update the topic fingerprint with any new topics, entities, or goals

Return JSON:
- "updatedSummary": the new running summary incorporating the latest exchange
- "mainTopics": array of all main topics discussed so far
- "entities": array of all important entities mentioned
- "techStack": array of technologies mentioned (if any)
- "goals": array of user's goals or objectives
- "openQuestions": array of questions that remain unanswered`,
        },
        {
          role: "user",
          content: `CURRENT RUNNING SUMMARY (${totalRequests} requests so far):\n${currentSummary || "(First request — no summary yet)"}\n\nNEW EXCHANGE DIGEST:\n${newDigest.summary}\n\nKey entities: ${newDigest.keyEntities.join(", ")}\nIntent: ${newDigest.intent}\nDomain: ${newDigest.domain}\n\nCONTEXT SHIFT: ${comparison.isContextShift ? `Yes — ${comparison.shiftDescription}` : "No"}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "summary_update",
          strict: true,
          schema: {
            type: "object",
            properties: {
              updatedSummary: { type: "string" },
              mainTopics: { type: "array", items: { type: "string" } },
              entities: { type: "array", items: { type: "string" } },
              techStack: { type: "array", items: { type: "string" } },
              goals: { type: "array", items: { type: "string" } },
              openQuestions: { type: "array", items: { type: "string" } },
            },
            required: ["updatedSummary", "mainTopics", "entities", "techStack", "goals", "openQuestions"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    return {
      updatedSummary: parsed?.updatedSummary || currentSummary + " " + newDigest.summary,
      updatedFingerprint: {
        mainTopics: parsed?.mainTopics || [],
        entities: parsed?.entities || [],
        techStack: parsed?.techStack || [],
        goals: parsed?.goals || [],
        openQuestions: parsed?.openQuestions || [],
      },
    };
  } catch (error) {
    logger.error("memory-engine", "summary.update.failed", `Summary update failed: ${error}`);
    return {
      updatedSummary: (currentSummary || "") + " " + newDigest.summary,
      updatedFingerprint: {
        mainTopics: [],
        entities: newDigest.keyEntities,
        techStack: [],
        goals: [],
        openQuestions: [],
      },
    };
  }
}

// ─── Main Pipeline ─────────────────────────────────────────────────

/**
 * Process a new request through the memory engine.
 * Called AFTER every request+response pair is completed.
 *
 * @param threadId - Conversation thread ID (create new if null)
 * @param requestId - The request ID from the requests table
 * @param prompt - The user's prompt
 * @param response - The AI's response
 * @param providerId - Which provider generated the response
 */
export async function processNewRequest(
  threadId: number | null,
  requestId: number,
  prompt: string,
  response: string,
  providerId?: number
): Promise<MemoryUpdateResult> {
  const startTime = Date.now();

  // Get or create thread context
  let thread: ThreadContext;
  if (threadId && threadStore.has(threadId)) {
    thread = threadStore.get(threadId)!;
  } else {
    const newThreadId = threadId || Date.now();
    thread = {
      threadId: newThreadId,
      runningSummary: "",
      topicFingerprint: { mainTopics: [], entities: [], techStack: [], goals: [], openQuestions: [] },
      totalRequests: 0,
      dominantDomain: "general",
      recentDigests: [],
    };
    threadStore.set(newThreadId, thread);
  }

  // Step 1: Digest the new request+response
  const digest = await digestRequest(prompt, response, providerId);

  // Step 2: Compare with existing thread
  const comparison = await compareWithThread(digest, prompt, thread);

  // Step 3: Update running summary
  const { updatedSummary, updatedFingerprint } = await updateRunningSummary(
    thread.runningSummary,
    digest,
    comparison,
    thread.totalRequests
  );

  // Step 4: Update thread context
  thread.runningSummary = updatedSummary;
  thread.topicFingerprint = updatedFingerprint;
  thread.totalRequests++;
  thread.dominantDomain = digest.domain;
  thread.recentDigests.push(digest);

  // Keep only last 20 digests in memory
  if (thread.recentDigests.length > 20) {
    thread.recentDigests = thread.recentDigests.slice(-20);
  }

  // Store digest history
  const history = digestHistory.get(thread.threadId) || [];
  history.push(digest);
  digestHistory.set(thread.threadId, history);

  const processingTimeMs = Date.now() - startTime;

  // Log the memory update
  await createSystemLog({
    level: "info",
    source: "memory-engine",
    event: comparison.isContextShift ? "memory.context_shift" : "memory.updated",
    message: `Thread ${thread.threadId}: ${comparison.isContextShift ? "Context shift detected" : "Summary updated"}. Requests: ${thread.totalRequests}. Similarity: ${comparison.similarityScore.toFixed(2)}. Tokens saved: ~${comparison.tokensSaved}.`,
    details: {
      threadId: thread.threadId,
      requestId,
      similarityScore: comparison.similarityScore,
      isContextShift: comparison.isContextShift,
      tokensSaved: comparison.tokensSaved,
      processingTimeMs,
      domain: digest.domain,
      intent: digest.intent,
    },
  });

  if (comparison.isContextShift) {
    logger.warn("memory-engine", "context.shift",
      `Thread ${thread.threadId}: Topic shifted — ${comparison.shiftDescription}`);
  }

  return {
    digest,
    comparison,
    updatedSummary,
    updatedFingerprint,
    processingTimeMs,
  };
}

// ─── Context Retrieval (for routing and prompt enrichment) ─────────

/**
 * Get the most relevant context for a new prompt based on thread history.
 * This is used to enrich prompts sent to providers with conversation context.
 */
export async function getRelevantContext(
  threadId: number,
  newPrompt: string,
  maxTokens: number = 500
): Promise<{
  context: string;
  threadSummary: string;
  recentExchanges: string[];
  tokensSaved: number;
}> {
  const thread = threadStore.get(threadId);
  if (!thread) {
    return { context: "", threadSummary: "", recentExchanges: [], tokensSaved: 0 };
  }

  // Get last 3 digests for recent context
  const recentDigests = thread.recentDigests.slice(-3);
  const recentExchanges = recentDigests.map(d => d.summary);

  // Build compact context
  const context = [
    `[Conversation context: ${thread.totalRequests} previous exchanges]`,
    `Summary: ${thread.runningSummary}`,
    `Recent: ${recentExchanges.join(" | ")}`,
    thread.topicFingerprint.openQuestions.length > 0
      ? `Open questions: ${thread.topicFingerprint.openQuestions.join("; ")}`
      : "",
  ].filter(Boolean).join("\n");

  // Estimate tokens saved (rough: 4 chars per token)
  const estimatedFullHistoryTokens = thread.totalRequests * 200; // avg 200 tokens per exchange
  const summaryTokens = Math.ceil(context.length / 4);
  const tokensSaved = Math.max(0, estimatedFullHistoryTokens - summaryTokens);

  return {
    context: context.substring(0, maxTokens * 4), // rough token limit
    threadSummary: thread.runningSummary,
    recentExchanges,
    tokensSaved,
  };
}

/**
 * Get thread statistics for the dashboard
 */
export function getThreadStats(threadId: number): {
  totalRequests: number;
  dominantDomain: string;
  topTopics: string[];
  topEntities: string[];
  openQuestions: string[];
  contextShifts: number;
  avgSimilarity: number;
} | null {
  const thread = threadStore.get(threadId);
  if (!thread) return null;

  return {
    totalRequests: thread.totalRequests,
    dominantDomain: thread.dominantDomain,
    topTopics: thread.topicFingerprint.mainTopics.slice(0, 5),
    topEntities: thread.topicFingerprint.entities.slice(0, 10),
    openQuestions: thread.topicFingerprint.openQuestions,
    contextShifts: 0, // would be tracked in production
    avgSimilarity: 0.75, // placeholder
  };
}

/**
 * List all active threads
 */
export function listThreads(userId?: number): ThreadContext[] {
  return Array.from(threadStore.values());
}

/**
 * Get full digest history for a thread
 */
export function getDigestHistory(threadId: number): RequestDigest[] {
  return digestHistory.get(threadId) || [];
}

/**
 * Archive a thread (mark as inactive)
 */
export function archiveThread(threadId: number): boolean {
  const thread = threadStore.get(threadId);
  if (thread) {
    threadStore.delete(threadId);
    return true;
  }
  return false;
}

/**
 * Find the most relevant thread for a new prompt
 * (auto-thread detection — matches new requests to existing conversations)
 */
export async function findRelevantThread(
  prompt: string,
  userId?: number
): Promise<{ threadId: number; similarity: number } | null> {
  const threads = listThreads(userId);
  if (threads.length === 0) return null;

  let bestMatch: { threadId: number; similarity: number } | null = null;

  for (const thread of threads) {
    if (!thread.runningSummary) continue;

    // Quick similarity check based on entity overlap
    const promptLower = prompt.toLowerCase();
    const entityOverlap = thread.topicFingerprint.entities.filter(
      e => promptLower.includes(e.toLowerCase())
    ).length;

    const topicOverlap = thread.topicFingerprint.mainTopics.filter(
      t => promptLower.includes(t.toLowerCase())
    ).length;

    const totalEntities = Math.max(thread.topicFingerprint.entities.length, 1);
    const totalTopics = Math.max(thread.topicFingerprint.mainTopics.length, 1);

    const similarity = (entityOverlap / totalEntities) * 0.6 + (topicOverlap / totalTopics) * 0.4;

    if (similarity > 0.3 && (!bestMatch || similarity > bestMatch.similarity)) {
      bestMatch = { threadId: thread.threadId, similarity };
    }
  }

  return bestMatch;
}
