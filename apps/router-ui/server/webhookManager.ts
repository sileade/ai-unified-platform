import { getDb } from "./db";
import { webhooks } from "../drizzle/schema";
import { eq, and } from "drizzle-orm";
import { notifyOwner } from "./_core/notification";

export interface WebhookEvent {
  type: string; // e.g. 'provider.failed', 'quality.low', 'decision.applied'
  title: string;
  message: string;
  severity: "info" | "warning" | "error" | "critical";
  data?: Record<string, unknown>;
}

// ─── Format messages per webhook type ─────────────────────────────────
function formatTelegramMessage(event: WebhookEvent): { text: string; parse_mode: string } {
  const icon = event.severity === "critical" ? "🔴" :
    event.severity === "error" ? "🟠" :
    event.severity === "warning" ? "🟡" : "🔵";
  return {
    text: `${icon} *${event.title}*\n\n${event.message}\n\n_Type: ${event.type}_`,
    parse_mode: "Markdown",
  };
}

function formatSlackMessage(event: WebhookEvent): Record<string, unknown> {
  const color = event.severity === "critical" ? "#FF0000" :
    event.severity === "error" ? "#FF8800" :
    event.severity === "warning" ? "#FFCC00" : "#0088FF";
  return {
    attachments: [{
      color,
      title: event.title,
      text: event.message,
      fields: [
        { title: "Type", value: event.type, short: true },
        { title: "Severity", value: event.severity, short: true },
      ],
      ts: Math.floor(Date.now() / 1000),
    }],
  };
}

function formatDiscordMessage(event: WebhookEvent): Record<string, unknown> {
  const color = event.severity === "critical" ? 0xFF0000 :
    event.severity === "error" ? 0xFF8800 :
    event.severity === "warning" ? 0xFFCC00 : 0x0088FF;
  return {
    embeds: [{
      title: event.title,
      description: event.message,
      color,
      fields: [
        { name: "Type", value: event.type, inline: true },
        { name: "Severity", value: event.severity, inline: true },
      ],
      timestamp: new Date().toISOString(),
    }],
  };
}

// ─── Send webhook ─────────────────────────────────────────────────────
async function sendWebhook(
  webhook: typeof webhooks.$inferSelect,
  event: WebhookEvent
): Promise<boolean> {
  try {
    let body: unknown;
    const headers: Record<string, string> = { "Content-Type": "application/json" };

    switch (webhook.type) {
      case "telegram":
        body = formatTelegramMessage(event);
        break;
      case "slack":
        body = formatSlackMessage(event);
        break;
      case "discord":
        body = formatDiscordMessage(event);
        break;
      default:
        body = { event: event.type, title: event.title, message: event.message, severity: event.severity, data: event.data, timestamp: new Date().toISOString() };
    }

    // Add custom headers
    if (webhook.headers && typeof webhook.headers === "object") {
      Object.assign(headers, webhook.headers);
    }

    const response = await fetch(webhook.url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      console.error(`[Webhook] Failed to send to ${webhook.name}: ${response.status}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error(`[Webhook] Error sending to ${webhook.name}:`, error);
    return false;
  }
}

// ─── Dispatch event to all matching webhooks ──────────────────────────
export async function dispatchWebhookEvent(event: WebhookEvent): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;

    const activeWebhooks = await db
      .select()
      .from(webhooks)
      .where(eq(webhooks.isActive, true));

    for (const wh of activeWebhooks) {
      // Check if webhook subscribes to this event type
      const events = (wh.events as string[]) || [];
      if (events.length > 0 && !events.includes(event.type) && !events.includes("*")) {
        continue;
      }

      const success = await sendWebhook(wh, event);
      // Update failure count
      if (!success) {
        await db.update(webhooks)
          .set({ failureCount: wh.failureCount + 1 })
          .where(eq(webhooks.id, wh.id));
      } else {
        await db.update(webhooks)
          .set({ lastTriggeredAt: new Date(), failureCount: 0 })
          .where(eq(webhooks.id, wh.id));
      }
    }

    // Also notify owner for critical/error events
    if (event.severity === "critical" || event.severity === "error") {
      await notifyOwner({ title: event.title, content: event.message });
    }
  } catch (error) {
    console.error("[Webhook] Dispatch error:", error);
  }
}

// ─── Pre-defined event helpers ────────────────────────────────────────
export function emitProviderFailed(providerName: string, error: string) {
  return dispatchWebhookEvent({
    type: "provider.failed",
    title: `Provider Failed: ${providerName}`,
    message: `Provider "${providerName}" encountered an error: ${error}`,
    severity: "error",
    data: { providerName, error },
  });
}

export function emitQualityLow(providerName: string, score: number, threshold: number) {
  return dispatchWebhookEvent({
    type: "quality.low",
    title: `Low Quality Response: ${providerName}`,
    message: `Provider "${providerName}" scored ${score}/9 (threshold: ${threshold})`,
    severity: "warning",
    data: { providerName, score, threshold },
  });
}

export function emitAllProvidersFailing() {
  return dispatchWebhookEvent({
    type: "system.all_providers_failing",
    title: "All Providers Failing",
    message: "All connected AI providers are currently failing. Immediate attention required.",
    severity: "critical",
  });
}

export function emitDecisionApplied(type: string, reasoning: string) {
  return dispatchWebhookEvent({
    type: "decision.applied",
    title: `AI Decision Applied: ${type}`,
    message: reasoning,
    severity: "info",
    data: { decisionType: type },
  });
}

export function emitProviderRecovered(providerName: string) {
  return dispatchWebhookEvent({
    type: "provider.recovered",
    title: `Provider Recovered: ${providerName}`,
    message: `Provider "${providerName}" has been successfully rehabilitated and is back online.`,
    severity: "info",
    data: { providerName },
  });
}
