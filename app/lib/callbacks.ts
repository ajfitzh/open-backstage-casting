// app/lib/callbacks.ts
// Pure helpers for GET /api/v1/callbacks and POST /api/v1/callbacks/[id]/ack (TASK-078).

export interface CallbackNoticeSummary {
  id: number;
  productionId: number | null;
  status: string;
  notifiedAt: string | null;
  acknowledged: boolean;
}

export function parseCallbackId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function projectCallbackNotice(row: {
  id: number;
  productionId: number | null;
  callbackStatus: string | null;
  callbackNotifiedAt: Date | string | null;
}): CallbackNoticeSummary {
  const status = row.callbackStatus?.trim() || "invited";
  const notifiedAt = row.callbackNotifiedAt
    ? row.callbackNotifiedAt instanceof Date
      ? row.callbackNotifiedAt.toISOString()
      : new Date(row.callbackNotifiedAt).toISOString()
    : null;
  return {
    id: row.id,
    productionId: row.productionId,
    status,
    notifiedAt,
    acknowledged: status === "acknowledged",
  };
}
