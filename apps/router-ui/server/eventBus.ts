/**
 * Multi-Channel Event Bus — Core Data Bus
 *
 * High-performance event-driven backbone that connects all modules
 * and enables parallel multi-model communication.
 *
 * ARCHITECTURE:
 *
 *   ┌─────────────────────────────────────────────────────────────┐
 *   │                     EVENT BUS (Core)                         │
 *   │                                                              │
 *   │  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
 *   │  │ Channel   │  │ Channel   │  │ Channel   │  │ Channel   │  │
 *   │  │ provider: │  │ provider: │  │ system:   │  │ user:     │  │
 *   │  │ openai    │  │ ollama    │  │ analytics │  │ session1  │  │
 *   │  └──────────┘  └──────────┘  └──────────┘  └──────────┘   │
 *   │                                                              │
 *   │  ┌──────────────────────────────────────────────────────┐   │
 *   │  │              Message Queue (Priority)                 │   │
 *   │  │  critical > high > normal > low > background          │   │
 *   │  └──────────────────────────────────────────────────────┘   │
 *   │                                                              │
 *   │  ┌──────────────────────────────────────────────────────┐   │
 *   │  │              Backpressure Controller                  │   │
 *   │  │  Monitors queue depth, applies flow control           │   │
 *   │  └──────────────────────────────────────────────────────┘   │
 *   └─────────────────────────────────────────────────────────────┘
 *
 * FEATURES:
 * - Named channels with wildcard subscriptions (provider:*, system:*)
 * - Priority-based message queue (5 levels)
 * - Backpressure: pauses producers when consumers can't keep up
 * - Dead letter queue for failed messages
 * - Message TTL and expiration
 * - Metrics: throughput, latency, queue depth per channel
 * - Replay: re-emit recent messages for late subscribers
 * - Middleware pipeline: transform/filter messages before delivery
 */

import { logger } from "./eventLogger";

// ─── Types ─────────────────────────────────────────────────────────

export type EventPriority = "critical" | "high" | "normal" | "low" | "background";

export interface BusMessage<T = any> {
  id: string;
  channel: string;
  event: string;
  payload: T;
  priority: EventPriority;
  source: string;            // module that emitted the message
  correlationId?: string;    // links related messages across channels
  replyTo?: string;          // channel to send response to
  ttlMs?: number;            // time-to-live in ms (null = no expiry)
  timestamp: number;
  metadata?: Record<string, any>;
}

export interface Subscription {
  id: string;
  pattern: string;           // channel pattern (supports wildcards: "provider:*")
  handler: (message: BusMessage) => Promise<void> | void;
  filter?: (message: BusMessage) => boolean;
  priority?: EventPriority;  // only receive messages of this priority or higher
  maxConcurrent?: number;    // max concurrent handler executions
  module: string;            // subscribing module name
  createdAt: number;
}

export interface ChannelStats {
  channel: string;
  messageCount: number;
  subscriberCount: number;
  avgLatencyMs: number;
  errorCount: number;
  lastMessageAt: number | null;
  queueDepth: number;
  throughputPerSec: number;
}

export type BusMiddleware = (
  message: BusMessage,
  next: () => Promise<void>
) => Promise<void>;

// ─── Priority Ordering ─────────────────────────────────────────────

const PRIORITY_ORDER: Record<EventPriority, number> = {
  critical: 0,
  high: 1,
  normal: 2,
  low: 3,
  background: 4,
};

// ─── Configuration ─────────────────────────────────────────────────

export interface EventBusConfig {
  maxQueueSize: number;              // max messages in queue before backpressure (default 10000)
  maxDeadLetterSize: number;         // max dead letter queue size (default 1000)
  defaultTtlMs: number;             // default message TTL (default 60000 = 1 min)
  replayBufferSize: number;          // messages to keep for replay (default 100 per channel)
  backpressureThreshold: number;     // queue depth % to trigger backpressure (default 0.8)
  backpressureResumeThreshold: number; // queue depth % to resume (default 0.5)
  maxRetries: number;                // max handler retries before dead letter (default 3)
  retryDelayMs: number;              // delay between retries (default 1000)
  metricsIntervalMs: number;         // metrics calculation interval (default 5000)
  enableLogging: boolean;
}

const DEFAULT_CONFIG: EventBusConfig = {
  maxQueueSize: 10000,
  maxDeadLetterSize: 1000,
  defaultTtlMs: 60000,
  replayBufferSize: 100,
  backpressureThreshold: 0.8,
  backpressureResumeThreshold: 0.5,
  maxRetries: 3,
  retryDelayMs: 1000,
  metricsIntervalMs: 5000,
  enableLogging: true,
};

