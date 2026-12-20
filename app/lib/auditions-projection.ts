// app/lib/auditions-projection.ts
// Pure privacy-safe helpers for GET /api/v1/auditions (TASK-066).

export interface SlotAvailability {
  capacity: number;
  bookedCount: number;
  remaining: number;
  isFull: boolean;
}

export interface RawAuditionSubmission {
  id: number;
  productionId: number | null;
  performerId: number | null;
  slotId: number | null;
  auditionDate: string | null;
  song: string | null;
  monologue: string | null;
  // Sensitive internal fields that MUST never be returned to callers:
  vocalScore?: number | null;
  actingScore?: number | null;
  stagePresenceScore?: number | null;
  danceScore?: number | null;
  adminNotes?: string | null;
  actingNotes?: string | null;
  musicNotes?: string | null;
  choreographyNotes?: string | null;
}

export interface AuditionSubmissionSummary {
  id: number;
  productionId: number | null;
  performerId: number | null;
  slotId: number | null;
  auditionDate: string | null;
  song: string | null;
  monologue: string | null;
}

export function computeSlotAvailability(
  capacity: number,
  bookedCount: number
): SlotAvailability {
  const safeCapacity = Math.max(0, Math.trunc(capacity));
  const safeBooked = Math.max(0, Math.trunc(bookedCount));
  const remaining = Math.max(0, safeCapacity - safeBooked);
  return {
    capacity: safeCapacity,
    bookedCount: safeBooked,
    remaining,
    isFull: remaining === 0,
  };
}

export function projectAuditionSubmission(
  row: RawAuditionSubmission
): AuditionSubmissionSummary {
  return {
    id: row.id,
    productionId: row.productionId,
    performerId: row.performerId,
    slotId: row.slotId,
    auditionDate: row.auditionDate,
    song: row.song,
    monologue: row.monologue,
  };
}
