/**
 * AI Neural Router Mobile API Service
 * Connects to the backend via REST/GraphQL
 */

const DEFAULT_BASE_URL = 'http://localhost:5000';

class ApiService {
  private baseUrl: string;
  private apiKey: string | null = null;
  private tenantId: string | null = null;

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl || DEFAULT_BASE_URL;
  }

  configure(config: { baseUrl?: string; apiKey?: string; tenantId?: string }) {
    if (config.baseUrl) this.baseUrl = config.baseUrl;
    if (config.apiKey) this.apiKey = config.apiKey;
    if (config.tenantId) this.tenantId = config.tenantId;
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.apiKey) h['X-API-Key'] = this.apiKey;
    if (this.tenantId) h['X-Tenant-ID'] = this.tenantId;
    return h;
  }

  private async request<T>(method: string, path: string, body?: any): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: this.headers(),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`API Error: ${res.status} ${res.statusText}`);
    return res.json();
  }

  // ─── Dashboard ──────────────────────────────────────────────────────
  getDashboardStats = () => this.request<any>('GET', '/api/dashboard/stats');

  // ─── Providers ──────────────────────────────────────────────────────
  getProviders = () => this.request<any[]>('GET', '/api/providers');
  getProvider = (id: number) => this.request<any>('GET', `/api/providers/${id}`);
  toggleProvider = (id: number, active: boolean) =>
    this.request<any>('PATCH', `/api/providers/${id}`, { isActive: active });

  // ─── Requests / Routing ─────────────────────────────────────────────
  getRequests = (params?: { limit?: number; offset?: number }) =>
    this.request<any>('GET', `/api/requests?limit=${params?.limit || 50}&offset=${params?.offset || 0}`);
  routeRequest = (data: { prompt: string; model?: string; mode?: string }) =>
    this.request<any>('POST', '/api/route', data);

  // ─── Quality ────────────────────────────────────────────────────────
  getQualityStats = () => this.request<any>('GET', '/api/quality/stats');

  // ─── HaluGuard ──────────────────────────────────────────────────────
  getHaluGuardStats = () => this.request<any>('GET', '/api/haluguard/stats');
  checkHallucination = (data: { prompt: string; response: string }) =>
    this.request<any>('POST', '/api/haluguard/check', data);

  // ─── Resources ──────────────────────────────────────────────────────
  getResourceMetrics = () => this.request<any>('GET', '/api/resources/metrics');
  getAutopilotStatus = () => this.request<any>('GET', '/api/resources/autopilot/status');
  toggleAutopilot = (enabled: boolean) =>
    this.request<any>('POST', `/api/resources/autopilot/${enabled ? 'start' : 'stop'}`);

  // ─── Discovery ──────────────────────────────────────────────────────
  getDiscoveredProviders = () => this.request<any[]>('GET', '/api/discovery/providers');
  triggerScan = () => this.request<any>('POST', '/api/discovery/scan');
  connectProvider = (id: number) => this.request<any>('POST', `/api/discovery/connect/${id}`);

  // ─── Budget ─────────────────────────────────────────────────────────
  getBudgets = () => this.request<any[]>('GET', '/api/budgets');
  getBudgetSummary = () => this.request<any>('GET', '/api/budgets/summary');

  // ─── Event Bus ──────────────────────────────────────────────────────
  getEventBusStats = () => this.request<any>('GET', '/api/eventbus/stats');

  // ─── Memory ─────────────────────────────────────────────────────────
  getThreads = () => this.request<any[]>('GET', '/api/memory/threads');
  getThread = (threadId: string) => this.request<any>('GET', `/api/memory/threads/${threadId}`);

  // ─── Fine-Tuning ────────────────────────────────────────────────────
  getFineTuningJobs = () => this.request<any[]>('GET', '/api/finetuning/jobs');

  // ─── Telemetry ──────────────────────────────────────────────────────
  getTelemetryStats = () => this.request<any>('GET', '/api/telemetry/stats');

  // ─── Load Distributor ───────────────────────────────────────────────
  getLoadDistribution = () => this.request<any>('GET', '/api/load/distribution');

  // ─── Tenants ────────────────────────────────────────────────────────
  getTenants = () => this.request<any[]>('GET', '/api/tenants');
  getTenant = (id: string) => this.request<any>('GET', `/api/tenants/${id}`);

  // ─── Predictive Analytics ───────────────────────────────────────────
  getPredictions = (timeRange?: string) =>
    this.request<any>('GET', `/api/analytics/predictions?range=${timeRange || '24h'}`);

  // ─── GraphQL ────────────────────────────────────────────────────────
  graphql = (query: string, variables?: Record<string, any>) =>
    this.request<any>('POST', '/graphql', { query, variables });
}

export const api = new ApiService();
export default api;
