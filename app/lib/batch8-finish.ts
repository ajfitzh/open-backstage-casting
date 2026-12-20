// app/lib/batch8-finish.ts
// Pure helpers for Batch 8 finish: event edit/conflict policy (TASK-115, TASK-116),
// attendance CSV (TASK-118), conflict review (TASK-121), and committee tasks (TASK-126).

export interface EventEditPatch {
  eventDate?: string;
  startTime?: string;
  endTime?: string;
  notes?: string;
  isRequired?: boolean;
  conflictAllowed?: boolean;
}

export function parseEventEditPatch(
  body: unknown
): { ok: true; data: EventEditPatch } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const data: EventEditPatch = {};

  if (obj.eventDate !== undefined) {
    if (typeof obj.eventDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(obj.eventDate.trim())) {
      return { ok: false, error: "eventDate must be YYYY-MM-DD." };
    }
    data.eventDate = obj.eventDate.trim();
  }
  if (obj.startTime !== undefined) {
    if (typeof obj.startTime !== "string") return { ok: false, error: "startTime must be a string." };
    data.startTime = obj.startTime.trim().slice(0, 32);
  }
  if (obj.endTime !== undefined) {
    if (typeof obj.endTime !== "string") return { ok: false, error: "endTime must be a string." };
    data.endTime = obj.endTime.trim().slice(0, 32);
  }
  if (obj.notes !== undefined) {
    if (typeof obj.notes !== "string") return { ok: false, error: "notes must be a string." };
    data.notes = obj.notes.trim().slice(0, 1000);
  }
  if (obj.isRequired !== undefined) {
    if (typeof obj.isRequired !== "boolean") return { ok: false, error: "isRequired must be a boolean." };
    data.isRequired = obj.isRequired;
  }
  if (obj.conflictAllowed !== undefined) {
    if (typeof obj.conflictAllowed !== "boolean") {
      return { ok: false, error: "conflictAllowed must be a boolean." };
    }
    data.conflictAllowed = obj.conflictAllowed;
  }

  return { ok: true, data };
}

export interface AttendanceSummaryRow {
  eventId: number;
  eventDate: string;
  eventType: string;
  presentCount: number;
  absentCount: number;
}

function escapeCsvCell(value: string | number): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function formatAttendanceCsv(rows: AttendanceSummaryRow[]): string {
  const header = "eventId,eventDate,eventType,presentCount,absentCount";
  const lines = rows.map((r) =>
    [r.eventId, r.eventDate, r.eventType, r.presentCount, r.absentCount]
      .map(escapeCsvCell)
      .join(",")
  );
  return [header, ...lines].join("\n");
}

export type ConflictReviewStatus = "approved" | "denied" | "needs_info";

export function parseConflictReviewDecision(
  body: unknown
): { ok: true; status: ConflictReviewStatus; note: string } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const status = obj.status;
  if (status !== "approved" && status !== "denied" && status !== "needs_info") {
    return { ok: false, error: "status must be approved, denied, or needs_info." };
  }
  const note = typeof obj.note === "string" ? obj.note.trim().slice(0, 500) : "";
  return { ok: true, status, note };
}

export interface CommitteeTaskCreateInput {
  committeeName: string;
  title: string;
  dueDate?: string;
}

export function parseCommitteeTaskCreate(
  body: unknown
): { ok: true; data: CommitteeTaskCreateInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const committeeName = typeof obj.committeeName === "string" ? obj.committeeName.trim() : "";
  const title = typeof obj.title === "string" ? obj.title.trim() : "";
  if (!committeeName || committeeName.length > 80) {
    return { ok: false, error: "Valid committeeName (1-80 chars) is required." };
  }
  if (!title || title.length > 200) {
    return { ok: false, error: "Valid title (1-200 chars) is required." };
  }
  const dueDate =
    typeof obj.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.dueDate.trim())
      ? obj.dueDate.trim()
      : undefined;
  return { ok: true, data: { committeeName, title, dueDate } };
}
