/**
 * ═══════════════════════════════════════════════════════════════════════
 *  Context Summarizer
 *  Generates summaries of previous requests, compares with new requests,
 *  and maintains conversation context for accelerated processing.
 * ═══════════════════════════════════════════════════════════════════════
 */

import { getDb } from "./db";
import { requests, responses } from "../drizzle/schema";
import { eq, desc, and } from "drizzle-orm";
import { callProvider, type ProviderResponse } from "./providerAdapter";

// ─── Types ──────────────────────────────────────────────────────────

export interface ConversationContext {
  sessionId: string;
  summary: string;
  keyTopics: string[];
  requestCount: number;
  lastUpdated: Date;
  previousRequests: Array<{ prompt: string; responsePreview: string; timestamp: Date }>;
}

export interface ContextComparison {
  isRelated: boolean;
  similarity: number;
  sharedTopics: string[];
  newTopics: string[];
  contextEnhancement: string; // additional context to prepend
}

// ─── In-Memory Context Store ────────────────────────────────────────

const contextStore = new Map<string, ConversationContext>();

// ─── Topic Extraction ───────────────────────────────────────────────

function extractTopics(text: string): string[] {
  const lower = text.toLowerCase();
  const topics: string[] = [];

  // Technical topics
  const techPatterns: Record<string, RegExp> = {
    "programming": /\b(code|function|class|api|backend|frontend|server|database)\b/,
    "ai_ml": /\b(model|ai|machine learning|neural|training|inference|llm|gpt|claude)\b/,
    "devops": /\b(docker|kubernetes|deploy|ci\/cd|pipeline|container|helm)\b/,
    "security": /\b(auth|security|encrypt|token|password|ssl|certificate)\b/,
    "data": /\b(data|analytics|metrics|dashboard|report|visualization)\b/,
    "networking": /\b(network|dns|proxy|load balancer|firewall|vpn)\b/,
    "cloud": /\b(aws|azure|gcp|cloud|s3|lambda|serverless)\b/,
    "monitoring": /\b(monitor|alert|log|grafana|prometheus|loki)\b/,
  };

  for (const [topic, pattern] of Object.entries(techPatterns)) {
    if (pattern.test(lower)) topics.push(topic);
  }

  // Extract key nouns (simple heuristic)
  const words = text.split(/\s+/).filter(w => w.length > 4);
  const wordFreq: Record<string, number> = {};
  for (const w of words) {
    const normalized = w.toLowerCase().replace(/[^\w]/g, "");
    if (normalized.length > 4) {
      wordFreq[normalized] = (wordFreq[normalized] || 0) + 1;
    }
  }

  const frequentWords = Object.entries(wordFreq)
    .filter(([_, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word]) => word);

  topics.push(...frequentWords);
  return [...new Set(topics)];
}

// ─── Summarization ──────────────────────────────────────────────────

function generateLocalSummary(requests: Array<{ prompt: string; response: string }>): string {
  if (requests.length === 0) return "";

  const parts: string[] = [];
  for (const req of requests.slice(-10)) { // last 10 requests
    const promptPreview = req.prompt.slice(0, 100);
    const responsePreview = req.response.slice(0, 100);
    parts.push(`Q: ${promptPreview}... → A: ${responsePreview}...`);
  }

  return `Conversation summary (${requests.length} exchanges):\n${parts.join("\n")}`;
}

function compareTopics(existingTopics: string[], newTopics: string[]): {
  shared: string[];
  newOnly: string[];
  similarity: number;
} {
  const shared = existingTopics.filter(t => newTopics.includes(t));
  const newOnly = newTopics.filter(t => !existingTopics.includes(t));
  const allTopics = new Set([...existingTopics, ...newTopics]);
  const similarity = allTopics.size > 0 ? shared.length / allTopics.size : 0;

  return { shared, newOnly, similarity };
}

// ─── Core Functions ─────────────────────────────────────────────────

