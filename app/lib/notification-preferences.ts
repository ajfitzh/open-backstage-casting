// app/lib/notification-preferences.ts
// Pure helpers for GET/PATCH /api/v1/notifications/preferences (TASK-099).

export type NotificationCategory = "mailbox" | "callBoard" | "conflicts" | "shifts";

export interface NotificationPreferences {
  mailbox: boolean;
  callBoard: boolean;
  conflicts: boolean;
  shifts: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  mailbox: true,
  callBoard: true,
  conflicts: true,
  shifts: true,
};

const ALLOWED_CATEGORIES = new Set<string>([
  "mailbox",
  "callBoard",
  "conflicts",
  "shifts",
]);

export function parseNotificationPreferencesPatch(
  body: unknown
): { ok: true; data: Partial<NotificationPreferences> } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const patch: Partial<NotificationPreferences> = {};

  for (const [key, value] of Object.entries(obj)) {
    if (!ALLOWED_CATEGORIES.has(key)) {
      return { ok: false, error: `Unsupported notification category: ${key}` };
    }
    if (typeof value !== "boolean") {
      return { ok: false, error: `Category ${key} must be a boolean.` };
    }
    patch[key as NotificationCategory] = value;
  }

  return { ok: true, data: patch };
}

export function mergeNotificationPreferences(
  current: Partial<NotificationPreferences> | undefined,
  patch: Partial<NotificationPreferences>
): NotificationPreferences {
  return {
    mailbox: patch.mailbox ?? current?.mailbox ?? DEFAULT_NOTIFICATION_PREFERENCES.mailbox,
    callBoard: patch.callBoard ?? current?.callBoard ?? DEFAULT_NOTIFICATION_PREFERENCES.callBoard,
    conflicts: patch.conflicts ?? current?.conflicts ?? DEFAULT_NOTIFICATION_PREFERENCES.conflicts,
    shifts: patch.shifts ?? current?.shifts ?? DEFAULT_NOTIFICATION_PREFERENCES.shifts,
  };
}
