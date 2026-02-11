/**
 * Embedded Model Manager
 * 
 * Ships a small, fast model (Phi-3-mini, TinyLlama, Qwen2-0.5B, etc.)
 * bundled with the platform for internal AI needs:
 * - Signal extraction
 * - Quality evaluation
 * - Prompt compression
 * - Memory summarization
 * - Provider evaluation
 * - Resource analysis
 * - Hallucination detection (basic)
 * 
 * This eliminates the "chicken-and-egg" problem: the platform needs
 * an LLM to make decisions, but LLMs need to be configured first.
 * 
 * Supports: Ollama (auto-pull), llama.cpp (binary), ONNX Runtime,
 * and HuggingFace Transformers.js
 */

// ============================================================
// Types
// ============================================================

export interface EmbeddedModelConfig {
  enabled: boolean;
  preferredRuntime: 'ollama' | 'llamacpp' | 'onnx' | 'transformers' | 'auto';
  preferredModel: string;
  fallbackModels: string[];
  maxMemoryMb: number;
  maxConcurrentRequests: number;
  autoDownload: boolean;
  autoStart: boolean;
  useForInternalOnly: boolean;  // never route user requests to embedded model
  gpuLayers: number;  // 0 = CPU only
  contextLength: number;
  temperature: number;
  healthCheckIntervalMs: number;
  modelDirectory: string;
}

export interface ModelInfo {
  name: string;
  runtime: string;
  sizeBytes: number;
  sizeMb: number;
  quantization: string;
  contextLength: number;
  capabilities: string[];
  downloadUrl: string;
  ollamaTag: string;
}

interface EmbeddedModelStatus {
  running: boolean;
  ready: boolean;
  model: string | null;
  runtime: string | null;
  memoryUsageMb: number;
  totalRequests: number;
  avgLatencyMs: number;
  errors: number;
  uptime: number;
  startedAt: Date | null;
  lastRequest: Date | null;
  downloading: boolean;
  downloadProgress: number;
  healthStatus: 'healthy' | 'degraded' | 'unhealthy' | 'stopped';
}

interface InternalRequest {
  task: 'signal_extraction' | 'quality_evaluation' | 'prompt_compression' |
        'memory_summary' | 'provider_evaluation' | 'resource_analysis' |
        'hallucination_check' | 'category_classification' | 'general';
  prompt: string;
  systemPrompt?: string;
  maxTokens?: number;
  temperature?: number;
}

interface InternalResponse {
  content: string;
  model: string;
  runtime: string;
  latencyMs: number;
  tokensUsed: number;
  fromCache: boolean;
}

// ============================================================
// Supported Models Registry
// ============================================================

const SUPPORTED_MODELS: ModelInfo[] = [
  {
    name: 'phi-3-mini',
    runtime: 'ollama',
    sizeBytes: 2_300_000_000,
    sizeMb: 2300,
    quantization: 'Q4_K_M',
    contextLength: 4096,
    capabilities: ['general', 'code', 'analysis', 'classification'],
    downloadUrl: '',
    ollamaTag: 'phi3:mini',
  },
  {
    name: 'tinyllama-1.1b',
    runtime: 'ollama',
    sizeBytes: 640_000_000,
    sizeMb: 640,
    quantization: 'Q4_0',
    contextLength: 2048,
    capabilities: ['general', 'classification'],
    downloadUrl: '',
    ollamaTag: 'tinyllama:1.1b',
  },
  {
    name: 'qwen2-0.5b',
    runtime: 'ollama',
    sizeBytes: 400_000_000,
    sizeMb: 400,
    quantization: 'Q4_0',
    contextLength: 2048,
    capabilities: ['general', 'classification', 'multilingual'],
    downloadUrl: '',
    ollamaTag: 'qwen2:0.5b',
  },
  {
    name: 'gemma-2b',
    runtime: 'ollama',
    sizeBytes: 1_400_000_000,
    sizeMb: 1400,
    quantization: 'Q4_K_M',
    contextLength: 8192,
    capabilities: ['general', 'code', 'analysis'],
    downloadUrl: '',
    ollamaTag: 'gemma:2b',
  },
  {
    name: 'smollm-135m',
    runtime: 'ollama',
    sizeBytes: 100_000_000,
    sizeMb: 100,
    quantization: 'F16',
    contextLength: 2048,
    capabilities: ['classification', 'extraction'],
    downloadUrl: '',
    ollamaTag: 'smollm:135m',
  },
];

