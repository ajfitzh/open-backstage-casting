// app/lib/shift-check-in.ts
// Pure validation and transition helpers for POST /api/v1/shifts/check-in (TASK-060).

export type CheckInAction = "check_in" | "check_out" | "undo";

export interface CheckInPayload {
  eventId: number;
  subjectPersonId: number;
  action: CheckInAction;
  reversesAuditId?: number;
}

export interface AttendanceSnapshot {
  status: string | null;
  checkInTime: string | null;
  checkOutTime: string | null;
}

export interface AttendanceTransition {
  noOp: boolean;
  status: "checked_in" | "checked_out" | "absent";
  checkInTime: string | null;
  checkOutTime: string | null;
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

const VALID_ACTIONS = new Set<CheckInAction>(["check_in", "check_out", "undo"]);

export function parseCheckInPayload(
  body: unknown
): { ok: true; data: CheckInPayload } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const eventId = parsePositiveInt(obj.eventId);
  if (!eventId) {
    return { ok: false, error: "Valid positive integer eventId is required." };
  }
  const subjectPersonId = parsePositiveInt(obj.subjectPersonId);
  if (!subjectPersonId) {
    return { ok: false, error: "Valid positive integer subjectPersonId is required." };
  }
  if (typeof obj.action !== "string" || !VALID_ACTIONS.has(obj.action as CheckInAction)) {
    return { ok: false, error: "action must be one of check_in, check_out, undo." };
  }
  const action = obj.action as CheckInAction;

  if (action === "undo") {
    const reversesAuditId = parsePositiveInt(obj.reversesAuditId);
    if (!reversesAuditId) {
      return { ok: false, error: "undo requires a valid positive integer reversesAuditId." };
    }
    return { ok: true, data: { eventId, subjectPersonId, action, reversesAuditId } };
  }

  return { ok: true, data: { eventId, subjectPersonId, action } };
}

/**
 * Computes the next attendance state for check_in, check_out, or undo.
 * Repeated check_in / check_out calls are idempotent (`noOp: true`).
 */
export function computeAttendanceTransition(
  current: AttendanceSnapshot | null,
  action: CheckInAction,
  nowIso: string,
  reversingAction?: "check_in" | "check_out"
): AttendanceTransition {
  const isCheckedIn = Boolean(current?.checkInTime) && !current?.checkOutTime;
  const isCheckedOut = Boolean(current?.checkOutTime);

  if (action === "check_in") {
    if (isCheckedIn) {
      return {
        noOp: true,
        status: "checked_in",
        checkInTime: current?.checkInTime ?? nowIso,
        checkOutTime: null,
      };
    }
    return {
      noOp: false,
      status: "checked_in",
      checkInTime: nowIso,
      checkOutTime: null,
    };
  }

  if (action === "check_out") {
    if (!isCheckedIn || isCheckedOut) {
      return {
        noOp: true,
        status: isCheckedOut ? "checked_out" : "absent",
        checkInTime: current?.checkInTime ?? null,
        checkOutTime: current?.checkOutTime ?? null,
      };
    }
    return {
      noOp: false,
      status: "checked_out",
      checkInTime: current?.checkInTime ?? null,
      checkOutTime: nowIso,
    };
  }

  // action === "undo"
  if (reversingAction === "check_out") {
    return {
      noOp: false,
      status: "checked_in",
      checkInTime: current?.checkInTime ?? nowIso,
      checkOutTime: null,
    };
  }

  return {
    noOp: false,
    status: "absent",
    checkInTime: null,
    checkOutTime: null,
  };
}
