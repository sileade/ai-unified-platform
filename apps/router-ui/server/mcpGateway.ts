/**
 * MCP Gateway — Model Context Protocol Gateway for Agent Orchestration.
 *
 * Provides centralized management of MCP tool servers, enabling AI agents to:
 * 1. Discover and connect to registered MCP tool servers
 * 2. Execute tools with policy-based access control
 * 3. Run multi-step agent workflows with stateful sessions
 * 4. Execute tasks in parallel across multiple agents
 *
 * Architecture:
 * - MCP Server Registry: register/discover/manage MCP tool servers
 * - Tool Execution Engine: proxy tool calls with auth, rate limiting, logging
 * - Session Manager: stateful multi-step agent conversations
 * - Policy Engine: control which agents can access which tools
 */
import { invokeLLM } from "./_core/llm";
import { createSystemLog } from "./db";
import { logger } from "./eventLogger";

// ─── Types ─────────────────────────────────────────────────────────

export interface McpServer {
  id: string;
  name: string;
  description: string;
  endpoint: string;           // URL or local path
  transport: "stdio" | "sse" | "websocket";
  status: "active" | "inactive" | "error" | "discovering";
  tools: McpTool[];
  auth?: {
    type: "api_key" | "oauth" | "none";
    credentials?: string;     // encrypted
  };
  rateLimit?: number;         // max calls per minute
  tags: string[];             // for categorization: "database", "api", "filesystem", etc.
  healthCheckUrl?: string;
  lastHealthCheck?: Date;
  registeredAt: Date;
  updatedAt: Date;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, any>;   // JSON Schema
  outputSchema?: Record<string, any>;
  serverId: string;
  isEnabled: boolean;
  executionCount: number;
  avgLatencyMs: number;
  errorRate: number;
}

export interface McpToolCall {
  id: string;
  sessionId: string;
  toolName: string;
  serverId: string;
  input: Record<string, any>;
  output?: any;
  status: "pending" | "running" | "completed" | "failed";
  latencyMs?: number;
  error?: string;
  calledAt: Date;
  completedAt?: Date;
}

