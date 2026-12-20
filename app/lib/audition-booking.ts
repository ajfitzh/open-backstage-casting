// app/lib/audition-booking.ts
// Pure helpers for POST/DELETE /api/v1/auditions/slots/[slotId]/book (TASK-067).

export type BookingDecision = "book" | "idempotent" | "full";

export function parseSlotId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function evaluateBookingEligibility(input: {
  capacity: number;
  bookedCount: number;
  callerAlreadyInSlot: boolean;
}): BookingDecision {
  if (input.callerAlreadyInSlot) {
    return "idempotent";
  }
  const safeCapacity = Math.max(0, Math.trunc(input.capacity));
  const safeBooked = Math.max(0, Math.trunc(input.bookedCount));
  if (safeBooked >= safeCapacity) {
    return "full";
  }
  return "book";
}
