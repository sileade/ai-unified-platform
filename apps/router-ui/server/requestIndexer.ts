/**
 * ═══════════════════════════════════════════════════════════════════════
 *  Request Indexer
 *  Indexes all requests and responses for full-text search, similarity
 *  matching, caching, and knowledge base generation.
 * ═══════════════════════════════════════════════════════════════════════
 */

import { getDb } from "./db";
import {
  requestIndex, knowledgeEntries, requests, responses,
  type RequestIndexEntry, type KnowledgeEntry,
} from "../drizzle/schema";
import { eq, desc, like, sql, and, or, gte } from "drizzle-orm";
import crypto from "crypto";

// ─── Types ──────────────────────────────────────────────────────────

export interface IndexConfig {
  enabled: boolean;
  autoIndex: boolean;                // auto-index new requests
  similarityThreshold: number;       // 0-1, threshold for cache hits
  maxCacheAge: number;               // max age of cached responses in ms
  autoGenerateKnowledge: boolean;    // auto-create knowledge entries from high-quality responses
  knowledgeQualityThreshold: number; // min quality score to auto-generate knowledge (0-10)
}

export interface SearchResult {
  entry: RequestIndexEntry;
  relevanceScore: number;
  cachedResponse?: string;
}

export interface IndexStats {
  totalIndexed: number;
  totalCategories: number;
  totalKnowledgeEntries: number;
  cacheHitRate: number;
  avgQuality: number;
  topCategories: Array<{ category: string; count: number }>;
  recentActivity: number;
}

// ─── State ──────────────────────────────────────────────────────────

let indexConfig: IndexConfig = {
  enabled: true,
  autoIndex: true,
  similarityThreshold: 0.75,
  maxCacheAge: 86400000, // 24 hours
  autoGenerateKnowledge: true,
  knowledgeQualityThreshold: 8,
};

// ─── Text Processing ────────────────────────────────────────────────

function hashPrompt(prompt: string): string {
  return crypto.createHash("sha256").update(prompt.trim().toLowerCase()).digest("hex").slice(0, 16);
}

function extractKeywords(text: string): string[] {
  const stopWords = new Set([
    "the", "a", "an", "is", "are", "was", "were", "be", "been", "being",
    "have", "has", "had", "do", "does", "did", "will", "would", "could",
    "should", "may", "might", "can", "shall", "must", "need", "dare",
    "to", "of", "in", "for", "on", "with", "at", "by", "from", "as",
    "into", "through", "during", "before", "after", "above", "below",
    "and", "but", "or", "nor", "not", "so", "yet", "both", "either",
    "neither", "each", "every", "all", "any", "few", "more", "most",
    "other", "some", "such", "no", "only", "own", "same", "than",
    "too", "very", "just", "because", "if", "when", "while", "how",
    "what", "which", "who", "whom", "this", "that", "these", "those",
    "it", "its", "i", "me", "my", "we", "our", "you", "your", "he",
    "him", "his", "she", "her", "they", "them", "their",
    // Russian stop words
    "и", "в", "на", "с", "по", "для", "не", "что", "как", "это",
    "из", "к", "о", "от", "за", "но", "да", "же", "ли", "бы",
  ]);

  return text.toLowerCase()
    .replace(/[^\w\sа-яё]/gi, " ")
    .split(/\s+/)
    .filter(w => w.length > 2 && !stopWords.has(w))
    .slice(0, 50);
}

function extractEntities(text: string): string[] {
  const entities: string[] = [];

  // URLs
  const urls = text.match(/https?:\/\/[^\s]+/g);
  if (urls) entities.push(...urls.slice(0, 5));

  // Email-like patterns
  const emails = text.match(/[\w.-]+@[\w.-]+\.\w+/g);
  if (emails) entities.push(...emails.slice(0, 3));

  // Capitalized phrases (potential proper nouns)
  const properNouns = text.match(/\b[A-Z][a-z]+(?:\s[A-Z][a-z]+)*/g);
  if (properNouns) entities.push(...[...new Set(properNouns)].slice(0, 10));

  // Technical terms (camelCase, snake_case)
  const techTerms = text.match(/\b[a-z]+[A-Z]\w+\b|\b\w+_\w+\b/g);
  if (techTerms) entities.push(...[...new Set(techTerms)].slice(0, 10));

  return [...new Set(entities)];
}

function detectLanguage(text: string): string {
  const cyrillicCount = (text.match(/[а-яё]/gi) || []).length;
  const latinCount = (text.match(/[a-z]/gi) || []).length;
  const totalChars = cyrillicCount + latinCount;

  if (totalChars === 0) return "unknown";
  if (cyrillicCount / totalChars > 0.5) return "ru";
  return "en";
}

