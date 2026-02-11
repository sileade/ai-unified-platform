/**
 * Unit Tests — Request Indexer
 * Tests text processing, similarity, classification functions
 */
import { describe, it, expect } from 'vitest';
import crypto from 'crypto';

// ─── Extracted pure functions ──────────────────────────────────────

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
  const urls = text.match(/https?:\/\/[^\s]+/g);
  if (urls) entities.push(...urls.slice(0, 5));
  const emails = text.match(/[\w.-]+@[\w.-]+\.\w+/g);
  if (emails) entities.push(...emails.slice(0, 3));
  const properNouns = text.match(/\b[A-Z][a-z]+(?:\s[A-Z][a-z]+)*/g);
  if (properNouns) entities.push(...[...new Set(properNouns)].slice(0, 10));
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
  if (/(translate|перевод|translation|переведи)/.test(lower))
    return { category: "translation", subcategory: "language" };
  if (/(summarize|summary|кратко|краткое|резюме)/.test(lower))
    return { category: "summarization", subcategory: "text" };
  if (/(analyze|analysis|анализ|разбор)/.test(lower))
    return { category: "analysis", subcategory: "research" };
  if (/(write|essay|article|blog|статья|напиши)/.test(lower))
    return { category: "writing", subcategory: "content" };
  if (/(explain|what is|how does|почему|как работает|что такое)/.test(lower))
    return { category: "explanation", subcategory: "education" };
  if (/(fix|debug|error|bug|ошибка|исправ)/.test(lower))
    return { category: "debugging", subcategory: "troubleshooting" };
  return { category: "general", subcategory: "conversation" };
}

function buildSearchVector(keywords: string[]): string {
  const freq: Record<string, number> = {};
  for (const kw of keywords) {
    freq[kw] = (freq[kw] || 0) + 1;
  }
  return Object.entries(freq).map(([k, v]) => `${k}:${v}`).join(" ");
}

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
  let dotProduct = 0, normA = 0, normB = 0;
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

// ─── Tests ─────────────────────────────────────────────────────────

describe('hashPrompt', () => {
  it('should return consistent hash for same input', () => {
    expect(hashPrompt('hello')).toBe(hashPrompt('hello'));
  });

  it('should be case-insensitive', () => {
    expect(hashPrompt('Hello World')).toBe(hashPrompt('hello world'));
  });

  it('should trim whitespace', () => {
    expect(hashPrompt('  hello  ')).toBe(hashPrompt('hello'));
  });

  it('should return 16-char hex string', () => {
    const hash = hashPrompt('test');
    expect(hash).toHaveLength(16);
    expect(/^[0-9a-f]{16}$/.test(hash)).toBe(true);
  });

  it('should produce different hashes for different inputs', () => {
    expect(hashPrompt('hello')).not.toBe(hashPrompt('world'));
  });
});

describe('extractKeywords', () => {
  it('should filter stop words', () => {
    const keywords = extractKeywords('the quick brown fox is a very good animal');
    expect(keywords).not.toContain('the');
    expect(keywords).not.toContain('is');
    expect(keywords).not.toContain('very');
    expect(keywords).toContain('quick');
    expect(keywords).toContain('brown');
  });

  it('should filter short words (<=2 chars)', () => {
    const keywords = extractKeywords('I am a big cat in the box');
    expect(keywords).not.toContain('am');
    expect(keywords).not.toContain('in');
    expect(keywords).toContain('big');
    expect(keywords).toContain('cat');
    expect(keywords).toContain('box');
  });

  it('should filter Russian stop words', () => {
    const keywords = extractKeywords('это очень хороший результат для нас');
    expect(keywords).not.toContain('это');
    expect(keywords).not.toContain('для');
    expect(keywords).toContain('очень');
  });

  it('should limit to 50 keywords', () => {
    const longText = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ');
    expect(extractKeywords(longText).length).toBeLessThanOrEqual(50);
  });

  it('should lowercase all keywords', () => {
    const keywords = extractKeywords('Machine Learning Algorithm');
    expect(keywords.every(k => k === k.toLowerCase())).toBe(true);
  });
});

describe('extractEntities', () => {
  it('should extract URLs', () => {
    const entities = extractEntities('Visit https://example.com for more info');
    expect(entities.some(e => e.includes('https://example.com'))).toBe(true);
  });

  it('should extract emails', () => {
    const entities = extractEntities('Contact user@example.com for help');
    expect(entities).toContain('user@example.com');
  });

  it('should extract proper nouns', () => {
    const entities = extractEntities('John Smith works at Google');
    expect(entities.some(e => e.includes('John'))).toBe(true);
    expect(entities.some(e => e.includes('Google'))).toBe(true);
  });

  it('should extract camelCase terms', () => {
    const entities = extractEntities('Use the callProvider function');
    expect(entities).toContain('callProvider');
  });

  it('should extract snake_case terms', () => {
    const entities = extractEntities('Set the max_retries parameter');
    expect(entities).toContain('max_retries');
  });

  it('should deduplicate entities', () => {
    const entities = extractEntities('Google is great. Google is awesome.');
    const googleCount = entities.filter(e => e === 'Google').length;
    expect(googleCount).toBeLessThanOrEqual(1);
  });
});