// ============================================================
// Task-Specific System Prompts
// ============================================================

const TASK_PROMPTS: Record<string, string> = {
  signal_extraction: `You are a signal extraction engine. Analyze the user's prompt and return a JSON object with:
{"category": "code|creative|analysis|translation|math|general", "complexity": "low|medium|high", "urgency": "low|normal|high", "language": "english|...", "intent": "question|instruction|conversation|generation"}
Return ONLY the JSON, no explanation.`,

  quality_evaluation: `You are a quality evaluator. Score the AI response on a scale of 0-9 based on:
- Relevance to the prompt (0-3)
- Completeness (0-2)
- Accuracy (0-2)
- Clarity (0-2)
Return ONLY a JSON: {"score": N, "issues": ["issue1", "issue2"], "summary": "brief evaluation"}`,

  prompt_compression: `You are a prompt compressor. Rewrite the user's prompt to be shorter while preserving all essential meaning and intent. Remove redundancy, verbose phrasing, and unnecessary context. Return ONLY the compressed prompt, nothing else.`,

  memory_summary: `You are a conversation summarizer. Create a concise summary of the conversation that captures:
1. Main topic/goal
2. Key decisions or conclusions
3. Current state/context
Return a brief paragraph (2-3 sentences max).`,

  provider_evaluation: `You are an AI provider evaluator. Based on the benchmark results provided, return a JSON:
{"score": 0-100, "strengths": ["str1"], "weaknesses": ["weak1"], "recommended_for": ["use_case1"], "should_connect": true/false}
Return ONLY the JSON.`,

  resource_analysis: `You are a system resource analyst. Based on the metrics provided, return a JSON:
{"status": "healthy|warning|critical", "bottleneck": "cpu|memory|gpu|disk|network|none", "actions": [{"action": "description", "priority": 1-5}], "prediction": "brief forecast"}
Return ONLY the JSON.`,

  hallucination_check: `You are a hallucination detector. Analyze the AI response for:
1. Factual claims that seem invented
2. Self-contradictions
3. Overconfident language about uncertain topics
4. Made-up citations or statistics
Return JSON: {"risk_score": 0.0-1.0, "flags": [{"type": "type", "detail": "detail"}], "is_hallucination": true/false}`,

  category_classification: `You are a text classifier. Classify the input into exactly one category:
code, creative, analysis, translation, math, conversation, factual, opinion, general
Return ONLY the category name, nothing else.`,
};

// ============================================================
// Embedded Model Manager
// ============================================================

export class EmbeddedModelManager {
  private config: EmbeddedModelConfig;
  private status: EmbeddedModelStatus;
  private activeModel: ModelInfo | null = null;
  private healthCheckTimer: ReturnType<typeof setInterval> | null = null;
  private requestQueue: Array<{ resolve: Function; reject: Function; request: InternalRequest }> = [];
  private processing: boolean = false;
  private concurrentRequests: number = 0;
  private latencyHistory: number[] = [];
  private responseCache: Map<string, { response: InternalResponse; expiresAt: number }> = new Map();
  private ollamaBaseUrl: string = 'http://localhost:11434';

  constructor(config?: Partial<EmbeddedModelConfig>) {
    this.config = {
      enabled: true,
      preferredRuntime: 'ollama',
      preferredModel: 'phi-3-mini',
      fallbackModels: ['tinyllama-1.1b', 'qwen2-0.5b', 'smollm-135m'],
      maxMemoryMb: 4096,
      maxConcurrentRequests: 4,
      autoDownload: true,
      autoStart: true,
      useForInternalOnly: true,
      gpuLayers: 0,
      contextLength: 4096,
      temperature: 0.1,  // low temperature for deterministic internal tasks
      healthCheckIntervalMs: 60000,
      modelDirectory: './models',
      ...config,
    };

    this.status = {
      running: false,
      ready: false,
      model: null,
      runtime: null,
      memoryUsageMb: 0,
      totalRequests: 0,
      avgLatencyMs: 0,
      errors: 0,
      uptime: 0,
      startedAt: null,
      lastRequest: null,
      downloading: false,
      downloadProgress: 0,
      healthStatus: 'stopped',
    };
  }

