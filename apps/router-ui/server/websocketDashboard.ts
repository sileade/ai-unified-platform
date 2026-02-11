/**
 * AI Neural Router — WebSocket Real-Time Dashboard
 * 
 * Live streaming of all platform metrics, events, and state changes
 * via WebSocket connections with room-based subscriptions.
 */

import { EventEmitter } from 'events';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface WsClient {
  id: string;
  tenantId?: string;
  subscriptions: Set<string>;
  connectedAt: Date;
  lastPing: Date;
  messagesSent: number;
  send: (data: string) => void;
  close: () => void;
}

export interface WsMessage {
  type: 'subscribe' | 'unsubscribe' | 'ping' | 'command';
  channel?: string;
  channels?: string[];
  payload?: any;
}

export interface WsBroadcast {
  channel: string;
  event: string;
  data: any;
  timestamp: Date;
}

export type DashboardChannel =
  | 'metrics'           // Real-time metrics (CPU, RAM, latency, etc.)
  | 'requests'          // Live request feed
  | 'providers'         // Provider status changes
  | 'discovery'         // Auto-discovery events
  | 'routing'           // Routing decisions
  | 'quality'           // Quality evaluation results
  | 'haluguard'         // Hallucination detection alerts
  | 'budget'            // Budget alerts and updates
  | 'events'            // Event Bus activity
  | 'orchestrator'      // Multi-channel orchestration
  | 'resources'         // Resource intelligence
  | 'memory'            // Conversation memory updates
  | 'signals'           // Signal engine decisions
  | 'finetuning'        // Fine-tuning pipeline progress
  | 'plugins'           // Plugin marketplace activity
  | 'predictions'       // ML predictions updates
  | 'errors'            // Error stream
  | 'all';              // Everything

export interface DashboardSnapshot {
  timestamp: Date;
  system: {
    cpuPercent: number;
    memoryPercent: number;
    gpuPercent: number | null;
    uptime: number;
  };
  requests: {
    totalToday: number;
    perMinute: number;
    avgLatencyMs: number;
    errorRate: number;
    cacheHitRate: number;
  };
  providers: {
    total: number;
    active: number;
    degraded: number;
    offline: number;
  };
  quality: {
    avgScore: number;
    hallucinationsDetected: number;
    qualityTrend: 'up' | 'down' | 'stable';
  };
  budget: {
    spentToday: number;
    dailyLimit: number;
    utilizationPercent: number;
  };
  activeChannels: number;
  connectedClients: number;
}

// ─── WebSocket Dashboard Manager ────────────────────────────────────────────

export class WebSocketDashboard extends EventEmitter {
  private clients: Map<string, WsClient> = new Map();
  private channelSubscribers: Map<string, Set<string>> = new Map();
  private messageBuffer: WsBroadcast[] = [];
  private bufferMaxSize: number = 1000;
  private snapshotInterval: NodeJS.Timer | null = null;
  private pingInterval: NodeJS.Timer | null = null;
  private stats = {
    totalConnections: 0,
    totalMessages: 0,
    totalBroadcasts: 0,
    peakConcurrent: 0,
  };

  constructor() {
    super();
    this.initChannels();
  }

  // ─── Connection Management ────────────────────────────────────────

  addClient(id: string, sendFn: (data: string) => void, closeFn: () => void, tenantId?: string): WsClient {
    const client: WsClient = {
      id,
      tenantId,
      subscriptions: new Set(),
      connectedAt: new Date(),
      lastPing: new Date(),
      messagesSent: 0,
      send: sendFn,
      close: closeFn,
    };

    this.clients.set(id, client);
    this.stats.totalConnections++;
    this.stats.peakConcurrent = Math.max(this.stats.peakConcurrent, this.clients.size);

    // Send welcome message
    this.sendToClient(id, {
      channel: 'system',
      event: 'connected',
      data: {
        clientId: id,
        availableChannels: this.getAvailableChannels(),
        serverTime: new Date(),
      },
      timestamp: new Date(),
    });

    this.emit('client:connected', { clientId: id, tenantId });
    return client;
  }

