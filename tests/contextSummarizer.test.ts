/**
 * Unit Tests — Context Summarizer
 * Tests topic extraction, comparison, and context management
 */
import { describe, it, expect } from 'vitest';

// ─── Extracted pure functions ──────────────────────────────────────

function extractTopics(text: string): string[] {
  const lower = text.toLowerCase();
  const topics: string[] = [];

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

function generateLocalSummary(requests: Array<{ prompt: string; response: string }>): string {
  if (requests.length === 0) return "";
  const parts: string[] = [];
  for (const req of requests.slice(-10)) {
    const promptPreview = req.prompt.slice(0, 100);
    const responsePreview = req.response.slice(0, 100);
    parts.push(`Q: ${promptPreview}... → A: ${responsePreview}...`);
  }
  return `Conversation summary (${requests.length} exchanges):\n${parts.join("\n")}`;
}

interface ConversationContext {
  sessionId: string;
  summary: string;
  keyTopics: string[];
  requestCount: number;
  lastUpdated: Date;
  previousRequests: Array<{ prompt: string; responsePreview: string; timestamp: Date }>;
}

function createContext(sessionId: string): ConversationContext {
  return {
    sessionId,
    summary: "",
    keyTopics: [],
    requestCount: 0,
    lastUpdated: new Date(),
    previousRequests: [],
  };
}

function updateContextSync(context: ConversationContext, prompt: string, response: string): ConversationContext {
  context.previousRequests.push({
    prompt: prompt.slice(0, 500),
    responsePreview: response.slice(0, 500),
    timestamp: new Date(),
  });

  if (context.previousRequests.length > 20) {
    context.previousRequests = context.previousRequests.slice(-20);
  }

  const newTopics = extractTopics(prompt + " " + response);
  context.keyTopics = [...new Set([...context.keyTopics, ...newTopics])].slice(0, 20);

  context.summary = generateLocalSummary(
    context.previousRequests.map(r => ({ prompt: r.prompt, response: r.responsePreview }))
  );

  context.requestCount += 1;
  context.lastUpdated = new Date();

  return context;
}

// ─── Tests ─────────────────────────────────────────────────────────

describe('extractTopics', () => {
  it('should detect programming topics', () => {
    const topics = extractTopics('I need to write a function for the API server');
    expect(topics).toContain('programming');
  });

  it('should detect AI/ML topics', () => {
    const topics = extractTopics('Train a neural network model with GPT');
    expect(topics).toContain('ai_ml');
  });

  it('should detect DevOps topics', () => {
    const topics = extractTopics('Deploy with Docker and Kubernetes');
    expect(topics).toContain('devops');
  });

  it('should detect security topics', () => {
    const topics = extractTopics('Configure SSL certificate and auth token');
    expect(topics).toContain('security');
  });

  it('should detect cloud topics', () => {
    const topics = extractTopics('Deploy to AWS Lambda serverless');
    expect(topics).toContain('cloud');
  });

  it('should detect monitoring topics', () => {
    const topics = extractTopics('Set up Grafana and Prometheus monitoring');
    expect(topics).toContain('monitoring');
  });

  it('should extract frequent words', () => {
    const topics = extractTopics('performance performance optimization optimization testing');
    expect(topics.some(t => t === 'performance' || t === 'optimization')).toBe(true);
  });

  it('should return empty array for short generic text', () => {
    const topics = extractTopics('Hi');
    expect(topics).toHaveLength(0);
  });

  it('should deduplicate topics', () => {
    const topics = extractTopics('code function class code function');
    const uniqueTopics = [...new Set(topics)];
    expect(topics.length).toBe(uniqueTopics.length);
  });
});

describe('compareTopics', () => {
  it('should find shared topics', () => {
    const result = compareTopics(['programming', 'ai_ml'], ['programming', 'devops']);
    expect(result.shared).toEqual(['programming']);
  });

  it('should find new-only topics', () => {
    const result = compareTopics(['programming'], ['programming', 'devops']);
    expect(result.newOnly).toEqual(['devops']);
  });

  it('should calculate similarity correctly', () => {
    const result = compareTopics(['a', 'b'], ['a', 'b']);
    expect(result.similarity).toBe(1);
  });

  it('should return 0 similarity for completely different topics', () => {
    const result = compareTopics(['a', 'b'], ['c', 'd']);
    expect(result.similarity).toBe(0);
  });

  it('should handle empty arrays', () => {
    const result = compareTopics([], []);
    expect(result.similarity).toBe(0);
    expect(result.shared).toEqual([]);
    expect(result.newOnly).toEqual([]);
  });

  it('should handle one empty array', () => {
    const result = compareTopics([], ['a', 'b']);
    expect(result.similarity).toBe(0);
    expect(result.newOnly).toEqual(['a', 'b']);
  });
});

describe('generateLocalSummary', () => {
  it('should return empty string for no requests', () => {
    expect(generateLocalSummary([])).toBe('');
  });

  it('should include request count', () => {
    const summary = generateLocalSummary([
      { prompt: 'Hello', response: 'Hi there' },
    ]);
    expect(summary).toContain('1 exchanges');
  });

  it('should include Q/A format', () => {
    const summary = generateLocalSummary([
      { prompt: 'What is AI?', response: 'Artificial Intelligence' },
    ]);
    expect(summary).toContain('Q:');
    expect(summary).toContain('A:');
  });

  it('should limit to last 10 requests', () => {
    const requests = Array.from({ length: 15 }, (_, i) => ({
      prompt: `Question ${i}`,
      response: `Answer ${i}`,
    }));
    const summary = generateLocalSummary(requests);
    expect(summary).toContain('15 exchanges');
    // Should only have 10 Q/A pairs
    const qaCount = (summary.match(/Q:/g) || []).length;
    expect(qaCount).toBe(10);
  });

  it('should truncate long prompts and responses', () => {
    const summary = generateLocalSummary([
      { prompt: 'A'.repeat(200), response: 'B'.repeat(200) },
    ]);
    // Should be truncated to 100 chars + "..."
    expect(summary.length).toBeLessThan(300);
  });
});

describe('Context Management', () => {
  it('should create empty context', () => {
    const ctx = createContext('session1');
    expect(ctx.sessionId).toBe('session1');
    expect(ctx.requestCount).toBe(0);
    expect(ctx.keyTopics).toHaveLength(0);
    expect(ctx.previousRequests).toHaveLength(0);
  });

  it('should update context with new request', () => {
    const ctx = createContext('session1');
    updateContextSync(ctx, 'Write a function', 'Here is the code');
    expect(ctx.requestCount).toBe(1);
    expect(ctx.previousRequests).toHaveLength(1);
    expect(ctx.keyTopics.length).toBeGreaterThan(0);
  });

  it('should accumulate topics across requests', () => {
    const ctx = createContext('session1');
    updateContextSync(ctx, 'Deploy with Docker', 'Use docker-compose');
    const topicsAfterFirst = [...ctx.keyTopics];
    updateContextSync(ctx, 'Configure SSL certificate', 'Use certbot');
    expect(ctx.keyTopics.length).toBeGreaterThanOrEqual(topicsAfterFirst.length);
  });

  it('should limit previous requests to 20', () => {
    const ctx = createContext('session1');
    for (let i = 0; i < 25; i++) {
      updateContextSync(ctx, `Question ${i}`, `Answer ${i}`);
    }
    expect(ctx.previousRequests.length).toBeLessThanOrEqual(20);
    expect(ctx.requestCount).toBe(25);
  });

  it('should limit topics to 20', () => {
    const ctx = createContext('session1');
    // Generate many different topics
    const topicTexts = [
      'code function API server database',
      'model AI neural training inference',
      'docker kubernetes deploy container',
      'auth security encrypt token password',
      'data analytics metrics dashboard',
      'network dns proxy firewall vpn',
      'aws azure gcp cloud lambda',
      'monitor alert log grafana prometheus',
    ];
    for (const text of topicTexts) {
      updateContextSync(ctx, text + ' ' + text, text);
    }
    expect(ctx.keyTopics.length).toBeLessThanOrEqual(20);
  });

  it('should update summary on each request', () => {
    const ctx = createContext('session1');
    updateContextSync(ctx, 'First question', 'First answer');
    const summary1 = ctx.summary;
    updateContextSync(ctx, 'Second question', 'Second answer');
    expect(ctx.summary).not.toBe(summary1);
    expect(ctx.summary).toContain('2 exchanges');
  });
});
