// app/lib/audition-conflicts.ts
// Minimal read projection for GET /api/v1/auditions/conflicts (TASK-069).

export interface EventConflictLockInput {
  id: number;
  conflictAllowed: boolean | null | undefined;
  isRequired: boolean | null | undefined;
  // Unrelated fields that may exist on upstream rows must not leak:
  notes?: string | null;
  eventDate?: string | null;
  eventType?: string | null;
}

export interface EventConflictLock {
  eventId: number;
  conflictAllowed: boolean;
  isRequired: boolean;
}

/**
 * Projects an event row into the minimal conflict-lock contract.
 * Schema defaults: conflictAllowed = true, isRequired = false.
 */
export function projectEventConflictLock(
  row: EventConflictLockInput
): EventConflictLock {
  return {
    eventId: row.id,
    conflictAllowed: row.conflictAllowed ?? true,
    isRequired: row.isRequired ?? false,
  };
}
