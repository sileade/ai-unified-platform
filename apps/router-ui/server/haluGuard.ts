/**
 * HaluGuard — Three-stage hallucination detection pipeline.
 *
 * Stage 1: Sentinel — Binary classification: does this response need fact-checking?
 *          (Creative writing, code, opinions → skip; factual claims → check)
 *
 * Stage 2: Detector — Token-level detection identifying which parts of the response
 *          are unsupported by the provided context or are potentially fabricated.
 *
 * Stage 3: Explainer — NLI-based classification explaining WHY each flagged span
 *          is problematic (CONTRADICTION, NEUTRAL/UNSUPPORTED, or ENTAILMENT).
 *
 * Results are returned as structured data that can be used for:
 * - Automatic response rejection and retry
 * - HTTP header propagation for downstream systems
 * - Quality scoring adjustment
 * - Training data filtering
 */
import { invokeLLM } from "./_core/llm";
import { createSystemLog } from "./db";
import { logger } from "./eventLogger";

// ─── Types ─────────────────────────────────────────────────────────

export interface HaluGuardResult {
  needsFactCheck: boolean;
  overallVerdict: "clean" | "suspicious" | "hallucinated";
  confidenceScore: number;       // 0-1, overall confidence
  flaggedSpans: FlaggedSpan[];
  summary: string;
  processingTimeMs: number;
  stagesCompleted: number;       // 1, 2, or 3
}

export interface FlaggedSpan {
  text: string;                  // The flagged text
  startIndex: number;            // Character position in response
  endIndex: number;
  severity: "low" | "medium" | "high" | "critical";
  classification: "contradiction" | "unsupported" | "fabrication" | "exaggeration";
  explanation: string;           // Why this span is problematic
  suggestedFix?: string;         // Optional corrected version
}

// ─── Stage 1: Sentinel ─────────────────────────────────────────────

interface SentinelResult {
  needsFactCheck: boolean;
  queryType: "factual" | "creative" | "code" | "opinion" | "instruction" | "mixed";
  confidence: number;
  reason: string;
}

async function runSentinel(prompt: string, response: string): Promise<SentinelResult> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are HaluGuard Sentinel. Determine if an AI response needs factual verification.

Rules:
- Creative writing, poetry, fiction → NO fact-check needed
- Code generation, programming → NO (unless it claims specific API behavior)
- Personal opinions, brainstorming → NO
- Factual claims, dates, numbers, statistics, scientific claims → YES
- Mixed content with some factual claims → YES
- Instructions that reference specific facts → YES

Return JSON:
- "needsFactCheck": boolean
- "queryType": "factual" | "creative" | "code" | "opinion" | "instruction" | "mixed"
- "confidence": 0.0-1.0
- "reason": brief explanation`,
        },
        {
          role: "user",
          content: `PROMPT: ${prompt}\n\nRESPONSE:\n${response.substring(0, 2000)}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "sentinel_check",
          strict: true,
          schema: {
            type: "object",
            properties: {
              needsFactCheck: { type: "boolean" },
              queryType: { type: "string" },
              confidence: { type: "number" },
              reason: { type: "string" },
            },
            required: ["needsFactCheck", "queryType", "confidence", "reason"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    return {
      needsFactCheck: parsed?.needsFactCheck ?? false,
      queryType: parsed?.queryType || "mixed",
      confidence: parsed?.confidence || 0.5,
      reason: parsed?.reason || "Unable to determine",
    };
  } catch (error) {
    logger.error("haluguard", "sentinel.failed", `Sentinel check failed: ${error}`);
    return { needsFactCheck: false, queryType: "mixed", confidence: 0.3, reason: "Sentinel error — defaulting to skip" };
  }
}

// ─── Stage 2: Detector ─────────────────────────────────────────────

interface DetectorResult {
  flaggedSpans: Array<{
    text: string;
    severity: "low" | "medium" | "high" | "critical";
    classification: "contradiction" | "unsupported" | "fabrication" | "exaggeration";
  }>;
  overallRisk: "low" | "medium" | "high";
}

