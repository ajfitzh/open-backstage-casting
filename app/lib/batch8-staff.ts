// app/lib/batch8-staff.ts
// Pure helpers for Batch 8: staff daily call (TASK-114) and stage live-state (TASK-119).

export const LIVE_CALL_STATES = [
  "pre_show",
  "places",
  "act_1",
  "intermission",
  "act_2",
  "curtain_call",
  "hold",
  "all_clear",
] as const;

export type LiveCallState = (typeof LIVE_CALL_STATES)[number];

export interface LiveStatePatchInput {
  productionId: number;
  callState?: LiveCallState;
  activeScene?: string;
  runnerNote?: string;
}

export function parseLiveStatePatch(
  body: unknown
): { ok: true; data: LiveStatePatchInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const productionId = obj.productionId;
  if (typeof productionId !== "number" || !Number.isSafeInteger(productionId) || productionId <= 0) {
    return { ok: false, error: "Valid positive integer productionId is required." };
  }

  let callState: LiveCallState | undefined;
  if (obj.callState !== undefined) {
    if (typeof obj.callState !== "string" || !LIVE_CALL_STATES.includes(obj.callState as LiveCallState)) {
      return { ok: false, error: "Invalid callState value." };
    }
    callState = obj.callState as LiveCallState;
  }

  const activeScene =
    typeof obj.activeScene === "string" ? obj.activeScene.trim().slice(0, 120) : undefined;
  const runnerNote =
    typeof obj.runnerNote === "string" ? obj.runnerNote.trim().slice(0, 300) : undefined;

  return { ok: true, data: { productionId, callState, activeScene, runnerNote } };
}

export function parsePositiveProductionId(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