export interface AgentSession {
  id: string;
  agentId: number;
  status: "active" | "completed" | "failed" | "paused";
  steps: AgentStep[];
  context: Record<string, any>;    // accumulated context across steps
  toolCallHistory: McpToolCall[];
  maxSteps: number;
  currentStep: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgentStep {
  stepNumber: number;
  action: "think" | "tool_call" | "respond" | "delegate";
  input: string;
  output?: string;
  toolCalls?: McpToolCall[];
  reasoning?: string;
  timestamp: Date;
}

export interface McpPolicy {
  id: string;
  name: string;
  agentId?: number;           // null = applies to all agents
  allowedServers: string[];   // server IDs, empty = all
  allowedTools: string[];     // tool names, empty = all
  deniedTools: string[];      // explicit denials
  maxToolCallsPerSession: number;
  maxParallelCalls: number;
  requireApproval: boolean;   // human-in-the-loop for sensitive tools
  isActive: boolean;
}

// ─── In-Memory Registry (would be DB-backed in production) ─────────

const serverRegistry = new Map<string, McpServer>();
const sessionStore = new Map<string, AgentSession>();
const policyStore = new Map<string, McpPolicy>();
let toolCallCounter = 0;

// ─── Server Registry ───────────────────────────────────────────────

/**
 * Register a new MCP server
 */
export function registerServer(config: Omit<McpServer, "id" | "registeredAt" | "updatedAt" | "status" | "tools">): McpServer {
  const id = `mcp-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  const server: McpServer = {
    ...config,
    id,
    status: "discovering",
    tools: [],
    registeredAt: new Date(),
    updatedAt: new Date(),
  };

  serverRegistry.set(id, server);
  logger.info("mcp-gateway", "server.registered", `MCP server "${config.name}" registered at ${config.endpoint}`);

  return server;
}

/**
 * Discover tools from an MCP server
 */
export async function discoverServerTools(serverId: string): Promise<McpTool[]> {
  const server = serverRegistry.get(serverId);
  if (!server) throw new Error(`MCP server ${serverId} not found`);

  try {
    // In production, this would make an actual MCP protocol call
    // For now, simulate tool discovery
    const discoveredTools: McpTool[] = [];

    // Update server with discovered tools
    server.tools = discoveredTools;
    server.status = "active";
    server.updatedAt = new Date();

    logger.info("mcp-gateway", "tools.discovered", `Discovered ${discoveredTools.length} tools from "${server.name}"`);

    return discoveredTools;
  } catch (error: any) {
    server.status = "error";
    server.updatedAt = new Date();
    logger.error("mcp-gateway", "discovery.failed", `Tool discovery failed for "${server.name}": ${error.message}`);
    throw error;
  }
}

/**
 * List all registered servers
 */
export function listServers(): McpServer[] {
  return Array.from(serverRegistry.values());
}

/**
 * List all available tools across all active servers
 */
export function listAvailableTools(): McpTool[] {
  const tools: McpTool[] = [];
  for (const server of serverRegistry.values()) {
    if (server.status === "active") {
      tools.push(...server.tools.filter(t => t.isEnabled));
    }
  }
  return tools;
}

/**
 * Get a specific server
 */
export function getServer(serverId: string): McpServer | undefined {
  return serverRegistry.get(serverId);
}

/**
 * Remove a server
 */
export function removeServer(serverId: string): boolean {
  return serverRegistry.delete(serverId);
}

/**
 * Update server status
 */
export function updateServerStatus(serverId: string, status: McpServer["status"]): void {
  const server = serverRegistry.get(serverId);
  if (server) {
    server.status = status;
    server.updatedAt = new Date();
  }
}

// ─── Policy Engine ─────────────────────────────────────────────────

/**
 * Register an access policy
 */
export function registerPolicy(config: Omit<McpPolicy, "id">): McpPolicy {
  const id = `policy-${Date.now()}`;
  const policy: McpPolicy = { ...config, id };
  policyStore.set(id, policy);
  return policy;
}

/**
 * Check if an agent is allowed to call a specific tool
 */
export function checkToolAccess(agentId: number, toolName: string, serverId: string): {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
} {
  const policies = Array.from(policyStore.values()).filter(p =>
    p.isActive && (p.agentId === undefined || p.agentId === agentId)
  );

  if (policies.length === 0) {
    return { allowed: true, requiresApproval: false, reason: "No policies configured — default allow" };
  }

  for (const policy of policies) {
    // Check denied tools first
    if (policy.deniedTools.includes(toolName)) {
      return { allowed: false, requiresApproval: false, reason: `Tool "${toolName}" is explicitly denied by policy "${policy.name}"` };
    }

    // Check allowed servers
    if (policy.allowedServers.length > 0 && !policy.allowedServers.includes(serverId)) {
      return { allowed: false, requiresApproval: false, reason: `Server "${serverId}" is not in allowed list for policy "${policy.name}"` };
    }

    // Check allowed tools
    if (policy.allowedTools.length > 0 && !policy.allowedTools.includes(toolName)) {
      return { allowed: false, requiresApproval: false, reason: `Tool "${toolName}" is not in allowed list for policy "${policy.name}"` };
    }

    if (policy.requireApproval) {
      return { allowed: true, requiresApproval: true, reason: `Policy "${policy.name}" requires human approval` };
    }
  }

  return { allowed: true, requiresApproval: false, reason: "Access granted by policy" };
}

// ─── Tool Execution ────────────────────────────────────────────────

/**
 * Execute a tool call through the MCP gateway
 */
export async function executeToolCall(
  sessionId: string,
  agentId: number,
  toolName: string,
  input: Record<string, any>
): Promise<McpToolCall> {
  const callId = `call-${++toolCallCounter}`;
  const call: McpToolCall = {
    id: callId,
    sessionId,
    toolName,
    serverId: "",
    input,
    status: "pending",
    calledAt: new Date(),
  };

  // Find the tool and its server
  let targetTool: McpTool | undefined;
  let targetServer: McpServer | undefined;

  for (const server of serverRegistry.values()) {
    const tool = server.tools.find(t => t.name === toolName && t.isEnabled);
    if (tool) {
      targetTool = tool;
      targetServer = server;
      call.serverId = server.id;
      break;
    }
  }

  if (!targetTool || !targetServer) {
    call.status = "failed";
    call.error = `Tool "${toolName}" not found in any active MCP server`;
    call.completedAt = new Date();
    return call;
  }

  // Check access policy
  const access = checkToolAccess(agentId, toolName, targetServer.id);
  if (!access.allowed) {
    call.status = "failed";
    call.error = `Access denied: ${access.reason}`;
    call.completedAt = new Date();
    logger.warn("mcp-gateway", "access.denied", `Agent ${agentId} denied access to tool "${toolName}": ${access.reason}`);
    return call;
  }

  // Execute the tool call
  call.status = "running";
  const startTime = Date.now();

  try {
    // In production, this would make an actual MCP protocol call to the server
    // For now, simulate execution
    const result = await simulateToolExecution(targetServer, targetTool, input);

    call.output = result;
    call.status = "completed";
    call.latencyMs = Date.now() - startTime;
    call.completedAt = new Date();

    // Update tool stats
    targetTool.executionCount++;
    targetTool.avgLatencyMs = (targetTool.avgLatencyMs * (targetTool.executionCount - 1) + call.latencyMs) / targetTool.executionCount;

    logger.info("mcp-gateway", "tool.executed", `Tool "${toolName}" executed in ${call.latencyMs}ms`);

  } catch (error: any) {
    call.status = "failed";
    call.error = error.message;
    call.latencyMs = Date.now() - startTime;
    call.completedAt = new Date();

    targetTool.errorRate = (targetTool.errorRate * targetTool.executionCount + 1) / (targetTool.executionCount + 1);
    targetTool.executionCount++;

    logger.error("mcp-gateway", "tool.failed", `Tool "${toolName}" failed: ${error.message}`);
  }

  return call;
}

async function simulateToolExecution(
  server: McpServer,
  tool: McpTool,
  input: Record<string, any>
): Promise<any> {
  // Placeholder for actual MCP protocol communication
  // In production, this would:
  // 1. Establish connection to MCP server (stdio/sse/websocket)
  // 2. Send tool call request
  // 3. Wait for and return response
  return { result: "Tool execution placeholder", input, server: server.name, tool: tool.name };
}

// ─── Session Manager ───────────────────────────────────────────────

/**
 * Create a new agent session for multi-step workflows
 */
export function createSession(agentId: number, maxSteps: number = 10): AgentSession {
  const id = `session-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  const session: AgentSession = {
    id,
    agentId,
    status: "active",
    steps: [],
    context: {},
    toolCallHistory: [],
    maxSteps,
    currentStep: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  sessionStore.set(id, session);
  logger.info("mcp-gateway", "session.created", `Agent session ${id} created for agent ${agentId}`);

  return session;
}

/**
 * Execute a step in an agent session
 */
export async function executeAgentStep(
  sessionId: string,
  userInput: string,
  systemPrompt?: string
): Promise<AgentStep> {
  const session = sessionStore.get(sessionId);
  if (!session) throw new Error(`Session ${sessionId} not found`);
  if (session.status !== "active") throw new Error(`Session ${sessionId} is ${session.status}`);
  if (session.currentStep >= session.maxSteps) {
    session.status = "completed";
    throw new Error(`Session ${sessionId} reached max steps (${session.maxSteps})`);
  }

  session.currentStep++;
  const stepNumber = session.currentStep;

  // Build context from previous steps
  const contextMessages = session.steps.map(s => ({
    step: s.stepNumber,
    action: s.action,
    input: s.input.substring(0, 500),
    output: s.output?.substring(0, 500),
  }));

  // Ask LLM to decide next action
  const availableTools = listAvailableTools();
  const toolDescriptions = availableTools.map(t =>
    `- ${t.name}: ${t.description}`
  ).join("\n");

  const decisionPrompt = `You are an AI agent executing a multi-step task.

Available tools:
${toolDescriptions || "No tools available"}

Previous steps:
${JSON.stringify(contextMessages, null, 2)}

Current accumulated context:
${JSON.stringify(session.context, null, 2)}

User request: ${userInput}

Decide your next action. Return JSON:
- "action": "think" (reason about the task), "tool_call" (use a tool), "respond" (give final answer), or "delegate" (pass to another agent)
- "reasoning": explain your decision
- "toolName": (if action=tool_call) which tool to use
- "toolInput": (if action=tool_call) input parameters as JSON object
- "response": (if action=respond) your final response
- "contextUpdate": any key-value pairs to add to session context`;

  try {
    const result = await invokeLLM({
      messages: [
        { role: "system", content: systemPrompt || "You are a helpful AI agent that can use tools to complete tasks." },
        { role: "user", content: decisionPrompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "agent_step",
          strict: true,
          schema: {
            type: "object",
            properties: {
              action: { type: "string" },
              reasoning: { type: "string" },
              toolName: { type: "string" },
              toolInput: { type: "string" },
              response: { type: "string" },
              contextUpdate: { type: "string" },
            },
            required: ["action", "reasoning", "toolName", "toolInput", "response", "contextUpdate"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = result.choices[0]?.message?.content;
    const parsed = content ? JSON.parse(content as string) : null;

    const step: AgentStep = {
      stepNumber,
      action: (parsed?.action || "respond") as AgentStep["action"],
      input: userInput,
      reasoning: parsed?.reasoning,
      timestamp: new Date(),
    };

    // Execute based on action
    if (parsed?.action === "tool_call" && parsed?.toolName) {
      let toolInput: Record<string, any> = {};
      try {
        toolInput = typeof parsed.toolInput === "string" ? JSON.parse(parsed.toolInput) : (parsed.toolInput || {});
      } catch {
        toolInput = { raw: parsed.toolInput };
      }

      const toolCall = await executeToolCall(sessionId, session.agentId, parsed.toolName, toolInput);
      step.toolCalls = [toolCall];
      step.output = JSON.stringify(toolCall.output);
      session.toolCallHistory.push(toolCall);
    } else if (parsed?.action === "respond") {
      step.output = parsed.response || "No response generated";
      session.status = "completed";
    } else {
      step.output = parsed?.reasoning || "Thinking...";
    }

    // Update context
    if (parsed?.contextUpdate) {
      try {
        const updates = typeof parsed.contextUpdate === "string" ? JSON.parse(parsed.contextUpdate) : parsed.contextUpdate;
        Object.assign(session.context, updates);
      } catch {
        // contextUpdate wasn't valid JSON, skip
      }
    }

    session.steps.push(step);
    session.updatedAt = new Date();

    return step;
  } catch (error: any) {
    const step: AgentStep = {
      stepNumber,
      action: "respond",
      input: userInput,
      output: `Error: ${error.message}`,
      timestamp: new Date(),
    };
    session.steps.push(step);
    session.status = "failed";
    return step;
  }
}

/**
 * Get session details
 */
export function getSession(sessionId: string): AgentSession | undefined {
  return sessionStore.get(sessionId);
}

/**
 * List active sessions
 */
export function listSessions(agentId?: number): AgentSession[] {
  const sessions = Array.from(sessionStore.values());
  if (agentId !== undefined) {
    return sessions.filter(s => s.agentId === agentId);
  }
  return sessions;
}

/**
 * Pause a session
 */
export function pauseSession(sessionId: string): boolean {
  const session = sessionStore.get(sessionId);
  if (session && session.status === "active") {
    session.status = "paused";
    session.updatedAt = new Date();
    return true;
  }
  return false;
}

/**
 * Resume a paused session
 */
export function resumeSession(sessionId: string): boolean {
  const session = sessionStore.get(sessionId);
  if (session && session.status === "paused") {
    session.status = "active";
    session.updatedAt = new Date();
    return true;
  }
  return false;
}

// ─── Parallel Agent Execution ──────────────────────────────────────

/**
 * Execute multiple agent tasks in parallel
 */
export async function executeParallelTasks(
  tasks: Array<{
    agentId: number;
    prompt: string;
    systemPrompt?: string;
    maxSteps?: number;
  }>
): Promise<Array<{ sessionId: string; result: AgentStep | null; error?: string }>> {
  const results = await Promise.allSettled(
    tasks.map(async (task) => {
      const session = createSession(task.agentId, task.maxSteps || 5);
      try {
        const step = await executeAgentStep(session.id, task.prompt, task.systemPrompt);
        return { sessionId: session.id, result: step };
      } catch (error: any) {
        return { sessionId: session.id, result: null, error: error.message };
      }
    })
  );

  return results.map(r =>
    r.status === "fulfilled" ? r.value : { sessionId: "", result: null, error: (r as any).reason?.message || "Unknown error" }
  );
}

// ─── Health Monitoring ─────────────────────────────────────────────

/**
 * Check health of all registered MCP servers
 */
export async function checkServerHealth(): Promise<Array<{ serverId: string; name: string; healthy: boolean; latencyMs?: number }>> {
  const results: Array<{ serverId: string; name: string; healthy: boolean; latencyMs?: number }> = [];

  for (const server of serverRegistry.values()) {
    const startTime = Date.now();
    try {
      // In production, ping the server's health endpoint
      const healthy = server.status === "active";
      results.push({
        serverId: server.id,
        name: server.name,
        healthy,
        latencyMs: Date.now() - startTime,
      });

      server.lastHealthCheck = new Date();
    } catch {
      results.push({
        serverId: server.id,
        name: server.name,
        healthy: false,
        latencyMs: Date.now() - startTime,
      });
      server.status = "error";
    }
  }

  return results;
}

/**
 * Get MCP Gateway statistics
 */
export function getGatewayStats(): {
  totalServers: number;
  activeServers: number;
  totalTools: number;
  activeSessions: number;
  totalToolCalls: number;
  policies: number;
} {
  const servers = Array.from(serverRegistry.values());
  const sessions = Array.from(sessionStore.values());

  return {
    totalServers: servers.length,
    activeServers: servers.filter(s => s.status === "active").length,
    totalTools: servers.reduce((sum, s) => sum + s.tools.length, 0),
    activeSessions: sessions.filter(s => s.status === "active").length,
    totalToolCalls: toolCallCounter,
    policies: policyStore.size,
  };
}
