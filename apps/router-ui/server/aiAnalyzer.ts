/**
 * AI Analyzer Engine — Self-learning module that analyzes:
 * 1. Individual branches (per-provider performance, patterns, anomalies)
 * 2. Global picture (system-wide trends, cross-provider comparisons)
 * Uses LLM to generate insights, recommendations, and learnings.
 */
import { invokeLLM } from "./_core/llm";
import {
  createAnalysisSession, updateAnalysisSession,
  getProviderPerformance, getDashboardStats,
  getHealthSnapshots, getTrainingEntriesByProvider,
  getRequestCountByDay, getRecentRequests,
  createSystemLog,
} from "./db";
import { logger } from "./eventLogger";

interface Finding {
  type: "anomaly" | "trend" | "insight" | "warning";
  title: string;
  description: string;
  severity: "low" | "medium" | "high" | "critical";
  providerId?: number;
  metric?: string;
  value?: number;
}

interface Recommendation {
  action: string;
  target: string;
  reason: string;
  priority: "low" | "medium" | "high";
  providerId?: number;
}

interface Learning {
  pattern: string;
  context: string;
  confidence: number; // 0-1
  appliesTo: "branch" | "global";
}

interface AnalysisResult {
  sessionId: number;
  scope: "branch" | "global";
  findings: Finding[];
  recommendations: Recommendation[];
  learnings: Learning[];
  summary: string;
}

/**
 * Analyze a single provider (branch analysis)
 */
export async function analyzeBranch(providerId: number): Promise<AnalysisResult | null> {
  const startTime = Date.now();
  logger.analysisStarted("branch", providerId);

  // Create analysis session
  const session = await createAnalysisSession({
    scope: "branch",
    providerId,
    status: "running",
    triggerReason: "Manual or scheduled branch analysis",
  });
  if (!session) return null;

  try {
    // Gather data
    const [performance, healthHistory, trainingEntries, recentRequests] = await Promise.all([
      getProviderPerformance(),
      getHealthSnapshots(providerId, 50),
      getTrainingEntriesByProvider(providerId, 100),
      getRecentRequests(50),
    ]);

    const providerData = performance.find(p => p.id === providerId);
    const providerRequests = recentRequests.filter((r: any) => r.selectedProviderId === providerId);

    // Build analysis prompt
    const analysisPrompt = buildBranchAnalysisPrompt(providerData, healthHistory, trainingEntries, providerRequests);

    // Call LLM for analysis
    const llmResponse = await invokeLLM({
      messages: [
        { role: "system", content: ANALYZER_SYSTEM_PROMPT },
        { role: "user", content: analysisPrompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "branch_analysis",
          strict: true,
          schema: ANALYSIS_SCHEMA,
        },
      },
    });

    const content = llmResponse.choices?.[0]?.message?.content as string | undefined;
    const parsed = content ? JSON.parse(content) : { findings: [], recommendations: [], learnings: [], summary: "Analysis could not be completed" };

    const durationMs = Date.now() - startTime;

    // Update session
    await updateAnalysisSession(session.id, {
      status: "completed",
      findings: parsed.findings,
      recommendations: parsed.recommendations,
      learnings: parsed.learnings,
      summary: parsed.summary,
      metrics: { providerData, healthHistory: healthHistory.length, trainingEntries: trainingEntries.length },
      durationMs,
      completedAt: new Date(),
    });

    logger.analysisCompleted("branch", parsed.findings.length, parsed.recommendations.length);

    return {
      sessionId: session.id,
      scope: "branch",
      findings: parsed.findings,
      recommendations: parsed.recommendations,
      learnings: parsed.learnings,
      summary: parsed.summary,
    };
  } catch (error: any) {
    await updateAnalysisSession(session.id, {
      status: "failed",
      summary: `Analysis failed: ${error.message}`,
      durationMs: Date.now() - startTime,
    });
    logger.error("analyzer", "analysis.failed", `Branch analysis failed: ${error.message}`, { providerId });
    return null;
  }
}

/**
 * Analyze the entire system (global analysis)
 */