export async function getOrCreateContext(sessionId: string): Promise<ConversationContext> {
  let context = contextStore.get(sessionId);

  if (!context) {
    context = {
      sessionId,
      summary: "",
      keyTopics: [],
      requestCount: 0,
      lastUpdated: new Date(),
      previousRequests: [],
    };
    contextStore.set(sessionId, context);
  }

  return context;
}

export async function updateContext(
  sessionId: string,
  prompt: string,
  response: string
): Promise<ConversationContext> {
  const context = await getOrCreateContext(sessionId);

  // Add to history
  context.previousRequests.push({
    prompt: prompt.slice(0, 500),
    responsePreview: response.slice(0, 500),
    timestamp: new Date(),
  });

  // Keep only last 20 exchanges
  if (context.previousRequests.length > 20) {
    context.previousRequests = context.previousRequests.slice(-20);
  }

  // Update topics
  const newTopics = extractTopics(prompt + " " + response);
  context.keyTopics = [...new Set([...context.keyTopics, ...newTopics])].slice(0, 20);

  // Update summary
  context.summary = generateLocalSummary(
    context.previousRequests.map(r => ({ prompt: r.prompt, response: r.responsePreview }))
  );

  context.requestCount += 1;
  context.lastUpdated = new Date();

  contextStore.set(sessionId, context);
  return context;
}

export async function compareWithContext(
  sessionId: string,
  newPrompt: string
): Promise<ContextComparison> {
  const context = await getOrCreateContext(sessionId);

  if (context.requestCount === 0) {
    return {
      isRelated: false,
      similarity: 0,
      sharedTopics: [],
      newTopics: extractTopics(newPrompt),
      contextEnhancement: "",
    };
  }

  const newTopics = extractTopics(newPrompt);
  const { shared, newOnly, similarity } = compareTopics(context.keyTopics, newTopics);

  const isRelated = similarity > 0.2 || shared.length > 0;

  // Build context enhancement
  let contextEnhancement = "";
  if (isRelated && context.summary) {
    contextEnhancement = `[Previous conversation context]\n${context.summary}\n\n[Current request follows]\n`;
  }

  return {
    isRelated,
    similarity,
    sharedTopics: shared,
    newTopics: newOnly,
    contextEnhancement,
  };
}

export async function getEnhancedPrompt(
  sessionId: string,
  prompt: string
): Promise<{ enhancedPrompt: string; context: ContextComparison }> {
  const comparison = await compareWithContext(sessionId, prompt);

  let enhancedPrompt = prompt;
  if (comparison.contextEnhancement) {
    enhancedPrompt = comparison.contextEnhancement + prompt;
  }

  return { enhancedPrompt, context: comparison };
}

// ─── Session Management ─────────────────────────────────────────────

export function listSessions(): Array<{ sessionId: string; requestCount: number; lastUpdated: Date; topicCount: number }> {
  return [...contextStore.entries()].map(([id, ctx]) => ({
    sessionId: id,
    requestCount: ctx.requestCount,
    lastUpdated: ctx.lastUpdated,
    topicCount: ctx.keyTopics.length,
  }));
}

export function getSession(sessionId: string): ConversationContext | null {
  return contextStore.get(sessionId) || null;
}

export function deleteSession(sessionId: string): boolean {
  return contextStore.delete(sessionId);
}

export function clearAllSessions(): void {
  contextStore.clear();
}

// ─── Statistics ─────────────────────────────────────────────────────

export function getContextStats() {
  const sessions = [...contextStore.values()];
  return {
    totalSessions: sessions.length,
    totalRequests: sessions.reduce((s, c) => s + c.requestCount, 0),
    avgRequestsPerSession: sessions.length > 0
      ? sessions.reduce((s, c) => s + c.requestCount, 0) / sessions.length
      : 0,
    allTopics: [...new Set(sessions.flatMap(c => c.keyTopics))],
    activeSessions: sessions.filter(c => Date.now() - c.lastUpdated.getTime() < 3600000).length,
  };
}