describe('detectLanguage', () => {
  it('should detect English', () => {
    expect(detectLanguage('Hello world, how are you?')).toBe('en');
  });

  it('should detect Russian', () => {
    expect(detectLanguage('Привет мир, как дела?')).toBe('ru');
  });

  it('should return unknown for non-alphabetic text', () => {
    expect(detectLanguage('12345 !@#$%')).toBe('unknown');
  });

  it('should handle mixed text based on majority', () => {
    // Equal split (50/50) defaults to 'en' since ratio is not > 0.5
    expect(detectLanguage('Привет hello мир world как are дела you')).toBe('en');
    // Cyrillic majority
    expect(detectLanguage('Привет мир как дела hello')).toBe('ru');
  });
});

describe('detectSentiment', () => {
  it('should detect positive sentiment', () => {
    expect(detectSentiment('This is a great and excellent result')).toBe('positive');
  });

  it('should detect negative sentiment', () => {
    expect(detectSentiment('This is terrible and awful')).toBe('negative');
  });

  it('should detect mixed sentiment', () => {
    expect(detectSentiment('This is great but also terrible')).toBe('mixed');
  });

  it('should detect neutral sentiment', () => {
    expect(detectSentiment('The sky is blue')).toBe('neutral');
  });

  it('should detect Russian sentiment', () => {
    expect(detectSentiment('Это отлично работает')).toBe('positive');
    expect(detectSentiment('Это ужасно')).toBe('negative');
  });
});

describe('detectComplexity', () => {
  it('should detect simple for short text', () => {
    expect(detectComplexity('Hello')).toBe('simple');
  });

  it('should detect moderate for medium text', () => {
    expect(detectComplexity('This is a moderate length text that has some detail.')).toBe('moderate');
  });

  it('should detect complex for longer text', () => {
    expect(detectComplexity('A'.repeat(500))).toBe('complex');
  });

  it('should detect expert for very long text', () => {
    expect(detectComplexity('A'.repeat(1500))).toBe('expert');
  });
});

describe('classifyCategory', () => {
  it('should classify code-related prompts', () => {
    expect(classifyCategory('Write a function to sort').category).toBe('code');
    expect(classifyCategory('const x = 5; export default').category).toBe('code');
  });

  it('should classify translation prompts', () => {
    expect(classifyCategory('Translate this to French').category).toBe('translation');
    // Note: \b word boundary doesn't work with Cyrillic in JS regex
    // 'Переведи' is matched by the regex pattern without \b
    expect(classifyCategory('переведи на английский').category).toBe('translation');
    expect(classifyCategory('перевод текста').category).toBe('translation');
  });

  it('should classify debugging prompts', () => {
    // 'Fix this bug in my code' contains both 'code' and 'fix'/'bug' — 'code' regex matches first
    expect(classifyCategory('Fix this bug please').category).toBe('debugging');
    expect(classifyCategory('исправь ошибку').category).toBe('debugging');
    expect(classifyCategory('ошибка в программе').category).toBe('debugging');
  });

  it('should default to general', () => {
    expect(classifyCategory('Tell me something interesting').category).toBe('general');
  });
});

describe('cosineSimilarity', () => {
  it('should return 1 for identical vectors', () => {
    const v = 'hello:2 world:1';
    expect(cosineSimilarity(v, v)).toBeCloseTo(1, 5);
  });

  it('should return 0 for completely different vectors', () => {
    expect(cosineSimilarity('alpha:1 beta:1', 'gamma:1 delta:1')).toBe(0);
  });

  it('should return value between 0 and 1 for partial overlap', () => {
    const sim = cosineSimilarity('hello:1 world:1 foo:1', 'hello:1 world:1 bar:1');
    expect(sim).toBeGreaterThan(0);
    expect(sim).toBeLessThan(1);
  });

  it('should return 0 for empty vectors', () => {
    expect(cosineSimilarity('', '')).toBe(0);
  });

  it('should handle single-term vectors', () => {
    expect(cosineSimilarity('hello:1', 'hello:1')).toBeCloseTo(1, 5);
    expect(cosineSimilarity('hello:1', 'world:1')).toBe(0);
  });
});

describe('buildSearchVector', () => {
  it('should count keyword frequencies', () => {
    const vector = buildSearchVector(['hello', 'world', 'hello']);
    expect(vector).toContain('hello:2');
    expect(vector).toContain('world:1');
  });

  it('should return empty string for empty input', () => {
    expect(buildSearchVector([])).toBe('');
  });
});