function detectSentiment(text: string): "positive" | "negative" | "neutral" | "mixed" {
  const lower = text.toLowerCase();
  const positiveWords = ["good", "great", "excellent", "amazing", "wonderful", "best", "love", "perfect", "хорошо", "отлично", "прекрасно"];
  const negativeWords = ["bad", "terrible", "awful", "worst", "hate", "horrible", "wrong", "error", "fail", "плохо", "ужасно", "ошибка"];

  const posCount = positiveWords.filter(w => lower.includes(w)).length;
  const negCount = negativeWords.filter(w => lower.includes(w)).length;

  if (posCount > 0 && negCount > 0) return "mixed";
  if (posCount > negCount) return "positive";
  if (negCount > posCount) return "negative";
  return "neutral";
}

function detectComplexity(text: string): "simple" | "moderate" | "complex" | "expert" {
  const length = text.length;
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0).length;
  const avgSentenceLength = length / Math.max(sentences, 1);

  if (length < 50 && sentences <= 1) return "simple";
  if (length < 200 && avgSentenceLength < 100) return "moderate";
  if (length < 1000) return "complex";
  return "expert";
}

function classifyCategory(text: string): { category: string; subcategory: string } {
  const lower = text.toLowerCase();

  if (/\b(code|function|class|import|export|const|let|var|def |return)\b/.test(lower))
    return { category: "code", subcategory: "programming" };
  if (/\b(translate|перевод|translation|переведи)\b/.test(lower))
    return { category: "translation", subcategory: "language" };
  if (/\b(summarize|summary|краткое|резюме)\b/.test(lower))
    return { category: "summarization", subcategory: "text" };
  if (/\b(analyze|analysis|анализ|разбор)\b/.test(lower))
    return { category: "analysis", subcategory: "research" };
  if (/\b(write|essay|article|blog|статья|напиши)\b/.test(lower))
    return { category: "writing", subcategory: "content" };
  if (/\b(explain|what is|how does|почему|как|что такое)\b/.test(lower))
    return { category: "explanation", subcategory: "education" };
  if (/\b(fix|debug|error|bug|ошибка|исправ)\b/.test(lower))
    return { category: "debugging", subcategory: "troubleshooting" };

  return { category: "general", subcategory: "conversation" };
}

function buildSearchVector(keywords: string[]): string {
  // Simple TF representation for similarity matching
  const freq: Record<string, number> = {};
  for (const kw of keywords) {
    freq[kw] = (freq[kw] || 0) + 1;
  }
  return Object.entries(freq).map(([k, v]) => `${k}:${v}`).join(" ");
}

// ─── Similarity Calculation ─────────────────────────────────────────