// ─── Event Bus Singleton ───────────────────────────────────────────

class EventBus {
  private config: EventBusConfig;
  private subscriptions: Map<string, Subscription> = new Map();
  private channels: Map<string, {
    messages: BusMessage[];
    replayBuffer: BusMessage[];
    stats: ChannelStats;
  }> = new Map();
  private messageQueue: BusMessage[] = [];
  private deadLetterQueue: BusMessage[] = [];
  private middlewares: BusMiddleware[] = [];
  private processing = false;
  private backpressureActive = false;
  private metricsLoop: ReturnType<typeof setInterval> | null = null;
  private processingLoop: ReturnType<typeof setInterval> | null = null;

  // Concurrency tracking per subscription
  private activeConcurrency: Map<string, number> = new Map();

  // Global metrics
  private totalPublished = 0;
  private totalDelivered = 0;
  private totalFailed = 0;
  private totalDropped = 0;
  private startTime = Date.now();

  constructor(customConfig?: Partial<EventBusConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...customConfig };
  }

  // ─── Lifecycle ─────────────────────────────────────────────────

  start(): void {
    if (this.processingLoop) return;

    this.processingLoop = setInterval(() => this.processQueue(), 1);
    this.metricsLoop = setInterval(() => this.calculateMetrics(), this.config.metricsIntervalMs);

    if (this.config.enableLogging) {
      logger.info("event-bus", "started", `Event Bus started (queue max: ${this.config.maxQueueSize})`);
    }
  }

  stop(): void {
    if (this.processingLoop) { clearInterval(this.processingLoop); this.processingLoop = null; }
    if (this.metricsLoop) { clearInterval(this.metricsLoop); this.metricsLoop = null; }
    this.processing = false;
    if (this.config.enableLogging) {
      logger.info("event-bus", "stopped", `Event Bus stopped (delivered: ${this.totalDelivered}, failed: ${this.totalFailed})`);
    }
  }

  isRunning(): boolean {
    return this.processingLoop !== null;
  }

  // ─── Publish ───────────────────────────────────────────────────

  /**
   * Publish a message to a channel.
   * Returns false if backpressure is active and message was dropped.
   */
  publish<T = any>(
    channel: string,
    event: string,
    payload: T,
    options?: {
      priority?: EventPriority;
      source?: string;
      correlationId?: string;
      replyTo?: string;
      ttlMs?: number;
      metadata?: Record<string, any>;
    }
  ): { published: boolean; messageId: string; backpressure: boolean } {
    const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    // Backpressure check
    if (this.backpressureActive && (options?.priority || "normal") !== "critical") {
      this.totalDropped++;
      return { published: false, messageId, backpressure: true };
    }

    const message: BusMessage<T> = {
      id: messageId,
      channel,
      event,
      payload,
      priority: options?.priority || "normal",
      source: options?.source || "unknown",
      correlationId: options?.correlationId,
      replyTo: options?.replyTo,
      ttlMs: options?.ttlMs || this.config.defaultTtlMs,
      timestamp: Date.now(),
      metadata: options?.metadata,
    };

    // Insert into priority queue
    this.insertByPriority(message);
    this.totalPublished++;

    // Update channel
    this.ensureChannel(channel);
    const ch = this.channels.get(channel)!;
    ch.stats.messageCount++;
    ch.stats.lastMessageAt = Date.now();

    // Add to replay buffer
    ch.replayBuffer.push(message);
    if (ch.replayBuffer.length > this.config.replayBufferSize) {
      ch.replayBuffer.shift();
    }

    // Check backpressure
    if (this.messageQueue.length >= this.config.maxQueueSize * this.config.backpressureThreshold) {
      this.backpressureActive = true;
      if (this.config.enableLogging) {
        logger.warn("event-bus", "backpressure.activated",
          `Queue depth ${this.messageQueue.length}/${this.config.maxQueueSize}`);
      }
    }

    return { published: true, messageId, backpressure: this.backpressureActive };
  }

  /**
   * Publish and wait for a response on the replyTo channel.
   */
  async request<TReq = any, TRes = any>(
    channel: string,
    event: string,
    payload: TReq,
    options?: {
      timeoutMs?: number;
      priority?: EventPriority;
      source?: string;
      correlationId?: string;
    }
  ): Promise<TRes> {
    const replyChannel = `_reply:${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const timeout = options?.timeoutMs || 30000;

    return new Promise<TRes>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.unsubscribe(subId);
        reject(new Error(`Request timeout after ${timeout}ms on ${channel}:${event}`));
      }, timeout);

      const subId = this.subscribe(replyChannel, async (msg) => {
        clearTimeout(timer);
        this.unsubscribe(subId);
        resolve(msg.payload as TRes);
      }, { module: "request-reply" });

      this.publish(channel, event, payload, {
        ...options,
        replyTo: replyChannel,
      });
    });
  }

  /**
   * Fan-out: publish the same message to multiple channels simultaneously.
   */
  fanOut<T = any>(
    channels: string[],
    event: string,
    payload: T,
    options?: {
      priority?: EventPriority;
      source?: string;
      correlationId?: string;
      ttlMs?: number;
    }
  ): { published: number; dropped: number; correlationId: string } {
    const correlationId = options?.correlationId || `fanout_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let published = 0;
    let dropped = 0;

    for (const channel of channels) {
      const result = this.publish(channel, event, payload, {
        ...options,
        correlationId,
      });
      if (result.published) published++;
      else dropped++;
    }

    return { published, dropped, correlationId };
  }

  // ─── Subscribe ─────────────────────────────────────────────────

  /**
   * Subscribe to a channel pattern. Supports wildcards:
   * - "provider:openai" — exact match
   * - "provider:*" — all provider channels
   * - "*" — all channels
   */
  subscribe(
    pattern: string,
    handler: (message: BusMessage) => Promise<void> | void,
    options?: {
      filter?: (message: BusMessage) => boolean;
      priority?: EventPriority;
      maxConcurrent?: number;
      module?: string;
    }
  ): string {
    const id = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const subscription: Subscription = {
      id,
      pattern,
      handler,
      filter: options?.filter,
      priority: options?.priority,
      maxConcurrent: options?.maxConcurrent || 10,
      module: options?.module || "unknown",
      createdAt: Date.now(),
    };

    this.subscriptions.set(id, subscription);
    this.activeConcurrency.set(id, 0);

    // Update channel subscriber count
    for (const [, ch] of this.channels) {
      if (this.matchPattern(ch.stats.channel, pattern)) {
        ch.stats.subscriberCount++;
      }
    }

    return id;
  }

  /**
   * Unsubscribe by subscription ID.
   */
  unsubscribe(subscriptionId: string): boolean {
    const sub = this.subscriptions.get(subscriptionId);
    if (!sub) return false;

    this.subscriptions.delete(subscriptionId);
    this.activeConcurrency.delete(subscriptionId);

    // Update channel subscriber count
    for (const [, ch] of this.channels) {
      if (this.matchPattern(ch.stats.channel, sub.pattern)) {
        ch.stats.subscriberCount = Math.max(0, ch.stats.subscriberCount - 1);
      }
    }

    return true;
  }

  /**
   * Subscribe to collect responses from a fan-out operation.
   * Returns a promise that resolves when all expected responses arrive or timeout.
   */
  async fanIn<T = any>(
    correlationId: string,
    expectedCount: number,
    options?: {
      timeoutMs?: number;
      minResponses?: number;  // resolve early if we get at least this many
    }
  ): Promise<{ responses: BusMessage<T>[]; timedOut: boolean; missing: number }> {
    const timeout = options?.timeoutMs || 30000;
    const minResponses = options?.minResponses || expectedCount;
    const responses: BusMessage<T>[] = [];

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.unsubscribe(subId);
        resolve({
          responses,
          timedOut: true,
          missing: expectedCount - responses.length,
        });
      }, timeout);

      const subId = this.subscribe("*", async (msg) => {
        if (msg.correlationId === correlationId) {
          responses.push(msg as BusMessage<T>);
          if (responses.length >= minResponses) {
            clearTimeout(timer);
            this.unsubscribe(subId);
            resolve({
              responses,
              timedOut: false,
              missing: expectedCount - responses.length,
            });
          }
        }
      }, { module: "fan-in-collector" });
    });
  }

  // ─── Middleware ─────────────────────────────────────────────────

  /**
   * Add middleware to the processing pipeline.
   * Middlewares execute in order for every message before delivery.
   */
  use(middleware: BusMiddleware): void {
    this.middlewares.push(middleware);
  }

  // ─── Replay ────────────────────────────────────────────────────

  /**
   * Replay recent messages from a channel to a specific subscriber.
   */
  replay(channel: string, subscriptionId: string, count?: number): number {
    const ch = this.channels.get(channel);
    const sub = this.subscriptions.get(subscriptionId);
    if (!ch || !sub) return 0;

    const messages = count ? ch.replayBuffer.slice(-count) : ch.replayBuffer;
    let replayed = 0;

    for (const msg of messages) {
      if (this.matchPattern(msg.channel, sub.pattern)) {
        try {
          sub.handler(msg);
          replayed++;
        } catch { /* skip failed replays */ }
      }
    }

    return replayed;
  }

  // ─── Queue Processing ──────────────────────────────────────────

  private async processQueue(): Promise<void> {
    if (this.processing || this.messageQueue.length === 0) return;
    this.processing = true;

    try {
      // Process batch of messages
      const batchSize = Math.min(50, this.messageQueue.length);

      for (let i = 0; i < batchSize; i++) {
        const message = this.messageQueue.shift();
        if (!message) break;

        // Check TTL
        if (message.ttlMs && Date.now() - message.timestamp > message.ttlMs) {
          this.totalDropped++;
          continue;
        }

        // Run middleware pipeline
        let middlewareOk = true;
        try {
          await this.runMiddlewares(message);
        } catch {
          middlewareOk = false;
        }

        if (!middlewareOk) continue;

        // Find matching subscribers
        const matchingSubs = Array.from(this.subscriptions.values()).filter(sub => {
          if (!this.matchPattern(message.channel, sub.pattern)) return false;
          if (sub.priority && PRIORITY_ORDER[message.priority] > PRIORITY_ORDER[sub.priority]) return false;
          if (sub.filter && !sub.filter(message)) return false;

          // Concurrency check
          const active = this.activeConcurrency.get(sub.id) || 0;
          if (active >= (sub.maxConcurrent || 10)) return false;

          return true;
        });

        // Deliver to all matching subscribers
        const deliveryStart = Date.now();

        for (const sub of matchingSubs) {
          this.activeConcurrency.set(sub.id, (this.activeConcurrency.get(sub.id) || 0) + 1);

          this.deliverWithRetry(message, sub).then(() => {
            this.totalDelivered++;
            this.activeConcurrency.set(sub.id, Math.max(0, (this.activeConcurrency.get(sub.id) || 1) - 1));

            // Update channel latency
            const ch = this.channels.get(message.channel);
            if (ch) {
              const latency = Date.now() - deliveryStart;
              ch.stats.avgLatencyMs = ch.stats.avgLatencyMs * 0.9 + latency * 0.1;
            }
          }).catch(() => {
            this.totalFailed++;
            this.activeConcurrency.set(sub.id, Math.max(0, (this.activeConcurrency.get(sub.id) || 1) - 1));

            // Dead letter
            this.deadLetterQueue.push(message);
            if (this.deadLetterQueue.length > this.config.maxDeadLetterSize) {
              this.deadLetterQueue.shift();
            }

            const ch = this.channels.get(message.channel);
            if (ch) ch.stats.errorCount++;
          });
        }
      }

      // Check backpressure release
      if (this.backpressureActive &&
          this.messageQueue.length <= this.config.maxQueueSize * this.config.backpressureResumeThreshold) {
        this.backpressureActive = false;
        if (this.config.enableLogging) {
          logger.info("event-bus", "backpressure.released",
            `Queue depth ${this.messageQueue.length}/${this.config.maxQueueSize}`);
        }
      }

    } finally {
      this.processing = false;
    }
  }

  private async deliverWithRetry(message: BusMessage, sub: Subscription, attempt = 0): Promise<void> {
    try {
      await sub.handler(message);
    } catch (error) {
      if (attempt < this.config.maxRetries) {
        await new Promise(r => setTimeout(r, this.config.retryDelayMs * (attempt + 1)));
        return this.deliverWithRetry(message, sub, attempt + 1);
      }
      throw error;
    }
  }

  private async runMiddlewares(message: BusMessage): Promise<void> {
    let index = 0;
    const next = async (): Promise<void> => {
      if (index < this.middlewares.length) {
        const mw = this.middlewares[index++];
        await mw(message, next);
      }
    };
    await next();
  }

  // ─── Pattern Matching ──────────────────────────────────────────

  private matchPattern(channel: string, pattern: string): boolean {
    if (pattern === "*") return true;
    if (pattern === channel) return true;

    // Wildcard matching: "provider:*" matches "provider:openai"
    if (pattern.endsWith(":*")) {
      const prefix = pattern.slice(0, -1); // "provider:"
      return channel.startsWith(prefix);
    }

    // Double wildcard: "**" matches everything (same as "*")
    if (pattern === "**") return true;

    return false;
  }

  // ─── Channel Management ────────────────────────────────────────

  private ensureChannel(name: string): void {
    if (!this.channels.has(name)) {
      this.channels.set(name, {
        messages: [],
        replayBuffer: [],
        stats: {
          channel: name,
          messageCount: 0,
          subscriberCount: 0,
          avgLatencyMs: 0,
          errorCount: 0,
          lastMessageAt: null,
          queueDepth: 0,
          throughputPerSec: 0,
        },
      });
    }
  }

  private insertByPriority(message: BusMessage): void {
    const msgPriority = PRIORITY_ORDER[message.priority];

    // Find insertion point (maintain priority order)
    let insertAt = this.messageQueue.length;
    for (let i = this.messageQueue.length - 1; i >= 0; i--) {
      if (PRIORITY_ORDER[this.messageQueue[i].priority] <= msgPriority) {
        insertAt = i + 1;
        break;
      }
      if (i === 0) insertAt = 0;
    }

    this.messageQueue.splice(insertAt, 0, message);

    // Enforce max queue size
    if (this.messageQueue.length > this.config.maxQueueSize) {
      // Drop lowest priority messages from the end
      this.messageQueue.pop();
      this.totalDropped++;
    }
  }

  // ─── Metrics ───────────────────────────────────────────────────

  private calculateMetrics(): void {
    const now = Date.now();
    const elapsed = (now - this.startTime) / 1000;

    for (const [, ch] of this.channels) {
      ch.stats.queueDepth = this.messageQueue.filter(m => m.channel === ch.stats.channel).length;
      ch.stats.throughputPerSec = elapsed > 0 ? ch.stats.messageCount / elapsed : 0;
    }
  }

  // ─── Query APIs ────────────────────────────────────────────────

  getChannels(): ChannelStats[] {
    return Array.from(this.channels.values()).map(ch => ({ ...ch.stats }));
  }

  getChannel(name: string): ChannelStats | null {
    const ch = this.channels.get(name);
    return ch ? { ...ch.stats } : null;
  }

  getSubscriptions(): Array<{ id: string; pattern: string; module: string; active: number; createdAt: number }> {
    return Array.from(this.subscriptions.values()).map(sub => ({
      id: sub.id,
      pattern: sub.pattern,
      module: sub.module,
      active: this.activeConcurrency.get(sub.id) || 0,
      createdAt: sub.createdAt,
    }));
  }

  getDeadLetters(limit = 50): BusMessage[] {
    return this.deadLetterQueue.slice(-limit);
  }

  retryDeadLetter(messageId: string): boolean {
    const idx = this.deadLetterQueue.findIndex(m => m.id === messageId);
    if (idx === -1) return false;
    const msg = this.deadLetterQueue.splice(idx, 1)[0];
    this.insertByPriority(msg);
    return true;
  }

  getStats(): {
    running: boolean;
    totalPublished: number;
    totalDelivered: number;
    totalFailed: number;
    totalDropped: number;
    deliveryRate: number;
    queueDepth: number;
    channelCount: number;
    subscriptionCount: number;
    deadLetterCount: number;
    backpressureActive: boolean;
    uptimeSeconds: number;
    messagesPerSecond: number;
  } {
    const uptime = (Date.now() - this.startTime) / 1000;
    return {
      running: this.isRunning(),
      totalPublished: this.totalPublished,
      totalDelivered: this.totalDelivered,
      totalFailed: this.totalFailed,
      totalDropped: this.totalDropped,
      deliveryRate: this.totalPublished > 0 ? this.totalDelivered / this.totalPublished : 0,
      queueDepth: this.messageQueue.length,
      channelCount: this.channels.size,
      subscriptionCount: this.subscriptions.size,
      deadLetterCount: this.deadLetterQueue.length,
      backpressureActive: this.backpressureActive,
      uptimeSeconds: uptime,
      messagesPerSecond: uptime > 0 ? this.totalPublished / uptime : 0,
    };
  }

  updateConfig(updates: Partial<EventBusConfig>): EventBusConfig {
    this.config = { ...this.config, ...updates };
    return this.config;
  }

  getConfig(): EventBusConfig {
    return { ...this.config };
  }

  /**
   * Drain: wait for all queued messages to be processed.
   */
  async drain(timeoutMs = 10000): Promise<{ drained: boolean; remaining: number }> {
    const start = Date.now();
    while (this.messageQueue.length > 0 && Date.now() - start < timeoutMs) {
      await new Promise(r => setTimeout(r, 10));
    }
    return {
      drained: this.messageQueue.length === 0,
      remaining: this.messageQueue.length,
    };
  }

  /**
   * Flush: clear all queues and reset state.
   */
  flush(): void {
    this.messageQueue = [];
    this.deadLetterQueue = [];
    for (const [, ch] of this.channels) {
      ch.messages = [];
      ch.replayBuffer = [];
    }
    this.backpressureActive = false;
  }
}

