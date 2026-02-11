/**
 * AI Neural Router — Plugin Marketplace
 * 
 * Dynamic plugin system with marketplace for extending platform capabilities.
 * Supports: custom routers, analyzers, providers, transformers, webhooks.
 */

import { EventEmitter } from 'events';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  license: string;
  category: PluginCategory;
  tags: string[];
  entryPoint: string;
  dependencies: Record<string, string>;
  permissions: PluginPermission[];
  config: PluginConfigSchema[];
  minPlatformVersion: string;
  homepage?: string;
  repository?: string;
  icon?: string;
}

export type PluginCategory =
  | 'router'        // Custom routing strategies
  | 'analyzer'      // Request/response analyzers
  | 'provider'      // New AI provider integrations
  | 'transformer'   // Prompt/response transformers
  | 'webhook'       // Custom webhook handlers
  | 'monitor'       // Monitoring & alerting
  | 'security'      // Security & compliance
  | 'integration'   // External service integrations
  | 'ui'            // UI extensions
  | 'other';

export type PluginPermission =
  | 'read:requests'
  | 'write:requests'
  | 'read:providers'
  | 'write:providers'
  | 'read:config'
  | 'write:config'
  | 'network:outbound'
  | 'filesystem:read'
  | 'filesystem:write'
  | 'execute:shell';

export interface PluginConfigSchema {
  key: string;
  type: 'string' | 'number' | 'boolean' | 'select';
  label: string;
  description: string;
  default?: any;
  required: boolean;
  options?: string[]; // for select type
}

export interface InstalledPlugin {
  manifest: PluginManifest;
  status: 'active' | 'inactive' | 'error' | 'updating';
  installedAt: Date;
  updatedAt: Date;
  config: Record<string, any>;
  stats: PluginStats;
  error?: string;
}

export interface PluginStats {
  invocations: number;
  errors: number;
  avgLatencyMs: number;
  lastInvoked?: Date;
  memoryUsageMb: number;
}

export interface MarketplaceEntry {
  manifest: PluginManifest;
  downloads: number;
  rating: number;
  reviews: number;
  verified: boolean;
  featured: boolean;
  publishedAt: Date;
  updatedAt: Date;
  size: number;
  checksumSha256: string;
}

export interface PluginHook {
  name: string;
  phase: 'pre-route' | 'post-route' | 'pre-analyze' | 'post-analyze' | 'pre-response' | 'post-response' | 'on-error' | 'on-event';
  priority: number;
  handler: (context: PluginContext) => Promise<PluginContext>;
}

export interface PluginContext {
  requestId: string;
  prompt?: string;
  response?: string;
  provider?: string;
  model?: string;
  metadata: Record<string, any>;
  config: Record<string, any>;
  abort: boolean;
  modifiedPrompt?: string;
  modifiedResponse?: string;
}

// ─── Plugin Sandbox ─────────────────────────────────────────────────────────

class PluginSandbox {
  private permissions: Set<PluginPermission>;
  private memoryLimit: number;
  private timeoutMs: number;

  constructor(permissions: PluginPermission[], memoryLimitMb: number = 128, timeoutMs: number = 5000) {
    this.permissions = new Set(permissions);
    this.memoryLimit = memoryLimitMb;
    this.timeoutMs = timeoutMs;
  }

  checkPermission(permission: PluginPermission): boolean {
    return this.permissions.has(permission);
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Plugin execution timeout')), this.timeoutMs);
      fn().then((result) => { clearTimeout(timer); resolve(result); })
        .catch((err) => { clearTimeout(timer); reject(err); });
    });
  }
}

// ─── Plugin Marketplace Manager ─────────────────────────────────────────────

export class PluginMarketplace extends EventEmitter {
  private installed: Map<string, InstalledPlugin> = new Map();
  private hooks: Map<string, PluginHook[]> = new Map();
  private sandboxes: Map<string, PluginSandbox> = new Map();
  private registry: MarketplaceEntry[] = [];
  private registryUrl: string;

