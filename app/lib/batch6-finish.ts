// app/lib/batch6-finish.ts
// Pure helpers for Batch 6 finish: mailbox mute (TASK-092), explicit read state (TASK-093),
// staff signup sheet validation (TASK-096), and push alert payload shaping (TASK-098).

export function parsePositiveThreadId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function parseMuteBody(body: unknown): { muted: boolean } {
  if (!body || typeof body !== "object") return { muted: true };
  const obj = body as Record<string, unknown>;
  return { muted: typeof obj.muted === "boolean" ? obj.muted : true };
}

export function parseReadStateBody(body: unknown): { read: boolean } {
  if (!body || typeof body !== "object") return { read: true };
  const obj = body as Record<string, unknown>;
  return { read: typeof obj.read === "boolean" ? obj.read : true };
}

export interface SignupSheetInput {
  title: string;
  description: string;
  slots: Array<{ label: string; capacity: number }>;
}

export function parseSignupSheetBody(
  body: unknown
): { ok: true; data: SignupSheetInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const title = typeof obj.title === "string" ? obj.title.trim() : "";
  if (!title || title.length > 160) {
    return { ok: false, error: "Valid title (1-160 chars) is required." };
  }
  const description = typeof obj.description === "string" ? obj.description.trim() : "";
  if (description.length > 1000) {
    return { ok: false, error: "Description must be <= 1000 characters." };
  }
  if (!Array.isArray(obj.slots) || obj.slots.length === 0) {
    return { ok: false, error: "At least one signup slot is required." };
  }
  const slots: Array<{ label: string; capacity: number }> = [];
  for (const rawSlot of obj.slots) {
    if (!rawSlot || typeof rawSlot !== "object") {
      return { ok: false, error: "Each slot must be an object." };
    }
    const s = rawSlot as Record<string, unknown>;
    const label = typeof s.label === "string" ? s.label.trim() : "";
    const capacity = s.capacity;
    if (!label || typeof capacity !== "number" || !Number.isSafeInteger(capacity) || capacity <= 0) {
      return { ok: false, error: "Each slot requires a label and positive integer capacity." };
    }
    slots.push({ label, capacity });
  }
  return { ok: true, data: { title, description, slots } };
}

export type PushAlertKind = "signup_opened" | "shift_reminder" | "shift_changed";

export function buildPushAlertPayload(input: {
  kind: PushAlertKind;
  title: string;
  body: string;
  targetId: number;
}) {
  return {
    category: input.kind,
    aps: {
      alert: {
        title: input.title.trim().slice(0, 120),
        body: input.body.trim().slice(0, 240),
      },
      sound: "default",
    },
    targetId: input.targetId,
  };
}
