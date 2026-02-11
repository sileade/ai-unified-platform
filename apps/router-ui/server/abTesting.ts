import { getDb } from "./db";
import { providers, abTestSessions } from "../drizzle/schema";
import { eq, inArray } from "drizzle-orm";
import { callProvider } from "./providerAdapter";
import { evaluateResponse } from "./qualityEvaluator";
import { invokeLLM } from "./_core/llm";

export interface AbTestResult {
  providerId: number;
  providerName: string;
  content: string;
  score: number;
  latencyMs: number;
  tokens: number;
  error?: string;
}

/**
 * Run an A/B test: send the same prompt to multiple providers in parallel,
 * score each response, and generate a comparison summary.
 */
export async function runAbTest(sessionId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // Get session
  const [session] = await db.select().from(abTestSessions).where(eq(abTestSessions.id, sessionId)).limit(1);
  if (!session) throw new Error("A/B test session not found");

  // Update status to running
  await db.update(abTestSessions).set({ status: "running" }).where(eq(abTestSessions.id, sessionId));

  try {
    const providerIds = session.providerIds as number[];
    const providerList = await db.select().from(providers).where(inArray(providers.id, providerIds));

    // Run all providers in parallel
    const results: AbTestResult[] = await Promise.all(
      providerList.map(async (provider) => {
        try {
          const response = await callProvider(provider, session.prompt, session.systemPrompt || undefined);
          let score = 0;
          if (!response.error && response.content) {
            const evaluation = await evaluateResponse(session.prompt, response.content);
            score = evaluation.score;
          }
          return {
            providerId: provider.id,
            providerName: provider.name,
            content: response.content,
            score,
            latencyMs: response.latencyMs,
            tokens: response.totalTokens,
            error: response.error,
          };
        } catch (error) {
          return {
            providerId: provider.id,
            providerName: provider.name,
            content: "",
            score: 0,
            latencyMs: 0,
            tokens: 0,
            error: String(error),
          };
        }
      })
    );

    // Determine winner (highest score, then lowest latency)
    const validResults = results.filter(r => !r.error && r.score > 0);
    let winnerId: number | null = null;
    if (validResults.length > 0) {
      validResults.sort((a, b) => b.score - a.score || a.latencyMs - b.latencyMs);
      winnerId = validResults[0].providerId;
    }

    // Generate comparison summary with LLM
    let summary = "";
    try {
      const comparisonPrompt = results.map(r =>
        `Provider: ${r.providerName}\nScore: ${r.score}/9\nLatency: ${r.latencyMs}ms\nTokens: ${r.tokens}\nError: ${r.error || "none"}\nResponse preview: ${(r.content || "").slice(0, 200)}`
      ).join("\n\n---\n\n");

      const summaryResult = await invokeLLM({
        messages: [
          { role: "system", content: "You are an AI model comparison analyst. Provide a brief comparison summary of the A/B test results. Highlight strengths and weaknesses of each provider. Keep it concise (3-5 sentences). Answer in the language of the original prompt." },
          { role: "user", content: `Original prompt: "${session.prompt.slice(0, 300)}"\n\nResults:\n${comparisonPrompt}` },
        ],
      });
      summary = String(summaryResult.choices[0]?.message?.content || "");
    } catch {
      summary = `A/B test completed. ${validResults.length}/${results.length} providers responded successfully.`;
    }

    await db.update(abTestSessions).set({
      status: "completed",
      results: results as any,
      winnerId,
      summary,
      completedAt: new Date(),
    }).where(eq(abTestSessions.id, sessionId));

  } catch (error) {
    await db.update(abTestSessions).set({
      status: "failed",
      summary: `A/B test failed: ${String(error)}`,
    }).where(eq(abTestSessions.id, sessionId));
  }
}