  constructor(registryUrl: string = 'https://plugins.ai-router.dev') {
    super();
    this.registryUrl = registryUrl;
    this.initBuiltinPlugins();
  }

  // ─── Registry ───────────────────────────────────────────────────────

  async refreshRegistry(): Promise<MarketplaceEntry[]> {
    try {
      // In production: fetch from registry URL
      // For now: return built-in registry
      this.registry = this.getBuiltinRegistry();
      this.emit('registry:refreshed', { count: this.registry.length });
      return this.registry;
    } catch (error) {
      this.emit('registry:error', { error });
      return this.registry;
    }
  }

  searchPlugins(query: string, category?: PluginCategory): MarketplaceEntry[] {
    const q = query.toLowerCase();
    return this.registry.filter(entry => {
      const matchQuery = !query || 
        entry.manifest.name.toLowerCase().includes(q) ||
        entry.manifest.description.toLowerCase().includes(q) ||
        entry.manifest.tags.some(t => t.toLowerCase().includes(q));
      const matchCategory = !category || entry.manifest.category === category;
      return matchQuery && matchCategory;
    });
  }

  getFeatured(): MarketplaceEntry[] {
    return this.registry.filter(e => e.featured).sort((a, b) => b.downloads - a.downloads);
  }

  getPopular(limit: number = 20): MarketplaceEntry[] {
    return [...this.registry].sort((a, b) => b.downloads - a.downloads).slice(0, limit);
  }

  getByCategory(category: PluginCategory): MarketplaceEntry[] {
    return this.registry.filter(e => e.manifest.category === category);
  }

  // ─── Installation ───────────────────────────────────────────────────

  async installPlugin(pluginId: string, config?: Record<string, any>): Promise<InstalledPlugin> {
    const entry = this.registry.find(e => e.manifest.id === pluginId);
    if (!entry) throw new Error(`Plugin ${pluginId} not found in registry`);
    if (this.installed.has(pluginId)) throw new Error(`Plugin ${pluginId} already installed`);

    // Validate config against schema
    const validatedConfig = this.validateConfig(entry.manifest.config, config || {});

    // Create sandbox
    const sandbox = new PluginSandbox(entry.manifest.permissions);
    this.sandboxes.set(pluginId, sandbox);

    const plugin: InstalledPlugin = {
      manifest: entry.manifest,
      status: 'active',
      installedAt: new Date(),
      updatedAt: new Date(),
      config: validatedConfig,
      stats: { invocations: 0, errors: 0, avgLatencyMs: 0, memoryUsageMb: 0 },
    };

    this.installed.set(pluginId, plugin);

    // Register hooks from built-in plugin definitions
    this.registerPluginHooks(pluginId, entry.manifest);

    this.emit('plugin:installed', { pluginId, manifest: entry.manifest });
    return plugin;
  }

  async uninstallPlugin(pluginId: string): Promise<void> {
    if (!this.installed.has(pluginId)) throw new Error(`Plugin ${pluginId} not installed`);

    // Remove hooks
    for (const [phase, hooks] of this.hooks.entries()) {
      this.hooks.set(phase, hooks.filter(h => !h.name.startsWith(pluginId)));
    }

    this.sandboxes.delete(pluginId);
    this.installed.delete(pluginId);
    this.emit('plugin:uninstalled', { pluginId });
  }

  async updatePlugin(pluginId: string): Promise<InstalledPlugin> {
    const current = this.installed.get(pluginId);
    if (!current) throw new Error(`Plugin ${pluginId} not installed`);

    const entry = this.registry.find(e => e.manifest.id === pluginId);
    if (!entry) throw new Error(`Plugin ${pluginId} not found in registry`);

    if (entry.manifest.version === current.manifest.version) {
      throw new Error(`Plugin ${pluginId} is already up to date`);
    }

    current.status = 'updating';
    this.installed.set(pluginId, current);

    // Re-register with new version
    await this.uninstallPlugin(pluginId);
    return this.installPlugin(pluginId, current.config);
  }