function cosineSimilarity(vectorA: string, vectorB: string): number {
  const parseVector = (v: string): Record<string, number> => {
    const result: Record<string, number> = {};
    for (const part of v.split(" ")) {
      const [key, val] = part.split(":");
      if (key && val) result[key] = Number(val);
    }
    return result;
  };

  const a = parseVector(vectorA);
  const b = parseVector(vectorB);
  const allKeys = new Set([...Object.keys(a), ...Object.keys(b)]);

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (const key of allKeys) {
    const va = a[key] || 0;
    const vb = b[key] || 0;
    dotProduct += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator > 0 ? dotProduct / denominator : 0;
}

// ─── Core Indexing ──────────────────────────────────────────────────

export async function indexRequest(
  requestId: number,
  prompt: string,
  providerId?: number,
  responseQuality?: number,
  responseLatencyMs?: number,
  responseCost?: number
): Promise<RequestIndexEntry | null> {
  const db = await getDb();
  if (!db || !indexConfig.enabled) return null;

  const promptHash = hashPrompt(prompt);
  const keywords = extractKeywords(prompt);
  const entities = extractEntities(prompt);
  const language = detectLanguage(prompt);
  const sentiment = detectSentiment(prompt);
  const complexity = detectComplexity(prompt);
  const { category, subcategory } = classifyCategory(prompt);
  const searchVector = buildSearchVector(keywords);

  // Check if already indexed
  const existing = await db.select().from(requestIndex)
    .where(eq(requestIndex.promptHash, promptHash))
    .limit(1);

  if (existing.length > 0) {
    // Update access count
    await db.update(requestIndex)
      .set({
        accessCount: sql`${requestIndex.accessCount} + 1`,
        lastAccessedAt: new Date(),
      })
      .where(eq(requestIndex.id, existing[0].id));
    return existing[0];
  }

  // Insert new index entry
  const [inserted] = await db.insert(requestIndex).values({
    requestId,
    promptHash,
    promptPreview: prompt.slice(0, 512),
    promptLength: prompt.length,
    category,
    subcategory,
    language,
    sentiment,
    complexity,
    keywords,
    entities,
    providerId,
    responseQuality,
    responseLatencyMs,
    responseCost,
    searchVector,
  });

  const rows = await db.select().from(requestIndex).where(eq(requestIndex.id, inserted.insertId));
  const entry = rows[0] || null;

  // Auto-generate knowledge if quality is high enough
  if (indexConfig.autoGenerateKnowledge && responseQuality && responseQuality >= indexConfig.knowledgeQualityThreshold) {
    await autoGenerateKnowledge(requestId, prompt, category);
  }

  return entry;
}

// ─── Search ─────────────────────────────────────────────────────────

export async function searchIndex(query: string, limit = 20): Promise<SearchResult[]> {
  const db = await getDb();
  if (!db) return [];

  const queryKeywords = extractKeywords(query);
  const queryVector = buildSearchVector(queryKeywords);
  const queryHash = hashPrompt(query);

  // First try exact match
  const exact = await db.select().from(requestIndex)
    .where(eq(requestIndex.promptHash, queryHash))
    .limit(1);

  if (exact.length > 0) {
    return [{ entry: exact[0], relevanceScore: 1.0 }];
  }

  // Keyword-based search
  const results: SearchResult[] = [];
  const allEntries = await db.select().from(requestIndex)
    .orderBy(desc(requestIndex.createdAt))
    .limit(500);

  for (const entry of allEntries) {
    const similarity = cosineSimilarity(queryVector, entry.searchVector || "");
    if (similarity >= indexConfig.similarityThreshold * 0.5) { // lower threshold for search results
      results.push({ entry, relevanceScore: similarity });
    }
  }

  // Sort by relevance
  results.sort((a, b) => b.relevanceScore - a.relevanceScore);
  return results.slice(0, limit);
}

// ─── Cache Lookup ───────────────────────────────────────────────────

export async function findCachedResponse(prompt: string): Promise<{
  hit: boolean;
  cachedContent?: string;
  providerId?: number;
  similarity: number;
  indexEntryId?: number;
}> {
  const db = await getDb();
  if (!db) return { hit: false, similarity: 0 };

  const promptHash = hashPrompt(prompt);
  const queryVector = buildSearchVector(extractKeywords(prompt));
  const maxAge = new Date(Date.now() - indexConfig.maxCacheAge);

  // Exact hash match
  const exact = await db.select().from(requestIndex)
    .where(and(
      eq(requestIndex.promptHash, promptHash),
      gte(requestIndex.createdAt, maxAge)
    ))
    .limit(1);

  if (exact.length > 0 && exact[0].cachedResponseId) {
    // Fetch cached response
    const resp = await db.select().from(responses)
      .where(eq(responses.id, exact[0].cachedResponseId))
      .limit(1);

    if (resp.length > 0) {
      // Update access count
      await db.update(requestIndex)
        .set({
          accessCount: sql`${requestIndex.accessCount} + 1`,
          lastAccessedAt: new Date(),
        })
        .where(eq(requestIndex.id, exact[0].id));

      return {
        hit: true,
        cachedContent: resp[0].content || undefined,
        providerId: exact[0].providerId || undefined,
        similarity: 1.0,
        indexEntryId: exact[0].id,
      };
    }
  }

  // Similarity-based cache lookup
  const recentEntries = await db.select().from(requestIndex)
    .where(gte(requestIndex.createdAt, maxAge))
    .orderBy(desc(requestIndex.createdAt))
    .limit(200);

  let bestMatch: { entry: RequestIndexEntry; similarity: number } | null = null;

  for (const entry of recentEntries) {
    const similarity = cosineSimilarity(queryVector, entry.searchVector || "");
    if (similarity >= indexConfig.similarityThreshold) {
      if (!bestMatch || similarity > bestMatch.similarity) {
        bestMatch = { entry, similarity };
      }
    }
  }

  if (bestMatch && bestMatch.entry.cachedResponseId) {
    const resp = await db.select().from(responses)
      .where(eq(responses.id, bestMatch.entry.cachedResponseId))
      .limit(1);

    if (resp.length > 0) {
      return {
        hit: true,
        cachedContent: resp[0].content || undefined,
        providerId: bestMatch.entry.providerId || undefined,
        similarity: bestMatch.similarity,
        indexEntryId: bestMatch.entry.id,
      };
    }
  }

  return { hit: false, similarity: bestMatch?.similarity || 0 };
}

// ─── Knowledge Base ─────────────────────────────────────────────────

async function autoGenerateKnowledge(requestId: number, prompt: string, category: string): Promise<void> {
  const db = await getDb();
  if (!db) return;

  // Get the response for this request
  const resp = await db.select().from(responses)
    .where(eq(responses.requestId, requestId))
    .orderBy(desc(responses.createdAt))
    .limit(1);

  if (resp.length === 0 || !resp[0].content) return;

  const content = resp[0].content;
  const title = prompt.slice(0, 256);
  const keywords = extractKeywords(prompt + " " + content);
  const searchVector = buildSearchVector(keywords);

  await db.insert(knowledgeEntries).values({
    title,
    content,
    source: "from_requests",
    sourceRequestIds: [requestId],
    category,
    tags: keywords.slice(0, 10),
    quality: (resp[0] as any).qualityScore || 5,
    searchVector,
  });
}

export async function searchKnowledge(query: string, limit = 10): Promise<Array<KnowledgeEntry & { relevanceScore: number }>> {
  const db = await getDb();
  if (!db) return [];

  const queryKeywords = extractKeywords(query);
  const queryVector = buildSearchVector(queryKeywords);

  const entries = await db.select().from(knowledgeEntries)
    .orderBy(desc(knowledgeEntries.updatedAt))
    .limit(200);

  const results: Array<KnowledgeEntry & { relevanceScore: number }> = [];

  for (const entry of entries) {
    const similarity = cosineSimilarity(queryVector, entry.searchVector || "");
    if (similarity > 0.2) {
      results.push({ ...entry, relevanceScore: similarity });
    }
  }

  results.sort((a, b) => b.relevanceScore - a.relevanceScore);
  return results.slice(0, limit);
}

export async function createKnowledgeEntry(data: {
  title: string;
  content: string;
  category?: string;
  tags?: string[];
  source?: string;
}): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const keywords = extractKeywords(data.title + " " + data.content);
  const searchVector = buildSearchVector(keywords);

  const [inserted] = await db.insert(knowledgeEntries).values({
    title: data.title,
    content: data.content,
    source: (data.source as any) || "manual",
    category: data.category,
    tags: data.tags || keywords.slice(0, 10),
    quality: 5,
    searchVector,
  });

  return inserted.insertId;
}

