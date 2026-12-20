// app/lib/runner-alerts.ts
// Pure helpers for GET/POST /api/v1/live-state/alerts (TASK-061).
// Never alters TV-display payloads.

import type { RunnerAlert } from "@/db/schema/operations";

export interface AcknowledgeAlertPayload {
  eventId: number;
  alertId: string;
}

export interface AcknowledgeAlertResult {
  alreadyAcknowledged: boolean;
  alerts: RunnerAlert[];
}

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function parseAcknowledgeAlertPayload(
  body: unknown
): { ok: true; data: AcknowledgeAlertPayload } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const eventId = parsePositiveInt(obj.eventId);
  if (!eventId) {
    return { ok: false, error: "Valid positive integer eventId is required." };
  }
  if (typeof obj.alertId !== "string" || obj.alertId.trim().length === 0) {
    return { ok: false, error: "Non-empty alertId string is required." };
  }
  return {
    ok: true,
    data: { eventId, alertId: obj.alertId.trim() },
  };
}

/**
 * Idempotently acknowledges a runner alert by removing it from the active list.
 * Repeated acknowledgements return `alreadyAcknowledged: true` without error.
 */
export function acknowledgeAlert(
  alerts: RunnerAlert[],
  alertId: string
): AcknowledgeAlertResult {
  const next = alerts.filter((alert) => alert.id !== alertId);
  return {
    alreadyAcknowledged: next.length === alerts.length,
    alerts: next,
  };
}
