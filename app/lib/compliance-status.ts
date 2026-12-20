// app/lib/compliance-status.ts
// Minimal role-gated projection for GET /api/v1/compliance/status (TASK-076).
// Never exposes underlying clearance documents or notes.

export type ClearanceSummaryState = "valid" | "expiring" | "expired" | "pending";

export interface ClearanceSummaryItem {
  personId: number;
  status: ClearanceSummaryState;
  expiresAt: string | null;
}

const MS_PER_DAY = 86_400_000;
const EXPIRING_WINDOW_DAYS = 30;

export function classifyClearanceStatus(
  expiresAt: string | null | undefined,
  referenceNow = new Date()
): ClearanceSummaryState {
  if (!expiresAt || !expiresAt.trim()) return "pending";
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return "pending";
  const diffDays = (parsed - referenceNow.getTime()) / MS_PER_DAY;
  if (diffDays < 0) return "expired";
  if (diffDays <= EXPIRING_WINDOW_DAYS) return "expiring";
  return "valid";
}
