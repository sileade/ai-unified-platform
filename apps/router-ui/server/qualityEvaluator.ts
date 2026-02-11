import { invokeLLM } from "./_core/llm";

export interface EvaluationResult {
  score: number;       // 0-9
  reason: string;
  isAcceptable: boolean;
}

/**
 * Quality Evaluator — uses LLM as a judge to score AI responses on a 0-9 scale.
 * If score < minScore (default 7), the response is considered unacceptable.
 */
export async function evaluateResponse(
  prompt: string,
  response: string,
  minScore: number = 7
): Promise<EvaluationResult> {
  try {
    const result = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `You are a strict quality evaluator for AI responses. You must evaluate the response to the given prompt and return a JSON object with exactly these fields:
- "score": integer from 0 to 9 (0 = completely wrong/irrelevant, 9 = perfect response)
- "reason": brief explanation of the score (1-2 sentences)

Scoring guide:
0-2: Completely wrong, irrelevant, or harmful
3-4: Partially relevant but major issues (factual errors, incomplete, off-topic)
5-6: Acceptable but could be improved (minor issues, lacks depth)
7-8: Good response (accurate, relevant, well-structured)
9: Excellent response (comprehensive, insightful, perfectly addresses the prompt)

Be strict but fair. Return ONLY valid JSON, no markdown.`,
        },
        {
          role: "user",
          content: `PROMPT: ${prompt}\n\nRESPONSE TO EVALUATE:\n${response}`,
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "evaluation",
          strict: true,
          schema: {
            type: "object",
            properties: {
              score: { type: "integer", description: "Quality score from 0 to 9" },
              reason: { type: "string", description: "Brief explanation of the score" },
            },
            required: ["score", "reason"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    if (!content || typeof content !== "string") {
      return { score: 5, reason: "Evaluation failed: empty response from judge", isAcceptable: false };
    }

    const parsed = JSON.parse(content);
    const score = Math.max(0, Math.min(9, Math.round(parsed.score)));
    return {
      score,
      reason: parsed.reason || "No reason provided",
      isAcceptable: score >= minScore,
    };
  } catch (error) {
    console.error("[QualityEvaluator] Evaluation failed:", error);
    return { score: 5, reason: `Evaluation error: ${String(error)}`, isAcceptable: false };
  }
}