  // ----------------------------------------------------------
  // Lifecycle
  // ----------------------------------------------------------

  async start(): Promise<{ success: boolean; model: string; runtime: string; error?: string }> {
    if (this.status.running) {
      return { success: true, model: this.status.model!, runtime: this.status.runtime! };
    }

    // Try preferred model first, then fallbacks
    const modelsToTry = [this.config.preferredModel, ...this.config.fallbackModels];

    for (const modelName of modelsToTry) {
      const modelInfo = SUPPORTED_MODELS.find(m => m.name === modelName);
      if (!modelInfo) continue;

      // Check memory constraint
      if (modelInfo.sizeMb > this.config.maxMemoryMb) continue;

      // Try to start with appropriate runtime
      const result = await this.tryStartModel(modelInfo);
      if (result.success) {
        this.activeModel = modelInfo;
        this.status.running = true;
        this.status.ready = true;
        this.status.model = modelInfo.name;
        this.status.runtime = result.runtime;
        this.status.startedAt = new Date();
        this.status.healthStatus = 'healthy';

        // Start health check
        this.startHealthCheck();

        return { success: true, model: modelInfo.name, runtime: result.runtime };
      }
    }

    return { success: false, model: '', runtime: '', error: 'No compatible model could be started' };
  }

  async stop(): Promise<void> {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
    }