// ─── Singleton Instance ────────────────────────────────────────────

export const bus = new EventBus();

// ─── Convenience Exports ───────────────────────────────────────────

export const startBus = (config?: Partial<EventBusConfig>) => {
  if (config) bus.updateConfig(config);
  bus.start();
};
export const stopBus = () => bus.stop();
export const isBusRunning = () => bus.isRunning();
export const publish = bus.publish.bind(bus);
export const subscribe = bus.subscribe.bind(bus);
export const unsubscribe = bus.unsubscribe.bind(bus);
export const fanOut = bus.fanOut.bind(bus);
export const fanIn = bus.fanIn.bind(bus);
export const requestReply = bus.request.bind(bus);
export const useBusMiddleware = bus.use.bind(bus);
export const replayChannel = bus.replay.bind(bus);
export const getBusChannels = bus.getChannels.bind(bus);
export const getBusChannel = bus.getChannel.bind(bus);
export const getBusSubscriptions = bus.getSubscriptions.bind(bus);
export const getBusDeadLetters = bus.getDeadLetters.bind(bus);
export const retryDeadLetter = bus.retryDeadLetter.bind(bus);
export const getBusStats = bus.getStats.bind(bus);
export const updateBusConfig = bus.updateConfig.bind(bus);
export const getBusConfig = bus.getConfig.bind(bus);
export const drainBus = bus.drain.bind(bus);
export const flushBus = bus.flush.bind(bus);