export async function analyzeGlobal(): Promise<AnalysisResult | null> {
  const startTime = Date.now();
  logger.analysisStarted("global");

  const session = await createAnalysisSession({
    scope: "global",
    status: "running",
    triggerReason: "Manual or scheduled global analysis",
  });
  if (!session) return null;

  try {
    // Gather system-wide data
    const [stats, performance, requestsByDay, recentRequests] = await Promise.all([
      getDashboardStats(),
      getProviderPerformance(),
      getRequestCountByDay(14),
      getRecentRequests(100),
    ]);

    const analysisPrompt = buildGlobalAnalysisPrompt(stats, performance, requestsByDay, recentRequests);

    const llmResponse = await invokeLLM({
      messages: [
        { role: "system", content: ANALYZER_SYSTEM_PROMPT },
        { role: "user", content: analysisPrompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "global_analysis",
          strict: true,
          schema: ANALYSIS_SCHEMA,
        },
      },
    });

    const content = llmResponse.choices?.[0]?.message?.content as string | undefined;
    const parsed = content ? JSON.parse(content) : { findings: [], recommendations: [], learnings: [], summary: "Analysis could not be completed" };

    const durationMs = Date.now() - startTime;

    await updateAnalysisSession(session.id, {
      status: "completed",
      findings: parsed.findings,
      recommendations: parsed.recommendations,
      learnings: parsed.learnings,
      summary: parsed.summary,
      metrics: { stats, providerCount: performance.length, requestsByDay },
      durationMs,
      completedAt: new Date(),
    });

    logger.analysisCompleted("global", parsed.findings.length, parsed.recommendations.length);

    return {
      sessionId: session.id,
      scope: "global",
      findings: parsed.findings,
      recommendations: parsed.recommendations,
      learnings: parsed.learnings,
      summary: parsed.summary,
    };
  } catch (error: any) {
    await updateAnalysisSession(session.id, {
      status: "failed",
      summary: `Analysis failed: ${error.message}`,
      durationMs: Date.now() - startTime,
    });
    logger.error("analyzer", "analysis.failed", `Global analysis failed: ${error.message}`);
    return null;
  }
}

// ─── Prompts ────────────────────────────────────────────────────────

const ANALYZER_SYSTEM_PROMPT = `You are an AI System Analyzer for a neural network routing platform. Your job is to analyze performance data, detect anomalies, identify trends, and provide actionable recommendations.

You analyze two types of data:
1. BRANCH analysis: Deep dive into a single AI provider's performance
2. GLOBAL analysis: System-wide overview across all providers

For each analysis, provide:
- findings: anomalies, trends, insights, and warnings you detect
- recommendations: specific actions to improve the system
- learnings: patterns the system should remember for future decisions
- summary: a concise human-readable summary

Be specific with numbers and metrics. Focus on actionable insights.`;

function buildBranchAnalysisPrompt(provider: any, healthHistory: any[], trainingEntries: any[], requests: any[]): string {
  return `BRANCH ANALYSIS for provider:
Provider: ${JSON.stringify(provider, null, 2)}

Health History (last ${healthHistory.length} snapshots):
${JSON.stringify(healthHistory.slice(0, 20), null, 2)}

Training Box (last ${trainingEntries.length} entries, showing scores):
${trainingEntries.slice(0, 30).map((e: any) => `score=${e.score}, useful=${e.isUseful}, category=${e.category}`).join("\n")}

Recent Requests routed to this provider: ${requests.length}

Analyze:
1. Score trends — is quality improving or degrading?
2. Latency patterns — any spikes or degradation?
3. Error patterns — recurring failures?
4. Health trajectory — is the provider stable, degrading, or recovering?
5. Training data quality — are responses useful?
6. Recommendations for routing decisions`;
}

function buildGlobalAnalysisPrompt(stats: any, performance: any[], requestsByDay: any[], recentRequests: any[]): string {
  return `GLOBAL SYSTEM ANALYSIS:
Dashboard Stats: ${JSON.stringify(stats, null, 2)}

Provider Performance Comparison:
${JSON.stringify(performance, null, 2)}

Requests by Day (last 14 days):
${JSON.stringify(requestsByDay, null, 2)}

Recent Requests (last ${recentRequests.length}):
Status distribution: ${JSON.stringify(recentRequests.reduce((acc: any, r: any) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {}))}
Mode distribution: ${JSON.stringify(recentRequests.reduce((acc: any, r: any) => { acc[r.mode] = (acc[r.mode] || 0) + 1; return acc; }, {}))}

Analyze:
1. Overall system health and trends
2. Provider comparison — which providers perform best/worst?
3. Load distribution — is traffic balanced optimally?
4. Quality trends — is the system improving over time?
5. Failure patterns — systemic issues?
6. Recommendations for system optimization`;
}

const ANALYSIS_SCHEMA = {
  type: "object" as const,
  properties: {
    findings: {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          type: { type: "string" as const, enum: ["anomaly", "trend", "insight", "warning"] },
          title: { type: "string" as const },
          description: { type: "string" as const },
          severity: { type: "string" as const, enum: ["low", "medium", "high", "critical"] },
        },
        required: ["type", "title", "description", "severity"] as const,
        additionalProperties: false,
      },
    },
    recommendations: {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          action: { type: "string" as const },
          target: { type: "string" as const },
          reason: { type: "string" as const },
          priority: { type: "string" as const, enum: ["low", "medium", "high"] },
        },
        required: ["action", "target", "reason", "priority"] as const,
        additionalProperties: false,
      },
    },
    learnings: {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          pattern: { type: "string" as const },
          context: { type: "string" as const },
          confidence: { type: "number" as const },
          appliesTo: { type: "string" as const, enum: ["branch", "global"] },
        },
        required: ["pattern", "context", "confidence", "appliesTo"] as const,
        additionalProperties: false,
      },
    },
    summary: { type: "string" as const },
  },
  required: ["findings", "recommendations", "learnings", "summary"] as const,
  additionalProperties: false,
};