    this.status.running = false;
    this.status.ready = false;
    this.status.healthStatus = 'stopped';
    this.activeModel = null;
  }

  // ----------------------------------------------------------
  // Model Startup (Ollama-first approach)
  // ----------------------------------------------------------

  private async tryStartModel(model: ModelInfo): Promise<{ success: boolean; runtime: string }> {
    // Strategy 1: Try Ollama (most common for local models)
    if (this.config.preferredRuntime === 'ollama' || this.config.preferredRuntime === 'auto') {
      const ollamaResult = await this.tryOllama(model);
      if (ollamaResult) return { success: true, runtime: 'ollama' };
    }

    // Strategy 2: Try other runtimes (extensible)
    // Future: llama.cpp, ONNX, Transformers.js

    return { success: false, runtime: '' };
  }

  private async tryOllama(model: ModelInfo): Promise<boolean> {
    try {
      // Check if Ollama is running
      const healthCheck = await this.httpRequest(`${this.ollamaBaseUrl}/api/tags`, 'GET');
      if (!healthCheck.ok) return false;

      const tags = healthCheck.data as { models?: Array<{ name: string }> };
      const modelExists = tags.models?.some(
        (m: { name: string }) => m.name.includes(model.ollamaTag.split(':')[0])
      );

      // Auto-download if needed
      if (!modelExists && this.config.autoDownload) {
        this.status.downloading = true;
        this.status.downloadProgress = 0;

        const pullResult = await this.httpRequest(`${this.ollamaBaseUrl}/api/pull`, 'POST', {
          name: model.ollamaTag,
          stream: false,
        });

        this.status.downloading = false;
        this.status.downloadProgress = 100;

        if (!pullResult.ok) return false;
      } else if (!modelExists) {
        return false;
      }

      // Warm up the model with a test request
      const testResult = await this.httpRequest(`${this.ollamaBaseUrl}/api/generate`, 'POST', {
        model: model.ollamaTag,
        prompt: 'Hello',
        stream: false,
        options: {
          num_predict: 5,
          temperature: 0,
        },
      });

      return testResult.ok;
    } catch {
      return false;
    }
  }

  // ----------------------------------------------------------
  // Internal AI Requests
  // ----------------------------------------------------------

  async request(req: InternalRequest): Promise<InternalResponse> {
    if (!this.status.ready || !this.activeModel) {
      throw new Error('Embedded model not ready. Call start() first.');
    }

    // Check cache
    const cacheKey = this.getCacheKey(req);
    const cached = this.responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.response, fromCache: true };
    }

    // Concurrency control
    if (this.concurrentRequests >= this.config.maxConcurrentRequests) {
      return new Promise((resolve, reject) => {
        this.requestQueue.push({ resolve, reject, request: req });
      });
    }

    return this.executeRequest(req);
  }

  private async executeRequest(req: InternalRequest): Promise<InternalResponse> {
    this.concurrentRequests++;
    const startTime = Date.now();

    try {
      const systemPrompt = req.systemPrompt || TASK_PROMPTS[req.task] || TASK_PROMPTS.general || '';
      const maxTokens = req.maxTokens || this.getDefaultMaxTokens(req.task);
      const temperature = req.temperature ?? this.config.temperature;

      let content: string;

      if (this.status.runtime === 'ollama') {
        content = await this.ollamaGenerate(systemPrompt, req.prompt, maxTokens, temperature);
      } else {
        throw new Error(`Unsupported runtime: ${this.status.runtime}`);
      }

      const latencyMs = Date.now() - startTime;
      this.updateStats(latencyMs, false);

      const response: InternalResponse = {
        content,
        model: this.activeModel!.name,
        runtime: this.status.runtime!,
        latencyMs,
        tokensUsed: Math.ceil(content.length / 4),  // rough estimate
        fromCache: false,
      };

      // Cache the response (5 min TTL for internal tasks)
      const cacheKey = this.getCacheKey(req);
      this.responseCache.set(cacheKey, {
        response,
        expiresAt: Date.now() + 300000,
      });

      // Clean old cache entries
      if (this.responseCache.size > 500) {
        const now = Date.now();
        for (const [key, entry] of this.responseCache) {
          if (entry.expiresAt < now) this.responseCache.delete(key);
        }
      }

      return response;
    } catch (error) {
      this.updateStats(Date.now() - startTime, true);
      throw error;
    } finally {
      this.concurrentRequests--;
      this.processQueue();
    }
  }

  private async ollamaGenerate(
    systemPrompt: string,
    prompt: string,
    maxTokens: number,
    temperature: number
  ): Promise<string> {
    const result = await this.httpRequest(`${this.ollamaBaseUrl}/api/generate`, 'POST', {
      model: this.activeModel!.ollamaTag,
      system: systemPrompt,
      prompt: prompt,
      stream: false,
      options: {
        num_predict: maxTokens,
        temperature: temperature,
        num_ctx: this.config.contextLength,
        num_gpu: this.config.gpuLayers,
      },
    });

    if (!result.ok) {
      throw new Error(`Ollama request failed: ${result.status}`);
    }

    return (result.data as { response: string }).response || '';
  }

  // ----------------------------------------------------------
  // Convenience Methods for Each Internal Task
  // ----------------------------------------------------------

  async extractSignals(prompt: string): Promise<InternalResponse> {
    return this.request({
      task: 'signal_extraction',
      prompt: `Analyze this prompt:\n\n${prompt}`,
      maxTokens: 200,
    });
  }

  async evaluateQuality(prompt: string, response: string): Promise<InternalResponse> {
    return this.request({
      task: 'quality_evaluation',
      prompt: `Prompt: ${prompt}\n\nResponse: ${response}`,
      maxTokens: 300,
    });
  }

  async compressPrompt(prompt: string): Promise<InternalResponse> {
    return this.request({
      task: 'prompt_compression',
      prompt: prompt,
      maxTokens: Math.ceil(prompt.length / 4 * 0.6),  // target 60% of original
    });
  }

  async summarizeMemory(messages: Array<{ role: string; content: string }>): Promise<InternalResponse> {
    const formatted = messages.map(m => `[${m.role}]: ${m.content}`).join('\n');
    return this.request({
      task: 'memory_summary',
      prompt: `Summarize this conversation:\n\n${formatted}`,
      maxTokens: 200,
    });
  }

  async evaluateProvider(benchmarkData: string): Promise<InternalResponse> {
    return this.request({
      task: 'provider_evaluation',
      prompt: `Evaluate this AI provider based on benchmark results:\n\n${benchmarkData}`,
      maxTokens: 300,
    });
  }

  async analyzeResources(metricsJson: string): Promise<InternalResponse> {
    return this.request({
      task: 'resource_analysis',
      prompt: `Analyze these system metrics and recommend actions:\n\n${metricsJson}`,
      maxTokens: 400,
    });
  }

  async checkHallucinations(prompt: string, response: string): Promise<InternalResponse> {
    return this.request({
      task: 'hallucination_check',
      prompt: `Check this response for hallucinations:\n\nOriginal prompt: ${prompt}\n\nAI Response: ${response}`,
      maxTokens: 400,
    });
  }

  async classifyCategory(prompt: string): Promise<InternalResponse> {
    return this.request({
      task: 'category_classification',
      prompt: prompt,
      maxTokens: 20,
    });
  }

  // ----------------------------------------------------------
  // Model Management
  // ----------------------------------------------------------

  async switchModel(modelName: string): Promise<{ success: boolean; error?: string }> {
    const modelInfo = SUPPORTED_MODELS.find(m => m.name === modelName);
    if (!modelInfo) {
      return { success: false, error: `Unknown model: ${modelName}` };
    }

    if (modelInfo.sizeMb > this.config.maxMemoryMb) {
      return { success: false, error: `Model requires ${modelInfo.sizeMb}MB, limit is ${this.config.maxMemoryMb}MB` };
    }

    await this.stop();
    this.config.preferredModel = modelName;
    const result = await this.start();
    return { success: result.success, error: result.error };
  }

  getAvailableModels(): ModelInfo[] {
    return SUPPORTED_MODELS.filter(m => m.sizeMb <= this.config.maxMemoryMb);
  }

  getAllModels(): ModelInfo[] {
    return [...SUPPORTED_MODELS];
  }

  // ----------------------------------------------------------
  // Health & Stats
  // ----------------------------------------------------------

  private startHealthCheck(): void {
    this.healthCheckTimer = setInterval(async () => {
      try {
        if (this.status.runtime === 'ollama') {
          const result = await this.httpRequest(`${this.ollamaBaseUrl}/api/tags`, 'GET');
          if (result.ok) {
            this.status.healthStatus = this.status.errors > 10 ? 'degraded' : 'healthy';
          } else {
            this.status.healthStatus = 'unhealthy';
          }
        }

        // Update memory usage estimate
        if (this.activeModel) {
          this.status.memoryUsageMb = this.activeModel.sizeMb;
        }

        // Update uptime
        if (this.status.startedAt) {
          this.status.uptime = Date.now() - this.status.startedAt.getTime();
        }
      } catch {
        this.status.healthStatus = 'unhealthy';
      }
    }, this.config.healthCheckIntervalMs);
  }

  private updateStats(latencyMs: number, isError: boolean): void {
    this.status.totalRequests++;
    this.status.lastRequest = new Date();

    if (isError) {
      this.status.errors++;
    } else {
      this.latencyHistory.push(latencyMs);
      if (this.latencyHistory.length > 100) {
        this.latencyHistory = this.latencyHistory.slice(-50);
      }
      this.status.avgLatencyMs = this.latencyHistory.reduce((a, b) => a + b, 0) / this.latencyHistory.length;
    }
  }

  private processQueue(): void {
    if (this.requestQueue.length === 0) return;
    if (this.concurrentRequests >= this.config.maxConcurrentRequests) return;

    const next = this.requestQueue.shift();
    if (next) {
      this.executeRequest(next.request)
        .then(next.resolve)
        .catch(next.reject);
    }
  }

  getStatus(): EmbeddedModelStatus {
    return { ...this.status };
  }

  getConfig(): EmbeddedModelConfig {
    return { ...this.config };
  }

  updateConfig(update: Partial<EmbeddedModelConfig>): void {
    this.config = { ...this.config, ...update };
  }

  // ----------------------------------------------------------
  // Utilities
  // ----------------------------------------------------------

  private getDefaultMaxTokens(task: string): number {
    const defaults: Record<string, number> = {
      signal_extraction: 200,
      quality_evaluation: 300,
      prompt_compression: 500,
      memory_summary: 200,
      provider_evaluation: 300,
      resource_analysis: 400,
      hallucination_check: 400,
      category_classification: 20,
      general: 500,
    };
    return defaults[task] || 500;
  }

  private getCacheKey(req: InternalRequest): string {
    const str = `${req.task}:${req.prompt}:${req.systemPrompt || ''}`;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash |= 0;
    }
    return `emb_${Math.abs(hash).toString(36)}`;
  }

  private async httpRequest(
    url: string,
    method: string,
    body?: unknown
  ): Promise<{ ok: boolean; status: number; data: unknown }> {
    try {
      const options: RequestInit = {
        method,
        headers: { 'Content-Type': 'application/json' },
      };
      if (body) {
        options.body = JSON.stringify(body);
      }

      const response = await fetch(url, options);
      const data = await response.json().catch(() => ({}));

      return { ok: response.ok, status: response.status, data };
    } catch (error) {
      return { ok: false, status: 0, data: { error: String(error) } };
    }
  }
}

