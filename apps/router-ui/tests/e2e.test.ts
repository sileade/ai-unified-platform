/**
 * AI Neural Router — Automated E2E Test Suite
 * 
 * Comprehensive end-to-end tests covering all 25+ modules.
 * Run: npx vitest run tests/e2e.test.ts
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';

// ─── Test Configuration ─────────────────────────────────────────────────────

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:5000';
const API_URL = `${BASE_URL}/api/trpc`;
const GQL_URL = `${BASE_URL}/graphql`;
const WS_URL = `ws://localhost:5000/ws`;

async function trpc(procedure: string, input?: any): Promise<any> {
  const url = input
    ? `${API_URL}/${procedure}?input=${encodeURIComponent(JSON.stringify(input))}`
    : `${API_URL}/${procedure}`;
  const res = await fetch(url);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.result?.data;
}

async function trpcMutation(procedure: string, input: any): Promise<any> {
  const res = await fetch(`${API_URL}/${procedure}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.result?.data;
}

async function gql(query: string, variables?: any): Promise<any> {
  const res = await fetch(GQL_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

// ─── 1. Health & System ─────────────────────────────────────────────────────

describe('Health & System', () => {
  it('should return health status', async () => {
    const res = await fetch(`${BASE_URL}/health`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('ok');
  });

  it('should return system info', async () => {
    const res = await fetch(`${BASE_URL}/api/system/info`);
    expect(res.status).toBe(200);
  });
});

// ─── 2. Provider Management ─────────────────────────────────────────────────

describe('Provider Management', () => {
  it('should list providers', async () => {
    const providers = await trpc('providers.list');
    expect(Array.isArray(providers)).toBe(true);
  });

  it('should get provider stats', async () => {
    const stats = await trpc('providers.stats');
    expect(stats).toBeDefined();
    expect(typeof stats.total).toBe('number');
  });

  it('should add a test provider', async () => {
    const provider = await trpcMutation('providers.add', {
      name: 'test-provider',
      type: 'openai-compatible',
      baseUrl: 'http://localhost:11434',
      models: ['test-model'],
    });
    expect(provider).toBeDefined();
  });
});

// ─── 3. Router Engine ───────────────────────────────────────────────────────

describe('Router Engine', () => {
  it('should route a request in single mode', async () => {
    const result = await trpcMutation('router.route', {
      prompt: 'Hello, world!',
      mode: 'single',
    });
    expect(result).toBeDefined();
    expect(result.provider).toBeDefined();
  });

  it('should route a request in parallel mode', async () => {
    const result = await trpcMutation('router.route', {
      prompt: 'What is 2+2?',
      mode: 'parallel',
    });
    expect(result).toBeDefined();
    expect(Array.isArray(result.responses) || result.response).toBeTruthy();
  });
});

// ─── 4. Signal Engine ───────────────────────────────────────────────────────

describe('Signal Engine', () => {
  it('should analyze signals for a prompt', async () => {
    const signals = await trpcMutation('signals.analyze', {
      prompt: 'Explain quantum computing in simple terms',
    });
    expect(signals).toBeDefined();
    expect(signals.semantic).toBeDefined();
    expect(signals.performance).toBeDefined();
    expect(signals.cost).toBeDefined();
  });

  it('should get signal routing logs', async () => {
    const logs = await trpc('signals.logs', { limit: 10 });
    expect(Array.isArray(logs)).toBe(true);
  });
});

// ─── 5. HaluGuard ──────────────────────────────────────────────────────────

describe('HaluGuard', () => {
  it('should check a response for hallucinations', async () => {
    const result = await trpcMutation('haluguard.check', {
      prompt: 'What is the capital of France?',
      response: 'The capital of France is Paris.',
    });
    expect(result).toBeDefined();
    expect(typeof result.score).toBe('number');
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(1);
  });

  it('should detect hallucination in incorrect response', async () => {
    const result = await trpcMutation('haluguard.check', {
      prompt: 'What is the capital of France?',
      response: 'The capital of France is Berlin.',
    });
    expect(result.score).toBeLessThan(0.5);
  });
});

// ─── 6. Quality Evaluator ───────────────────────────────────────────────────

describe('Quality Evaluator', () => {
  it('should evaluate response quality', async () => {
    const result = await trpcMutation('quality.evaluate', {
      prompt: 'Explain gravity',
      response: 'Gravity is a fundamental force of nature...',
      provider: 'test-provider',
    });
    expect(result).toBeDefined();
    expect(typeof result.score).toBe('number');
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(9);
  });
});

// ─── 7. Memory Engine ───────────────────────────────────────────────────────

describe('Memory Engine', () => {
  it('should create a conversation thread', async () => {
    const thread = await trpcMutation('memory.createThread', {
      userId: 'test-user',
    });
    expect(thread).toBeDefined();
    expect(thread.id).toBeDefined();
  });

  it('should add a message and get summary', async () => {
    const result = await trpcMutation('memory.addMessage', {
      threadId: 'test-thread',
      role: 'user',
      content: 'Tell me about machine learning',
    });
    expect(result).toBeDefined();
  });

  it('should retrieve thread context', async () => {
    const context = await trpc('memory.getContext', { threadId: 'test-thread' });
    expect(context).toBeDefined();
  });
});

// ─── 8. Resource Intelligence ───────────────────────────────────────────────

describe('Resource Intelligence', () => {
  it('should get current resource metrics', async () => {
    const metrics = await trpc('resources.metrics');
    expect(metrics).toBeDefined();
    expect(typeof metrics.cpu).toBe('number');
    expect(typeof metrics.memory).toBe('number');
  });

  it('should get AI analysis', async () => {
    const analysis = await trpc('resources.analysis');
    expect(analysis).toBeDefined();
  });

  it('should toggle autopilot', async () => {
    const result = await trpcMutation('resources.toggleAutopilot', { enabled: true });
    expect(result).toBeDefined();
  });
});

// ─── 9. Query Optimizer ─────────────────────────────────────────────────────

describe('Query Optimizer', () => {
  it('should optimize a query', async () => {
    const result = await trpcMutation('queryOptimizer.optimize', {
      prompt: 'This is a very long prompt that could be compressed to save tokens and reduce costs while maintaining the semantic meaning of the original text.',
    });
    expect(result).toBeDefined();
    expect(result.optimizedPrompt).toBeDefined();
  });

  it('should check cache', async () => {
    const result = await trpc('queryOptimizer.cacheStats');
    expect(result).toBeDefined();
    expect(typeof result.hitRate).toBe('number');
  });
});

// ─── 10. Provider Discovery ─────────────────────────────────────────────────

describe('Provider Discovery', () => {
  it('should get discovery status', async () => {
    const status = await trpc('discovery.status');
    expect(status).toBeDefined();
  });

  it('should trigger a scan', async () => {
    const result = await trpcMutation('discovery.scan', {});
    expect(result).toBeDefined();
  });

  it('should list discovered providers', async () => {
    const discovered = await trpc('discovery.list');
    expect(Array.isArray(discovered)).toBe(true);
  });
});

// ─── 11. Load Distributor ───────────────────────────────────────────────────

describe('Load Distributor', () => {
  it('should get distribution weights', async () => {
    const weights = await trpc('loadDistributor.weights');
    expect(weights).toBeDefined();
  });

  it('should get distribution strategy', async () => {
    const strategy = await trpc('loadDistributor.strategy');
    expect(strategy).toBeDefined();
  });
});

// ─── 12. Event Bus ──────────────────────────────────────────────────────────

describe('Event Bus', () => {
  it('should get event bus stats', async () => {
    const stats = await trpc('eventBus.stats');
    expect(stats).toBeDefined();
    expect(typeof stats.totalEvents).toBe('number');
  });

  it('should list channels', async () => {
    const channels = await trpc('eventBus.channels');
    expect(Array.isArray(channels)).toBe(true);
  });

  it('should publish an event', async () => {
    const result = await trpcMutation('eventBus.publish', {
      channel: 'test',
      event: 'test_event',
      data: { hello: 'world' },
    });
    expect(result).toBeDefined();
  });
});

// ─── 13. Multi-Channel Orchestrator ─────────────────────────────────────────

describe('Multi-Channel Orchestrator', () => {
  it('should execute fan-out request', async () => {
    const result = await trpcMutation('orchestrator.fanOut', {
      prompt: 'What is AI?',
      providers: ['all'],
      strategy: 'best_quality',
    });
    expect(result).toBeDefined();
  });

  it('should get orchestration history', async () => {
    const history = await trpc('orchestrator.history', { limit: 10 });
    expect(Array.isArray(history)).toBe(true);
  });
});

// ─── 14. Budget Manager ─────────────────────────────────────────────────────

describe('Budget Manager', () => {
  it('should get budget status', async () => {
    const budget = await trpc('budget.status');
    expect(budget).toBeDefined();
    expect(typeof budget.spent).toBe('number');
    expect(typeof budget.limit).toBe('number');
  });

  it('should set budget limit', async () => {
    const result = await trpcMutation('budget.setLimit', {
      daily: 100,
      monthly: 2000,
    });
    expect(result).toBeDefined();
  });
});

// ─── 15. Streaming ──────────────────────────────────────────────────────────

describe('Streaming', () => {
  it('should support SSE streaming endpoint', async () => {
    const res = await fetch(`${BASE_URL}/api/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Hello', provider: 'test' }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
  });
});

// ─── 16. Retry Engine ───────────────────────────────────────────────────────

describe('Retry Engine', () => {
  it('should get retry configuration', async () => {
    const config = await trpc('retry.config');
    expect(config).toBeDefined();
    expect(typeof config.maxRetries).toBe('number');
  });

  it('should get fallback chains', async () => {
    const chains = await trpc('retry.chains');
    expect(Array.isArray(chains)).toBe(true);
  });
});

// ─── 17. Fallback Rules ────────────────────────────────────────────────────

describe('Fallback Rules', () => {
  it('should get fallback status', async () => {
    const status = await trpc('fallback.status');
    expect(status).toBeDefined();
    expect(typeof status.mode).toBe('string');
  });

  it('should execute in rules mode', async () => {
    const result = await trpcMutation('fallback.execute', {
      module: 'router',
      input: { prompt: 'test', providers: ['a', 'b'] },
    });
    expect(result).toBeDefined();
  });
});

// ─── 18. Embedded Model ────────────────────────────────────────────────────

describe('Embedded Model', () => {
  it('should get embedded model status', async () => {
    const status = await trpc('embedded.status');
    expect(status).toBeDefined();
  });

  it('should get smart AI chain status', async () => {
    const chain = await trpc('smartAI.status');
    expect(chain).toBeDefined();
    expect(chain.levels).toBeDefined();
  });
});

// ─── 19. Fine-Tuning Pipeline ───────────────────────────────────────────────

describe('Fine-Tuning Pipeline', () => {
  it('should get pipeline status', async () => {
    const status = await trpc('fineTuning.status');
    expect(status).toBeDefined();
  });

  it('should list training data', async () => {
    const data = await trpc('fineTuning.data', { limit: 10 });
    expect(data).toBeDefined();
  });
});

// ─── 20. Telemetry ──────────────────────────────────────────────────────────

describe('Telemetry', () => {
  it('should expose Prometheus metrics', async () => {
    const res = await fetch(`${BASE_URL}/metrics`);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('ai_router_');
  });

  it('should get telemetry stats', async () => {
    const stats = await trpc('telemetry.stats');
    expect(stats).toBeDefined();
  });
});

// ─── 21. GraphQL API ────────────────────────────────────────────────────────

describe('GraphQL API', () => {
  it('should respond to introspection query', async () => {
    const result = await gql('{ __schema { types { name } } }');
    expect(result.data.__schema.types).toBeDefined();
    expect(result.data.__schema.types.length).toBeGreaterThan(0);
  });

  it('should query providers via GraphQL', async () => {
    const result = await gql('{ providers { id name status } }');
    expect(result.data).toBeDefined();
  });

  it('should query dashboard stats via GraphQL', async () => {
    const result = await gql('{ dashboard { totalRequests avgLatency avgQuality } }');
    expect(result.data).toBeDefined();
  });
});

// ─── 22. Multi-Tenancy ─────────────────────────────────────────────────────

describe('Multi-Tenancy', () => {
  it('should create a tenant', async () => {
    const tenant = await trpcMutation('tenants.create', {
      name: 'Test Tenant',
      plan: 'pro',
    });
    expect(tenant).toBeDefined();
    expect(tenant.id).toBeDefined();
  });

  it('should list tenants', async () => {
    const tenants = await trpc('tenants.list');
    expect(Array.isArray(tenants)).toBe(true);
  });

  it('should isolate tenant data', async () => {
    const data = await trpc('tenants.data', { tenantId: 'test-tenant' });
    expect(data).toBeDefined();
  });
});

// ─── 23. Plugin Marketplace ─────────────────────────────────────────────────

describe('Plugin Marketplace', () => {
  it('should list available plugins', async () => {
    const plugins = await trpc('plugins.list');
    expect(Array.isArray(plugins)).toBe(true);
  });

  it('should search plugins', async () => {
    const results = await trpc('plugins.search', { query: 'security' });
    expect(Array.isArray(results)).toBe(true);
  });

  it('should install a plugin', async () => {
    const result = await trpcMutation('plugins.install', {
      pluginId: 'prompt-guard',
    });
    expect(result).toBeDefined();
  });

  it('should get installed plugins', async () => {
    const installed = await trpc('plugins.installed');
    expect(Array.isArray(installed)).toBe(true);
  });
});

// ─── 24. Predictive Analytics ───────────────────────────────────────────────

describe('Predictive Analytics', () => {
  it('should get predictions', async () => {
    const predictions = await trpc('predictions.dashboard');
    expect(predictions).toBeDefined();
  });

  it('should forecast capacity', async () => {
    const forecast = await trpc('predictions.capacity', { metric: 'requests_per_hour', maxCapacity: 10000 });
    expect(forecast).toBeDefined();
  });

  it('should forecast costs', async () => {
    const costs = await trpc('predictions.costs');
    expect(costs).toBeDefined();
    expect(typeof costs.daily).toBe('number');
  });

  it('should detect anomalies', async () => {
    const anomalies = await trpc('predictions.anomalies');
    expect(anomalies).toBeDefined();
  });
});

// ─── 25. Message Broker ─────────────────────────────────────────────────────

describe('Message Broker (NATS/Redis)', () => {
  it('should get broker stats', async () => {
    const stats = await trpc('broker.stats');
    expect(stats).toBeDefined();
    expect(stats.backend).toBeDefined();
  });

  it('should list streams', async () => {
    const streams = await trpc('broker.streams');
    expect(Array.isArray(streams)).toBe(true);
  });

  it('should publish to stream', async () => {
    const result = await trpcMutation('broker.publish', {
      stream: 'system',
      subject: 'system.test',
      data: { test: true },
    });
    expect(result).toBeDefined();
  });

  it('should replay messages', async () => {
    const messages = await trpc('broker.replay', { stream: 'system', limit: 10 });
    expect(Array.isArray(messages)).toBe(true);
  });

  it('should manage dead letter queue', async () => {
    const dlq = await trpc('broker.deadLetters');
    expect(Array.isArray(dlq)).toBe(true);
  });
});

// ─── 26. A/B Testing ────────────────────────────────────────────────────────

describe('A/B Testing', () => {
  it('should create an experiment', async () => {
    const experiment = await trpcMutation('abTests.create', {
      name: 'Test Experiment',
      variants: ['gpt-4', 'claude-3'],
      trafficSplit: [50, 50],
    });
    expect(experiment).toBeDefined();
  });

  it('should list experiments', async () => {
    const experiments = await trpc('abTests.list');
    expect(Array.isArray(experiments)).toBe(true);
  });
});

// ─── 27. Training Box ──────────────────────────────────────────────────────

describe('Training Box', () => {
  it('should export training data', async () => {
    const result = await trpc('training.export', { format: 'jsonl' });
    expect(result).toBeDefined();
  });

  it('should get training stats', async () => {
    const stats = await trpc('training.stats');
    expect(stats).toBeDefined();
  });
});

// ─── 28. WebSocket Dashboard ────────────────────────────────────────────────

describe('WebSocket Dashboard', () => {
  it('should accept WebSocket connections', async () => {
    // Test via HTTP upgrade endpoint
    const res = await fetch(`${BASE_URL}/ws/info`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.channels).toBeDefined();
  });

  it('should list available channels', async () => {
    const res = await fetch(`${BASE_URL}/ws/channels`);
    expect(res.status).toBe(200);
    const channels = await res.json();
    expect(Array.isArray(channels)).toBe(true);
    expect(channels.length).toBeGreaterThan(10);
  });
});

// ─── 29. Integration Tests ──────────────────────────────────────────────────

describe('Integration: Full Request Lifecycle', () => {
  it('should process a request through the full pipeline', async () => {
    // 1. Send request
    const routeResult = await trpcMutation('router.route', {
      prompt: 'What is the meaning of life?',
      mode: 'single',
      options: { enableHaluGuard: true, enableMemory: true, enableSignals: true },
    });
    expect(routeResult).toBeDefined();

    // 2. Verify quality was evaluated
    const quality = await trpc('quality.latest');
    expect(quality).toBeDefined();

    // 3. Verify signals were computed
    const signals = await trpc('signals.latest');
    expect(signals).toBeDefined();

    // 4. Verify event was published
    const events = await trpc('eventBus.recent', { channel: 'requests', limit: 1 });
    expect(events.length).toBeGreaterThan(0);
  });

  it('should handle provider failure with retry and fallback', async () => {
    const result = await trpcMutation('router.route', {
      prompt: 'Test resilience',
      mode: 'single',
      options: { forceProvider: 'non-existent-provider' },
    });
    // Should fallback to another provider
    expect(result).toBeDefined();
    expect(result.fallbackUsed).toBe(true);
  });

  it('should respect budget limits', async () => {
    // Set very low budget
    await trpcMutation('budget.setLimit', { daily: 0.001 });

    // Try to route — should be blocked or use cheapest option
    const result = await trpcMutation('router.route', {
      prompt: 'Budget test',
      mode: 'single',
    });
    expect(result.budgetWarning || result.blocked).toBeTruthy();

    // Reset budget
    await trpcMutation('budget.setLimit', { daily: 1000 });
  });
});

// ─── 30. Performance Tests ──────────────────────────────────────────────────

describe('Performance', () => {
  it('should respond within 100ms for health check', async () => {
    const start = Date.now();
    await fetch(`${BASE_URL}/health`);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(100);
  });

  it('should handle 50 concurrent requests', async () => {
    const promises = Array.from({ length: 50 }, (_, i) =>
      fetch(`${BASE_URL}/health`).then(r => r.json())
    );
    const results = await Promise.all(promises);
    expect(results.every(r => r.status === 'ok')).toBe(true);
  });

  it('should return Prometheus metrics within 200ms', async () => {
    const start = Date.now();
    await fetch(`${BASE_URL}/metrics`);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(200);
  });
});