  // ─── Plugin Execution ───────────────────────────────────────────────

  async executeHooks(phase: string, context: PluginContext): Promise<PluginContext> {
    const hooks = this.hooks.get(phase) || [];
    const sorted = [...hooks].sort((a, b) => a.priority - b.priority);

    let ctx = { ...context };
    for (const hook of sorted) {
      const pluginId = hook.name.split(':')[0];
      const plugin = this.installed.get(pluginId);
      if (!plugin || plugin.status !== 'active') continue;

      const sandbox = this.sandboxes.get(pluginId);
      if (!sandbox) continue;

      const start = Date.now();
      try {
        ctx = await sandbox.execute(() => hook.handler({ ...ctx, config: plugin.config }));
        plugin.stats.invocations++;
        plugin.stats.avgLatencyMs = (plugin.stats.avgLatencyMs * (plugin.stats.invocations - 1) + (Date.now() - start)) / plugin.stats.invocations;
        plugin.stats.lastInvoked = new Date();
      } catch (error: any) {
        plugin.stats.errors++;
        plugin.error = error.message;
        this.emit('plugin:error', { pluginId, phase, error: error.message });
        // Don't break chain — continue with other plugins
      }

      if (ctx.abort) break;
    }

    return ctx;
  }

  // ─── Configuration ──────────────────────────────────────────────────

  updatePluginConfig(pluginId: string, config: Record<string, any>): InstalledPlugin {
    const plugin = this.installed.get(pluginId);
    if (!plugin) throw new Error(`Plugin ${pluginId} not installed`);

    plugin.config = this.validateConfig(plugin.manifest.config, config);
    plugin.updatedAt = new Date();
    this.installed.set(pluginId, plugin);
    this.emit('plugin:config-updated', { pluginId, config: plugin.config });
    return plugin;
  }

  togglePlugin(pluginId: string, active: boolean): InstalledPlugin {
    const plugin = this.installed.get(pluginId);
    if (!plugin) throw new Error(`Plugin ${pluginId} not installed`);

    plugin.status = active ? 'active' : 'inactive';
    this.installed.set(pluginId, plugin);
    this.emit('plugin:toggled', { pluginId, active });
    return plugin;
  }

  // ─── Getters ────────────────────────────────────────────────────────

  getInstalled(): InstalledPlugin[] {
    return Array.from(this.installed.values());
  }

  getPlugin(pluginId: string): InstalledPlugin | undefined {
    return this.installed.get(pluginId);
  }

  getStats(): {
    installed: number;
    active: number;
    totalInvocations: number;
    totalErrors: number;
    registrySize: number;
  } {
    const plugins = this.getInstalled();
    return {
      installed: plugins.length,
      active: plugins.filter(p => p.status === 'active').length,
      totalInvocations: plugins.reduce((sum, p) => sum + p.stats.invocations, 0),
      totalErrors: plugins.reduce((sum, p) => sum + p.stats.errors, 0),
      registrySize: this.registry.length,
    };
  }

  // ─── Private ────────────────────────────────────────────────────────

  private validateConfig(schema: PluginConfigSchema[], config: Record<string, any>): Record<string, any> {
    const result: Record<string, any> = {};
    for (const field of schema) {
      if (config[field.key] !== undefined) {
        result[field.key] = config[field.key];
      } else if (field.default !== undefined) {
        result[field.key] = field.default;
      } else if (field.required) {
        throw new Error(`Missing required config: ${field.key}`);
      }
    }
    return result;
  }

  private registerPluginHooks(pluginId: string, manifest: PluginManifest): void {
    // Register default hooks based on category
    const hookDefs = this.getDefaultHooks(pluginId, manifest.category);
    for (const hook of hookDefs) {
      const phase = hook.phase;
      if (!this.hooks.has(phase)) this.hooks.set(phase, []);
      this.hooks.get(phase)!.push(hook);
    }
  }