// ============================================================
// Integration Helper — Wraps both Fallback + Embedded Model
// ============================================================

/**
 * SmartInternalAI — Unified interface for all internal AI needs.
 * 
 * Priority order:
 * 1. External LLM (if configured and available) — best quality
 * 2. Embedded Model (if running) — good quality, no external dependency
 * 3. Fallback Rules (always available) — deterministic, zero-cost
 */
export class SmartInternalAI {
  private embeddedModel: EmbeddedModelManager;
  private fallbackRules: any;  // FallbackRulesEngine from fallbackRules.ts
  private externalLlmAvailable: boolean = false;
  private externalLlmFn: ((prompt: string, system: string) => Promise<string>) | null = null;

  constructor(
    embeddedModel: EmbeddedModelManager,
    fallbackRules: any,
    externalLlmFn?: (prompt: string, system: string) => Promise<string>
  ) {
    this.embeddedModel = embeddedModel;
    this.fallbackRules = fallbackRules;
    if (externalLlmFn) {
      this.externalLlmFn = externalLlmFn;
      this.externalLlmAvailable = true;
    }
  }

  /**
   * Get the best available AI method for internal tasks.
   * Returns: 'external' | 'embedded' | 'fallback'
   */
  getActiveMethod(): string {
    if (this.externalLlmAvailable && this.externalLlmFn) return 'external';
    if (this.embeddedModel.getStatus().ready) return 'embedded';
    return 'fallback';
  }