// ─── Pre-defined Channel Names ─────────────────────────────────────

export const CHANNELS = {
  // Provider channels
  PROVIDER: (name: string) => `provider:${name}`,
  PROVIDER_ALL: "provider:*",

  // System channels
  SYSTEM_HEALTH: "system:health",
  SYSTEM_ANALYTICS: "system:analytics",
  SYSTEM_ALERTS: "system:alerts",
  SYSTEM_DISCOVERY: "system:discovery",

  // Module channels
  MODULE_ROUTER: "module:router",
  MODULE_HALUGUARD: "module:haluguard",
  MODULE_MEMORY: "module:memory",
  MODULE_RESOURCES: "module:resources",
  MODULE_OPTIMIZER: "module:optimizer",
  MODULE_DISTRIBUTOR: "module:distributor",
  MODULE_DISCOVERY: "module:discovery",
  MODULE_FINETUNING: "module:finetuning",

  // Orchestration channels
  ORCH_REQUEST: "orch:request",
  ORCH_RESPONSE: "orch:response",
  ORCH_AGGREGATE: "orch:aggregate",

  // User channels
  USER: (userId: string) => `user:${userId}`,
  USER_ALL: "user:*",
} as const;

// ─── Pre-defined Events ────────────────────────────────────────────

export const EVENTS = {
  // Provider events
  PROVIDER_CONNECTED: "provider.connected",
  PROVIDER_DISCONNECTED: "provider.disconnected",
  PROVIDER_ERROR: "provider.error",
  PROVIDER_RESPONSE: "provider.response",
  PROVIDER_HEALTH_CHANGED: "provider.health_changed",

  // Request lifecycle
  REQUEST_RECEIVED: "request.received",
  REQUEST_ROUTED: "request.routed",
  REQUEST_COMPLETED: "request.completed",
  REQUEST_FAILED: "request.failed",

  // Orchestration events
  ORCH_FAN_OUT: "orch.fan_out",
  ORCH_RESPONSE_IN: "orch.response_in",
  ORCH_AGGREGATE_READY: "orch.aggregate_ready",
  ORCH_BEST_SELECTED: "orch.best_selected",

  // System events
  RESOURCE_ALERT: "resource.alert",
  OPTIMIZATION_APPLIED: "optimization.applied",
  DISCOVERY_FOUND: "discovery.found",
  DISCOVERY_CONNECTED: "discovery.connected",
  REBALANCE_COMPLETE: "rebalance.complete",
} as const;
