// Pure helpers for people.email / secondary_email / family_email.
//
// people.email is the login, password-reset, workspace-discovery, and
// outbound-message address. secondary_email (CYT national individual email)
// is also accepted at login. family_email is a shared household address and
// is NOT a login key — copying it onto every member would make one parent
// address resolve to many people.
//
// Baserow field_6132 ("CYT Account Personal Email") was bulk-loaded with
// datetime strings in Baserow's date-with-time shape (`YYYY-MM-DD HH:MM:SS`).
// Those values must never be stored in an email column.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Baserow date fields that include time are returned as `YYYY-MM-DD HH:MM:SS`
// (space, not `T`). Also reject date-only and ISO-8601 variants.
const DATETIME_LIKE_RE =
  /^\d{4}-\d{2}-\d{2}(?:[ t]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?(?:z|[+-]\d{2}:?\d{2})?$/i;

export type PersonEmailKind = "empty" | "valid" | "datetime" | "invalid";

export type PersonEmailRepairAction = "unchanged" | "backfill-secondary" | "null-invalid";

export interface PersonEmailRepairPlan {
  id?: number;
  action: PersonEmailRepairAction;
  previousEmail: string | null;
  nextEmail: string | null;
  hadFamilyEmail: boolean;
}

export interface ImportedPersonEmails {
  email: string | null;
  secondaryEmail: string | null;
  familyEmail: string | null;
}

function textFromUnknown(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = textFromUnknown(item);
      if (text) return text;
    }
    return "";
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if ("value" in record) return textFromUnknown(record.value);
    if ("email" in record) return textFromUnknown(record.email);
  }
  return "";
}

export function classifyPersonEmail(value: unknown): PersonEmailKind {
  const text = textFromUnknown(value);
  if (!text) return "empty";
  if (DATETIME_LIKE_RE.test(text)) return "datetime";
  if (EMAIL_RE.test(text.toLowerCase())) return "valid";
  return "invalid";
}

/** Lowercase a real email, or return null for blank, datetime, and other non-emails. */
export function sanitizePersonEmail(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = sanitizePersonEmail(item);
      if (found) return found;
    }
    return null;
  }
  const text = textFromUnknown(value);
  if (!text) return null;
  const normalized = text.toLowerCase();
  if (DATETIME_LIKE_RE.test(text) || !EMAIL_RE.test(normalized)) return null;
  return normalized;
}

/**
 * Map the three Baserow people email fields onto Postgres.
 *
 * `personalEmail` is field_6132. When that cell is a timestamp (or any other
 * non-email), fall through to the national individual email for `people.email`.
 * Never fall through to the shared family email.
 */
export function mapImportedPersonEmails(input: {
  personalEmail: unknown;
  individualEmail: unknown;
  familyEmail: unknown;
}): ImportedPersonEmails {
  const personal = sanitizePersonEmail(input.personalEmail);
  const individual = sanitizePersonEmail(input.individualEmail);
  const family = sanitizePersonEmail(input.familyEmail);
  return {
    email: personal ?? individual,
    secondaryEmail: individual,
    familyEmail: family,
  };
}

/**
 * Repair one stored people row.
 *
 * - Valid emails and NULLs are left alone (idempotent; does not invent
 *   addresses for people who never had one).
 * - A datetime or other non-email in `people.email` is replaced with
 *   `secondary_email` when that value is a real email.
 * - Otherwise the bad value is cleared. `family_email` is never copied in.
 */
export function planPersonEmailRepair(row: {
  id?: number;
  email: string | null;
  secondaryEmail: string | null;
  familyEmail?: string | null;
}): PersonEmailRepairPlan {
  const previousEmail = row.email ?? null;
  const kind = classifyPersonEmail(previousEmail);
  const hadFamilyEmail = sanitizePersonEmail(row.familyEmail) !== null;
  if (kind === "empty" || kind === "valid") {
    return {
      id: row.id,
      action: "unchanged",
      previousEmail,
      nextEmail: previousEmail,
      hadFamilyEmail,
    };
  }

  const secondary = sanitizePersonEmail(row.secondaryEmail);
  if (secondary) {
    return {
      id: row.id,
      action: "backfill-secondary",
      previousEmail,
      nextEmail: secondary,
      hadFamilyEmail,
    };
  }

  return {
    id: row.id,
    action: "null-invalid",
    previousEmail,
    nextEmail: null,
    hadFamilyEmail,
  };
}

export interface PersonEmailRepairSummary {
  scanned: number;
  unchanged: number;
  backfillSecondary: number;
  nulled: number;
  nulledWithFamilyEmail: number;
  backfillSharedSecondary: number;
  samples: PersonEmailRepairPlan[];
}

export function summarizePersonEmailRepairs(
  plans: PersonEmailRepairPlan[],
  sampleLimit = 12
): PersonEmailRepairSummary {
  const changed = plans.filter((plan) => plan.action !== "unchanged");
  const backfills = changed.filter((plan) => plan.action === "backfill-secondary");
  const uses = new Map<string, number>();
  for (const plan of backfills) {
    if (!plan.nextEmail) continue;
    uses.set(plan.nextEmail, (uses.get(plan.nextEmail) || 0) + 1);
  }
  let backfillSharedSecondary = 0;
  for (const plan of backfills) {
    if (plan.nextEmail && (uses.get(plan.nextEmail) || 0) > 1) {
      backfillSharedSecondary += 1;
    }
  }

  return {
    scanned: plans.length,
    unchanged: plans.length - changed.length,
    backfillSecondary: backfills.length,
    nulled: changed.filter((plan) => plan.action === "null-invalid").length,
    nulledWithFamilyEmail: changed.filter(
      (plan) => plan.action === "null-invalid" && plan.hadFamilyEmail
    ).length,
    backfillSharedSecondary,
    samples: changed.slice(0, sampleLimit),
  };
}
