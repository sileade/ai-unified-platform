import { getDb } from "./db";
import { trainingBoxEntries, providers } from "../drizzle/schema";
import { eq, desc } from "drizzle-orm";

export interface ExportOptions {
  providerId?: number;
  minScore?: number;
  onlyUseful?: boolean;
  limit?: number;
  format: "jsonl" | "csv";
}

/**
 * Export training box entries in JSONL format (OpenAI fine-tuning compatible).
 * Each line is a JSON object with messages array.
 */
export async function exportAsJsonl(options: ExportOptions): Promise<string> {
  const entries = await getFilteredEntries(options);
  const lines = entries.map(entry => {
    const messages: Array<{ role: string; content: string }> = [
      { role: "user", content: entry.prompt },
    ];
    if (entry.response) {
      messages.push({ role: "assistant", content: entry.response });
    }
    return JSON.stringify({ messages, metadata: { score: entry.score, providerId: entry.providerId, category: entry.category } });
  });
  return lines.join("\n");
}

/**
 * Export training box entries in CSV format.
 */
export async function exportAsCsv(options: ExportOptions): Promise<string> {
  const entries = await getFilteredEntries(options);
  const header = "id,providerId,prompt,response,score,category,isUseful,createdAt";
  const rows = entries.map(entry => {
    const escapeCsv = (s: string | null) => {
      if (!s) return "";
      return `"${s.replace(/"/g, '""').replace(/\n/g, "\\n")}"`;
    };
    return [
      entry.id,
      entry.providerId,
      escapeCsv(entry.prompt),
      escapeCsv(entry.response),
      entry.score ?? "",
      escapeCsv(entry.category),
      entry.isUseful ? "true" : "false",
      entry.createdAt.toISOString(),
    ].join(",");
  });
  return [header, ...rows].join("\n");
}

async function getFilteredEntries(options: ExportOptions) {
  const db = await getDb();
  if (!db) return [];

  let query = db.select().from(trainingBoxEntries).orderBy(desc(trainingBoxEntries.createdAt)).$dynamic();

  if (options.providerId) {
    query = query.where(eq(trainingBoxEntries.providerId, options.providerId));
  }

  const entries = await query.limit(options.limit || 10000);

  return entries.filter(e => {
    if (options.minScore !== undefined && (e.score === null || e.score < options.minScore)) return false;
    if (options.onlyUseful && !e.isUseful) return false;
    return true;
  });
}

/**
 * Get export statistics for a provider.
 */
export async function getExportStats(providerId?: number): Promise<{
  totalEntries: number;
  usefulEntries: number;
  avgScore: number;
  categories: string[];
}> {
  const db = await getDb();
  if (!db) return { totalEntries: 0, usefulEntries: 0, avgScore: 0, categories: [] };

  let entries;
  if (providerId) {
    entries = await db.select().from(trainingBoxEntries).where(eq(trainingBoxEntries.providerId, providerId));
  } else {
    entries = await db.select().from(trainingBoxEntries);
  }

  const useful = entries.filter(e => e.isUseful);
  const scores = entries.filter(e => e.score !== null).map(e => e.score!);
  const avgScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const categories = Array.from(new Set(entries.map(e => e.category).filter(Boolean) as string[]));

  return {
    totalEntries: entries.length,
    usefulEntries: useful.length,
    avgScore: Math.round(avgScore * 10) / 10,
    categories,
  };
}