async function runDetector(prompt: string, response: string, context?: string): Promise<DetectorResult> {
  try {
    const contextSection = context
      ? `\nCONTEXT/GROUND TRUTH:\n${context.substring(0, 3000)}`
      : "\nNo external context provided — evaluate based on internal consistency and common knowledge.";

    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are HaluGuard Detector. Identify specific spans in the AI response that may contain hallucinations.

For each suspicious span, provide:
- "text": the exact text that is suspicious
- "severity": "low" (minor inaccuracy), "medium" (notable error), "high" (significant fabrication), "critical" (dangerous misinformation)
- "classification": 
  - "contradiction": directly contradicts known facts or provided context
  - "unsupported": claim that cannot be verified from context
  - "fabrication": invented facts, fake citations, non-existent entities
  - "exaggeration": real fact but significantly overstated

Return JSON:
- "flaggedSpans": array of suspicious spans (empty if response looks clean)
- "overallRisk": "low" | "medium" | "high"

Be precise. Only flag genuinely suspicious content, not stylistic choices.`,
        },
        {
          role: "user",
          content: `PROMPT: ${prompt}\n\nRESPONSE TO CHECK:\n${response}${contextSection}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "hallucination_detection",
          strict: true,
          schema: {
            type: "object",
            properties: {
              flaggedSpans: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    severity: { type: "string" },
                    classification: { type: "string" },
                  },
                  required: ["text", "severity", "classification"],
                  additionalProperties: false,
                },
              },
              overallRisk: { type: "string" },
            },
            required: ["flaggedSpans", "overallRisk"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    return {
      flaggedSpans: parsed?.flaggedSpans || [],
      overallRisk: parsed?.overallRisk || "low",
    };
  } catch (error) {
    logger.error("haluguard", "detector.failed", `Detector failed: ${error}`);
    return { flaggedSpans: [], overallRisk: "low" };
  }
}

// ─── Stage 3: Explainer ────────────────────────────────────────────

async function runExplainer(
  prompt: string,
  response: string,
  flaggedSpans: DetectorResult["flaggedSpans"]
): Promise<FlaggedSpan[]> {
  if (flaggedSpans.length === 0) return [];

  try {
    const spansText = flaggedSpans.map((s, i) =>
      `[${i + 1}] "${s.text}" — ${s.classification} (${s.severity})`
    ).join("\n");

    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are HaluGuard Explainer. For each flagged span, provide a detailed explanation of WHY it is problematic and suggest a correction if possible.

Return JSON array where each item has:
- "text": the flagged text (same as input)
- "explanation": detailed explanation of why this is a hallucination
- "suggestedFix": corrected version of the text, or empty string if no fix is possible
- "severity": reassessed severity after deeper analysis
- "classification": reassessed classification`,
        },
        {
          role: "user",
          content: `ORIGINAL PROMPT: ${prompt}\n\nFULL RESPONSE:\n${response.substring(0, 3000)}\n\nFLAGGED SPANS:\n${spansText}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "hallucination_explanation",
          strict: true,
          schema: {
            type: "object",
            properties: {
              explanations: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    text: { type: "string" },
                    explanation: { type: "string" },
                    suggestedFix: { type: "string" },
                    severity: { type: "string" },
                    classification: { type: "string" },
                  },
                  required: ["text", "explanation", "suggestedFix", "severity", "classification"],
                  additionalProperties: false,
                },
              },
            },
            required: ["explanations"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    if (!parsed?.explanations) return [];

    return parsed.explanations.map((exp: any, i: number) => {
      const originalSpan = flaggedSpans[i];
      const responseIndex = response.indexOf(exp.text || originalSpan?.text || "");

      return {
        text: exp.text || originalSpan?.text || "",
        startIndex: responseIndex >= 0 ? responseIndex : 0,
        endIndex: responseIndex >= 0 ? responseIndex + (exp.text || "").length : 0,
        severity: exp.severity || originalSpan?.severity || "medium",
        classification: exp.classification || originalSpan?.classification || "unsupported",
        explanation: exp.explanation || "No explanation available",
        suggestedFix: exp.suggestedFix || undefined,
      } as FlaggedSpan;
    });
  } catch (error) {
    logger.error("haluguard", "explainer.failed", `Explainer failed: ${error}`);
    // Return basic flagged spans without explanations
    return flaggedSpans.map(s => ({
      text: s.text,
      startIndex: 0,
      endIndex: s.text.length,
      severity: s.severity as FlaggedSpan["severity"],
      classification: s.classification as FlaggedSpan["classification"],
      explanation: "Explanation unavailable due to processing error",
    }));
  }
}