export async function updateKnowledgeEntry(id: number, data: Partial<{
  title: string;
  content: string;
  category: string;
  tags: string[];
  quality: number;
  isVerified: boolean;
}>): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const updateData: Record<string, unknown> = { ...data };

  // Rebuild search vector if content changed
  if (data.title || data.content) {
    const existing = await db.select().from(knowledgeEntries).where(eq(knowledgeEntries.id, id));
    if (existing.length > 0) {
      const fullText = (data.title || existing[0].title) + " " + (data.content || existing[0].content);
      updateData.searchVector = buildSearchVector(extractKeywords(fullText));
    }
  }

  await db.update(knowledgeEntries).set(updateData).where(eq(knowledgeEntries.id, id));
}

export async function deleteKnowledgeEntry(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete(knowledgeEntries).where(eq(knowledgeEntries.id, id));
}

// ─── Configuration ──────────────────────────────────────────────────

export function getIndexConfig(): IndexConfig {
  return { ...indexConfig };
}

export function updateIndexConfig(config: Partial<IndexConfig>): IndexConfig {
  indexConfig = { ...indexConfig, ...config };
  return { ...indexConfig };
}

// ─── Statistics ─────────────────────────────────────────────────────

export async function getIndexStats(): Promise<IndexStats> {
  const db = await getDb();
  if (!db) return {
    totalIndexed: 0, totalCategories: 0, totalKnowledgeEntries: 0,
    cacheHitRate: 0, avgQuality: 0, topCategories: [], recentActivity: 0,
  };

  const indexed = await db.select().from(requestIndex);
  const knowledge = await db.select().from(knowledgeEntries);

  const categories: Record<string, number> = {};
  let totalQuality = 0;
  let qualityCount = 0;
  let cacheHits = 0;

  const oneDayAgo = new Date(Date.now() - 86400000);

  for (const entry of indexed) {
    if (entry.category) {
      categories[entry.category] = (categories[entry.category] || 0) + 1;
    }
    if (entry.responseQuality) {
      totalQuality += entry.responseQuality;
      qualityCount++;
    }
    if (entry.cachedResponseId) cacheHits++;
  }

  const topCategories = Object.entries(categories)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const recentActivity = indexed.filter(e => e.createdAt >= oneDayAgo).length;

  return {
    totalIndexed: indexed.length,
    totalCategories: Object.keys(categories).length,
    totalKnowledgeEntries: knowledge.length,
    cacheHitRate: indexed.length > 0 ? cacheHits / indexed.length : 0,
    avgQuality: qualityCount > 0 ? totalQuality / qualityCount : 0,
    topCategories,
    recentActivity,
  };
}

// ─── Query Functions ────────────────────────────────────────────────

export async function getIndexEntries(limit = 50) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(requestIndex).orderBy(desc(requestIndex.createdAt)).limit(limit);
}

export async function getKnowledgeEntries(limit = 50) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(knowledgeEntries).orderBy(desc(knowledgeEntries.updatedAt)).limit(limit);
}

export async function getKnowledgeEntry(id: number) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(knowledgeEntries).where(eq(knowledgeEntries.id, id));
  return rows[0] || null;
}
