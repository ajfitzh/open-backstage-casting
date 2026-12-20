// app/lib/batch9.ts
// Pure helpers for Batch 9: blocking beats (TASK-128), cue timeline (TASK-130),
// teacher attendance (TASK-134), worship service plans (TASK-136), and rentals (TASK-138).

export interface BlockingBeat {
  id: number;
  label: string;
  timestampSec: number;
  positions: Array<{ actorName: string; x: number; y: number }>;
}

export function sortBlockingBeats(beats: BlockingBeat[]): BlockingBeat[] {
  return [...beats].sort((a, b) => a.timestampSec - b.timestampSec || a.id - b.id);
}

export interface CueTimelineItem {
  id: number;
  cueNumber: string;
  department: "lighting" | "sound" | "fly" | "stage";
  timestampSec: number;
  note: string;
}

export function filterCuesByDepartment(
  cues: CueTimelineItem[],
  department: CueTimelineItem["department"] | "all"
): CueTimelineItem[] {
  const ordered = [...cues].sort((a, b) => a.timestampSec - b.timestampSec || a.id - b.id);
  if (department === "all") return ordered;
  return ordered.filter((c) => c.department === department);
}

export type RollCallMark = "present" | "absent" | "late" | "excused";

export function parseTeacherRollCallBody(
  body: unknown
): { ok: true; classId: number; entries: Array<{ studentId: number; mark: RollCallMark }> } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const classId = obj.classId;
  if (typeof classId !== "number" || !Number.isSafeInteger(classId) || classId <= 0) {
    return { ok: false, error: "Valid positive integer classId is required." };
  }
  if (!Array.isArray(obj.entries) || obj.entries.length === 0) {
    return { ok: false, error: "entries array must be non-empty." };
  }
  const allowed: RollCallMark[] = ["present", "absent", "late", "excused"];
  const entries: Array<{ studentId: number; mark: RollCallMark }> = [];
  for (const raw of obj.entries) {
    if (!raw || typeof raw !== "object") {
      return { ok: false, error: "Each roll call entry must be an object." };
    }
    const e = raw as Record<string, unknown>;
    if (
      typeof e.studentId !== "number" ||
      !Number.isSafeInteger(e.studentId) ||
      e.studentId <= 0 ||
      typeof e.mark !== "string" ||
      !allowed.includes(e.mark as RollCallMark)
    ) {
      return { ok: false, error: "Each entry requires positive studentId and valid mark." };
    }
    entries.push({ studentId: e.studentId, mark: e.mark as RollCallMark });
  }
  return { ok: true, classId, entries };
}

export interface RentalOrderItem {
  id: number;
  label: string;
  pickedUp: boolean;
  returned: boolean;
}

export function summarizeRentalStatus(items: RentalOrderItem[]): {
  total: number;
  pickedUp: number;
  returned: number;
  outstanding: number;
} {
  const total = items.length;
  const pickedUp = items.filter((i) => i.pickedUp).length;
  const returned = items.filter((i) => i.returned).length;
  const outstanding = items.filter((i) => i.pickedUp && !i.returned).length;
  return { total, pickedUp, returned, outstanding };
}