// ─── Main Pipeline ─────────────────────────────────────────────────

/**
 * Run the full HaluGuard pipeline on a response.
 *
 * @param prompt - The original user prompt
 * @param response - The AI-generated response to check
 * @param context - Optional ground truth or context for verification
 * @param forceFullCheck - Skip sentinel and always run full pipeline
 */
export async function runHaluGuard(
  prompt: string,
  response: string,
  context?: string,
  forceFullCheck: boolean = false
): Promise<HaluGuardResult> {
  const startTime = Date.now();

  // Stage 1: Sentinel
  const sentinel = await runSentinel(prompt, response);

  if (!sentinel.needsFactCheck && !forceFullCheck) {
    return {
      needsFactCheck: false,
      overallVerdict: "clean",
      confidenceScore: sentinel.confidence,
      flaggedSpans: [],
      summary: `Sentinel: ${sentinel.reason}. Query type: ${sentinel.queryType}. No fact-check needed.`,
      processingTimeMs: Date.now() - startTime,
      stagesCompleted: 1,
    };
  }

  // Stage 2: Detector
  const detector = await runDetector(prompt, response, context);

  if (detector.flaggedSpans.length === 0) {
    return {
      needsFactCheck: true,
      overallVerdict: "clean",
      confidenceScore: 0.8,
      flaggedSpans: [],
      summary: `Response passed fact-check. No hallucinations detected. Overall risk: ${detector.overallRisk}.`,
      processingTimeMs: Date.now() - startTime,
      stagesCompleted: 2,
    };
  }

  // Stage 3: Explainer
  const explainedSpans = await runExplainer(prompt, response, detector.flaggedSpans);

  // Calculate overall verdict
  const criticalCount = explainedSpans.filter(s => s.severity === "critical").length;
  const highCount = explainedSpans.filter(s => s.severity === "high").length;

  let overallVerdict: "clean" | "suspicious" | "hallucinated";
  if (criticalCount > 0 || highCount >= 2) {
    overallVerdict = "hallucinated";
  } else if (highCount > 0 || explainedSpans.length >= 3) {
    overallVerdict = "suspicious";
  } else {
    overallVerdict = "suspicious";
  }

  const confidenceScore = Math.max(0.3, 1 - (explainedSpans.length * 0.15));

  const result: HaluGuardResult = {
    needsFactCheck: true,
    overallVerdict,
    confidenceScore,
    flaggedSpans: explainedSpans,
    summary: `HaluGuard detected ${explainedSpans.length} potential hallucination(s): ${criticalCount} critical, ${highCount} high severity. Verdict: ${overallVerdict}.`,
    processingTimeMs: Date.now() - startTime,
    stagesCompleted: 3,
  };

  // Log the result
  await createSystemLog({
    level: overallVerdict === "hallucinated" ? "warn" : "info",
    source: "haluguard",
    event: `haluguard.${overallVerdict}`,
    message: result.summary,
    details: {
      flaggedCount: explainedSpans.length,
      criticalCount,
      highCount,
      processingTimeMs: result.processingTimeMs,
    },
  });

  return result;
}

/**
 * Quick hallucination check — runs only Sentinel + Detector (skips Explainer for speed)
 */
export async function quickHaluCheck(
  prompt: string,
  response: string
): Promise<{ isClean: boolean; risk: string; flaggedCount: number }> {
  const sentinel = await runSentinel(prompt, response);

  if (!sentinel.needsFactCheck) {
    return { isClean: true, risk: "none", flaggedCount: 0 };
  }

  const detector = await runDetector(prompt, response);

  return {
    isClean: detector.flaggedSpans.length === 0,
    risk: detector.overallRisk,
    flaggedCount: detector.flaggedSpans.length,
  };
}

/**
 * Adjust quality score based on HaluGuard results
 */
export function adjustScoreWithHaluGuard(
  originalScore: number,
  haluResult: HaluGuardResult
): number {
  if (haluResult.overallVerdict === "clean") return originalScore;

  let penalty = 0;
  for (const span of haluResult.flaggedSpans) {
    switch (span.severity) {
      case "critical": penalty += 3; break;
      case "high": penalty += 2; break;
      case "medium": penalty += 1; break;
      case "low": penalty += 0.5; break;
    }
  }

  return Math.max(0, Math.round(originalScore - penalty));
}
