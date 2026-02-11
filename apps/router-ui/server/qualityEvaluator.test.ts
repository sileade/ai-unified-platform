import { describe, expect, it, vi } from "vitest";

// Mock the LLM module before importing the evaluator
vi.mock("./_core/llm", () => ({
  invokeLLM: vi.fn(),
}));

import { evaluateResponse } from "./qualityEvaluator";
import { invokeLLM } from "./_core/llm";

const mockedInvokeLLM = vi.mocked(invokeLLM);

describe("qualityEvaluator", () => {
  it("returns acceptable result for high score", async () => {
    mockedInvokeLLM.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ score: 8, reason: "Good response" }) } }],
    } as any);

    const result = await evaluateResponse("What is 2+2?", "2+2 equals 4.", 7);

    expect(result.score).toBe(8);
    expect(result.isAcceptable).toBe(true);
    expect(result.reason).toBe("Good response");
  });

  it("returns unacceptable result for low score", async () => {
    mockedInvokeLLM.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ score: 4, reason: "Incomplete answer" }) } }],
    } as any);

    const result = await evaluateResponse("Explain quantum physics", "It's about atoms.", 7);

    expect(result.score).toBe(4);
    expect(result.isAcceptable).toBe(false);
    expect(result.reason).toBe("Incomplete answer");
  });

  it("clamps score to 0-9 range", async () => {
    mockedInvokeLLM.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ score: 15, reason: "Out of range" }) } }],
    } as any);

    const result = await evaluateResponse("test", "test", 7);
    expect(result.score).toBe(9);
  });

  it("handles LLM errors gracefully", async () => {
    mockedInvokeLLM.mockRejectedValueOnce(new Error("API timeout"));

    const result = await evaluateResponse("test", "test", 7);

    expect(result.score).toBe(5);
    expect(result.isAcceptable).toBe(false);
    expect(result.reason).toContain("Evaluation error");
  });

  it("handles empty LLM response", async () => {
    mockedInvokeLLM.mockResolvedValueOnce({
      choices: [{ message: { content: "" } }],
    } as any);

    const result = await evaluateResponse("test", "test", 7);

    expect(result.score).toBe(5);
    expect(result.isAcceptable).toBe(false);
  });

  it("uses custom minScore threshold", async () => {
    mockedInvokeLLM.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ score: 6, reason: "Decent" }) } }],
    } as any);

    const result = await evaluateResponse("test", "test", 5);

    expect(result.score).toBe(6);
    expect(result.isAcceptable).toBe(true);
  });
});