  private getDefaultHooks(pluginId: string, category: PluginCategory): PluginHook[] {
    const hooks: PluginHook[] = [];

    switch (category) {
      case 'transformer':
        hooks.push({
          name: `${pluginId}:transform-prompt`,
          phase: 'pre-route',
          priority: 50,
          handler: async (ctx) => ctx,
        });
        hooks.push({
          name: `${pluginId}:transform-response`,
          phase: 'post-response',
          priority: 50,
          handler: async (ctx) => ctx,
        });
        break;
      case 'analyzer':
        hooks.push({
          name: `${pluginId}:analyze`,
          phase: 'post-analyze',
          priority: 50,
          handler: async (ctx) => ctx,
        });
        break;
      case 'security':
        hooks.push({
          name: `${pluginId}:security-check`,
          phase: 'pre-route',
          priority: 10, // High priority — run first
          handler: async (ctx) => ctx,
        });
        break;
      case 'monitor':
        hooks.push({
          name: `${pluginId}:monitor`,
          phase: 'post-response',
          priority: 90,
          handler: async (ctx) => ctx,
        });
        break;
      default:
        hooks.push({
          name: `${pluginId}:default`,
          phase: 'on-event',
          priority: 50,
          handler: async (ctx) => ctx,
        });
    }

    return hooks;
  }

  private initBuiltinPlugins(): void {
    // Built-in plugins are pre-registered but not installed
  }