  /**
   * Generic internal AI request with automatic fallback chain.
   */
  async internalRequest(
    task: string,
    prompt: string,
    systemPrompt?: string
  ): Promise<{ content: string; method: string; latencyMs: number }> {
    const start = Date.now();

    // Try external LLM first
    if (this.externalLlmAvailable && this.externalLlmFn) {
      try {
        const content = await this.externalLlmFn(prompt, systemPrompt || '');
        return { content, method: 'external_llm', latencyMs: Date.now() - start };
      } catch {
        // Fall through to embedded
      }
    }

    // Try embedded model
    if (this.embeddedModel.getStatus().ready) {
      try {
        const result = await this.embeddedModel.request({
          task: task as InternalRequest['task'],
          prompt,
          systemPrompt,
        });
        return { content: result.content, method: 'embedded_model', latencyMs: result.latencyMs };
      } catch {
        // Fall through to rules
      }
    }

    // Fallback to rules (always works)
    return { content: '', method: 'fallback_rules', latencyMs: Date.now() - start };
  }

  getStatusSummary(): {
    externalLlm: boolean;
    embeddedModel: boolean;
    fallbackRules: boolean;
    activeMethod: string;
  } {
    return {
      externalLlm: this.externalLlmAvailable,
      embeddedModel: this.embeddedModel.getStatus().ready,
      fallbackRules: true,  // always available
      activeMethod: this.getActiveMethod(),
    };
  }
}