  removeClient(id: string): void {
    const client = this.clients.get(id);
    if (!client) return;

    // Remove from all channel subscriptions
    for (const channel of client.subscriptions) {
      this.channelSubscribers.get(channel)?.delete(id);
    }

    this.clients.delete(id);
    this.emit('client:disconnected', { clientId: id });
  }

  // ─── Subscriptions ────────────────────────────────────────────────

  handleMessage(clientId: string, message: WsMessage): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    switch (message.type) {
      case 'subscribe':
        this.subscribeClient(clientId, message.channels || (message.channel ? [message.channel] : []));
        break;
      case 'unsubscribe':
        this.unsubscribeClient(clientId, message.channels || (message.channel ? [message.channel] : []));
        break;
      case 'ping':
        client.lastPing = new Date();
        this.sendToClient(clientId, { channel: 'system', event: 'pong', data: { serverTime: new Date() }, timestamp: new Date() });
        break;
      case 'command':
        this.handleCommand(clientId, message.payload);
        break;
    }
  }

  private subscribeClient(clientId: string, channels: string[]): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    for (const channel of channels) {
      if (channel === 'all') {
        for (const ch of this.getAvailableChannels()) {
          client.subscriptions.add(ch);
          if (!this.channelSubscribers.has(ch)) this.channelSubscribers.set(ch, new Set());
          this.channelSubscribers.get(ch)!.add(clientId);
        }
      } else {
        client.subscriptions.add(channel);
        if (!this.channelSubscribers.has(channel)) this.channelSubscribers.set(channel, new Set());
        this.channelSubscribers.get(channel)!.add(clientId);
      }
    }

    this.sendToClient(clientId, {
      channel: 'system',
      event: 'subscribed',
      data: { channels: Array.from(client.subscriptions) },
      timestamp: new Date(),
    });

    // Send recent buffer for subscribed channels
    const recent = this.messageBuffer.filter(m => client.subscriptions.has(m.channel)).slice(-50);
    for (const msg of recent) {
      this.sendToClient(clientId, msg);
    }
  }

  private unsubscribeClient(clientId: string, channels: string[]): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    for (const channel of channels) {
      client.subscriptions.delete(channel);
      this.channelSubscribers.get(channel)?.delete(clientId);
    }

    this.sendToClient(clientId, {
      channel: 'system',
      event: 'unsubscribed',
      data: { channels: Array.from(client.subscriptions) },
      timestamp: new Date(),
    });
  }

  // ─── Broadcasting ─────────────────────────────────────────────────

  broadcast(channel: string, event: string, data: any): void {
    const message: WsBroadcast = { channel, event, data, timestamp: new Date() };

    // Buffer message
    this.messageBuffer.push(message);
    if (this.messageBuffer.length > this.bufferMaxSize) {
      this.messageBuffer.splice(0, this.messageBuffer.length - this.bufferMaxSize);
    }

    // Send to subscribers
    const subscribers = this.channelSubscribers.get(channel);
    if (subscribers) {
      for (const clientId of subscribers) {
        this.sendToClient(clientId, message);
      }
    }

    this.stats.totalBroadcasts++;
    this.emit('broadcast', { channel, event, subscriberCount: subscribers?.size || 0 });
  }

  broadcastMetrics(metrics: Partial<DashboardSnapshot>): void {
    this.broadcast('metrics', 'update', metrics);
  }

  broadcastRequest(request: { id: string; provider: string; model: string; latencyMs: number; quality?: number; cached: boolean; cost: number }): void {
    this.broadcast('requests', 'new', request);
  }

  broadcastProviderStatus(provider: string, status: string, details?: any): void {
    this.broadcast('providers', 'status_change', { provider, status, ...details });
  }

  broadcastAlert(severity: 'info' | 'warning' | 'error' | 'critical', message: string, details?: any): void {
    this.broadcast('errors', severity, { message, ...details });
  }

  // ─── Dashboard Snapshot ───────────────────────────────────────────

  getSnapshot(): DashboardSnapshot {
    return {
      timestamp: new Date(),
      system: { cpuPercent: 0, memoryPercent: 0, gpuPercent: null, uptime: process.uptime() },
      requests: { totalToday: 0, perMinute: 0, avgLatencyMs: 0, errorRate: 0, cacheHitRate: 0 },
      providers: { total: 0, active: 0, degraded: 0, offline: 0 },
      quality: { avgScore: 0, hallucinationsDetected: 0, qualityTrend: 'stable' },
      budget: { spentToday: 0, dailyLimit: 0, utilizationPercent: 0 },
      activeChannels: this.channelSubscribers.size,
      connectedClients: this.clients.size,
    };
  }

  // ─── Commands ─────────────────────────────────────────────────────

  private handleCommand(clientId: string, payload: any): void {
    if (!payload?.command) return;

    switch (payload.command) {
      case 'get_snapshot':
        this.sendToClient(clientId, { channel: 'system', event: 'snapshot', data: this.getSnapshot(), timestamp: new Date() });
        break;
      case 'get_stats':
        this.sendToClient(clientId, { channel: 'system', event: 'stats', data: this.getStats(), timestamp: new Date() });
        break;
      case 'get_buffer':
        const channel = payload.channel;
        const recent = channel
          ? this.messageBuffer.filter(m => m.channel === channel).slice(-100)
          : this.messageBuffer.slice(-100);
        this.sendToClient(clientId, { channel: 'system', event: 'buffer', data: recent, timestamp: new Date() });
        break;
    }
  }

  // ─── Lifecycle ────────────────────────────────────────────────────

  startPeriodicUpdates(intervalMs: number = 5000): void {
    this.snapshotInterval = setInterval(() => {
      this.broadcastMetrics(this.getSnapshot());
    }, intervalMs);

    this.pingInterval = setInterval(() => {
      const staleThreshold = Date.now() - 60000;
      for (const [id, client] of this.clients.entries()) {
        if (client.lastPing.getTime() < staleThreshold) {
          this.removeClient(id);
          client.close();
        }
      }
    }, 30000);
  }

  stopPeriodicUpdates(): void {
    if (this.snapshotInterval) clearInterval(this.snapshotInterval);
    if (this.pingInterval) clearInterval(this.pingInterval);
  }

  // ─── Getters ──────────────────────────────────────────────────────

  getStats() {
    return {
      ...this.stats,
      currentConnections: this.clients.size,
      activeSubscriptions: Array.from(this.channelSubscribers.entries()).map(([ch, subs]) => ({ channel: ch, subscribers: subs.size })),
      bufferSize: this.messageBuffer.length,
    };
  }

  getAvailableChannels(): string[] {
    return ['metrics', 'requests', 'providers', 'discovery', 'routing', 'quality', 'haluguard', 'budget', 'events', 'orchestrator', 'resources', 'memory', 'signals', 'finetuning', 'plugins', 'predictions', 'errors'];
  }

  getConnectedClients(): { id: string; tenantId?: string; subscriptions: string[]; connectedAt: Date; messagesSent: number }[] {
    return Array.from(this.clients.values()).map(c => ({
      id: c.id,
      tenantId: c.tenantId,
      subscriptions: Array.from(c.subscriptions),
      connectedAt: c.connectedAt,
      messagesSent: c.messagesSent,
    }));
  }

  // ─── Private ──────────────────────────────────────────────────────

  private sendToClient(clientId: string, message: WsBroadcast): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    try {
      client.send(JSON.stringify(message));
      client.messagesSent++;
      this.stats.totalMessages++;
    } catch (error) {
      this.removeClient(clientId);
    }
  }

  private initChannels(): void {
    for (const ch of this.getAvailableChannels()) {
      this.channelSubscribers.set(ch, new Set());
    }
  }
}

export function createWebSocketDashboard(): WebSocketDashboard {
  return new WebSocketDashboard();
}