  private getBuiltinRegistry(): MarketplaceEntry[] {
    return [
      {
        manifest: {
          id: 'prompt-guard',
          name: 'Prompt Guard',
          version: '1.2.0',
          description: 'Detect and block prompt injection attacks, PII leaks, and malicious inputs',
          author: 'AI Router Team',
          license: 'MIT',
          category: 'security',
          tags: ['security', 'prompt-injection', 'pii', 'guardrails'],
          entryPoint: 'index.ts',
          dependencies: {},
          permissions: ['read:requests', 'write:requests'],
          config: [
            { key: 'blockInjections', type: 'boolean', label: 'Block Injection Attacks', description: 'Automatically block detected injection attempts', default: true, required: false },
            { key: 'redactPII', type: 'boolean', label: 'Redact PII', description: 'Automatically redact personal information', default: true, required: false },
            { key: 'sensitivity', type: 'select', label: 'Sensitivity', description: 'Detection sensitivity level', default: 'medium', required: false, options: ['low', 'medium', 'high'] },
          ],
          minPlatformVersion: '2.0.0',
        },
        downloads: 12500, rating: 4.8, reviews: 89, verified: true, featured: true,
        publishedAt: new Date('2025-06-01'), updatedAt: new Date('2026-01-15'), size: 45000, checksumSha256: 'abc123',
      },
      {
        manifest: {
          id: 'cost-optimizer',
          name: 'Smart Cost Optimizer',
          version: '2.0.0',
          description: 'AI-powered cost optimization with automatic model downgrade and prompt compression',
          author: 'AI Router Team',
          license: 'MIT',
          category: 'router',
          tags: ['cost', 'optimization', 'budget', 'savings'],
          entryPoint: 'index.ts',
          dependencies: {},
          permissions: ['read:requests', 'read:providers', 'read:config'],
          config: [
            { key: 'maxCostPerRequest', type: 'number', label: 'Max Cost Per Request ($)', description: 'Maximum allowed cost per request', default: 0.05, required: false },
            { key: 'autoDowngrade', type: 'boolean', label: 'Auto Downgrade', description: 'Automatically use cheaper models for simple tasks', default: true, required: false },
          ],
          minPlatformVersion: '2.0.0',
        },
        downloads: 8900, rating: 4.6, reviews: 56, verified: true, featured: true,
        publishedAt: new Date('2025-07-15'), updatedAt: new Date('2026-01-10'), size: 38000, checksumSha256: 'def456',
      },
      {
        manifest: {
          id: 'response-translator',
          name: 'Auto Translator',
          version: '1.5.0',
          description: 'Automatically translate AI responses to the user\'s preferred language',
          author: 'Community',
          license: 'MIT',
          category: 'transformer',
          tags: ['translation', 'i18n', 'multilingual'],
          entryPoint: 'index.ts',
          dependencies: {},
          permissions: ['read:requests', 'write:requests', 'network:outbound'],
          config: [
            { key: 'targetLanguage', type: 'select', label: 'Target Language', description: 'Default target language', default: 'auto', required: false, options: ['auto', 'en', 'es', 'fr', 'de', 'zh', 'ja', 'ko', 'ru', 'ar'] },
            { key: 'preserveCode', type: 'boolean', label: 'Preserve Code Blocks', description: 'Don\'t translate code blocks', default: true, required: false },
          ],
          minPlatformVersion: '2.0.0',
        },
        downloads: 6200, rating: 4.4, reviews: 34, verified: true, featured: false,
        publishedAt: new Date('2025-09-01'), updatedAt: new Date('2025-12-20'), size: 28000, checksumSha256: 'ghi789',
      },
      {
        manifest: {
          id: 'slack-notifier',
          name: 'Slack Notifications',
          version: '1.1.0',
          description: 'Send alerts and notifications to Slack channels for errors, budget alerts, and quality drops',
          author: 'Community',
          license: 'MIT',
          category: 'integration',
          tags: ['slack', 'notifications', 'alerts', 'monitoring'],
          entryPoint: 'index.ts',
          dependencies: {},
          permissions: ['read:requests', 'read:config', 'network:outbound'],
          config: [
            { key: 'webhookUrl', type: 'string', label: 'Slack Webhook URL', description: 'Incoming webhook URL', default: '', required: true },
            { key: 'channel', type: 'string', label: 'Channel', description: 'Slack channel name', default: '#ai-router-alerts', required: false },
            { key: 'notifyOn', type: 'select', label: 'Notify On', description: 'Events to notify', default: 'errors', required: false, options: ['all', 'errors', 'budget', 'quality'] },
          ],
          minPlatformVersion: '2.0.0',
        },
        downloads: 5100, rating: 4.5, reviews: 28, verified: true, featured: false,
        publishedAt: new Date('2025-08-10'), updatedAt: new Date('2025-11-30'), size: 15000, checksumSha256: 'jkl012',
      },
      {
        manifest: {
          id: 'response-cache-redis',
          name: 'Redis Response Cache',
          version: '1.3.0',
          description: 'High-performance response caching using Redis with semantic similarity matching',
          author: 'AI Router Team',
          license: 'MIT',
          category: 'router',
          tags: ['cache', 'redis', 'performance', 'semantic'],
          entryPoint: 'index.ts',
          dependencies: {},
          permissions: ['read:requests', 'write:requests', 'network:outbound'],
          config: [
            { key: 'redisUrl', type: 'string', label: 'Redis URL', description: 'Redis connection URL', default: 'redis://localhost:6379', required: true },
            { key: 'ttlSeconds', type: 'number', label: 'Cache TTL (seconds)', description: 'Time to live for cached responses', default: 3600, required: false },
            { key: 'similarityThreshold', type: 'number', label: 'Similarity Threshold', description: 'Cosine similarity threshold (0-1)', default: 0.92, required: false },
          ],
          minPlatformVersion: '2.0.0',
        },
        downloads: 7800, rating: 4.7, reviews: 45, verified: true, featured: true,
        publishedAt: new Date('2025-06-20'), updatedAt: new Date('2026-01-05'), size: 32000, checksumSha256: 'mno345',
      },
      {
        manifest: {
          id: 'compliance-logger',
          name: 'Compliance Logger',
          version: '1.0.0',
          description: 'GDPR/HIPAA/SOC2 compliant logging with data retention policies and audit trails',
          author: 'AI Router Team',
          license: 'MIT',
          category: 'security',
          tags: ['compliance', 'gdpr', 'hipaa', 'audit', 'logging'],
          entryPoint: 'index.ts',
          dependencies: {},
          permissions: ['read:requests', 'read:config', 'filesystem:write'],
          config: [
            { key: 'standard', type: 'select', label: 'Compliance Standard', description: 'Which standard to enforce', default: 'gdpr', required: true, options: ['gdpr', 'hipaa', 'soc2', 'all'] },
            { key: 'retentionDays', type: 'number', label: 'Retention (days)', description: 'Data retention period', default: 90, required: false },
            { key: 'anonymize', type: 'boolean', label: 'Anonymize PII', description: 'Automatically anonymize PII in logs', default: true, required: false },
          ],
          minPlatformVersion: '2.0.0',
        },
        downloads: 4200, rating: 4.3, reviews: 19, verified: true, featured: false,
        publishedAt: new Date('2025-10-01'), updatedAt: new Date('2025-12-15'), size: 42000, checksumSha256: 'pqr678',
      },
      {
        manifest: {
          id: 'ab-testing-advanced',
          name: 'Advanced A/B Testing',
          version: '1.4.0',
          description: 'Statistical A/B testing with multi-armed bandit, Bayesian analysis, and auto-winner selection',
          author: 'Community',
          license: 'MIT',
          category: 'analyzer',
          tags: ['ab-testing', 'statistics', 'bayesian', 'optimization'],
          entryPoint: 'index.ts',
          dependencies: {},
          permissions: ['read:requests', 'write:requests', 'read:providers'],
          config: [
            { key: 'algorithm', type: 'select', label: 'Algorithm', description: 'Testing algorithm', default: 'thompson', required: false, options: ['random', 'epsilon-greedy', 'thompson', 'ucb1'] },
            { key: 'confidenceLevel', type: 'number', label: 'Confidence Level', description: 'Statistical confidence (0-1)', default: 0.95, required: false },
            { key: 'autoSelect', type: 'boolean', label: 'Auto-Select Winner', description: 'Automatically select winner when confidence reached', default: true, required: false },
          ],
          minPlatformVersion: '2.0.0',
        },
        downloads: 3600, rating: 4.5, reviews: 22, verified: true, featured: false,
        publishedAt: new Date('2025-08-25'), updatedAt: new Date('2025-12-10'), size: 52000, checksumSha256: 'stu901',
      },
      {
        manifest: {
          id: 'prometheus-exporter',
          name: 'Prometheus Metrics Exporter',
          version: '1.2.0',
          description: 'Export detailed metrics to Prometheus with custom dashboards and alerting rules',
          author: 'AI Router Team',
          license: 'MIT',
          category: 'monitor',
          tags: ['prometheus', 'metrics', 'monitoring', 'grafana'],
          entryPoint: 'index.ts',
          dependencies: {},
          permissions: ['read:requests', 'read:providers', 'read:config', 'network:outbound'],
          config: [
            { key: 'metricsPath', type: 'string', label: 'Metrics Path', description: 'HTTP path for metrics endpoint', default: '/metrics', required: false },
            { key: 'includeHistograms', type: 'boolean', label: 'Include Histograms', description: 'Include latency histograms', default: true, required: false },
          ],
          minPlatformVersion: '2.0.0',
        },
        downloads: 9200, rating: 4.9, reviews: 67, verified: true, featured: true,
        publishedAt: new Date('2025-05-15'), updatedAt: new Date('2026-01-20'), size: 25000, checksumSha256: 'vwx234',
      },
    ];
  }
}

export function createPluginMarketplace(registryUrl?: string): PluginMarketplace {
  return new PluginMarketplace(registryUrl);
}
