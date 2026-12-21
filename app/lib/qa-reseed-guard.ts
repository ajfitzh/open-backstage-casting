// app/lib/qa-reseed-guard.ts
// Strict QA-only guard for POST /api/qa/reseed.

export interface QaReseedGuardInput {
  enableQaTesterLogin: boolean;
  tenantSlug: string | null | undefined;
  userEmail: string | null | undefined;
  userRole: string | null | undefined;
}

export type QaReseedGuardResult =
  | { ok: true }
  | { ok: false; status: 403 | 404; error: string };

const ADMIN_ROLE_PATTERN = /\b(admin|owner|super\s*admin|platform\s*admin)\b/i;

export function canRunQaReseed(input: QaReseedGuardInput): QaReseedGuardResult {
  if (!input.enableQaTesterLogin) {
    return {
      ok: false,
      status: 404,
      error: "Not found.",
    };
  }

  const slug = (input.tenantSlug || "").trim().toLowerCase();
  if (slug !== "qa") {
    return {
      ok: false,
      status: 403,
      error: "Re-seed is restricted strictly to the qa tenant.",
    };
  }

  const email = (input.userEmail || "").trim().toLowerCase();
  if (!email) {
    return {
      ok: false,
      status: 403,
      error: "Authentication required.",
    };
  }

  const isQaAdminEmail = email === "admin@qa.test";
  const isAdminRole = ADMIN_ROLE_PATTERN.test(input.userRole || "");
  if (!isQaAdminEmail && !isAdminRole) {
    return {
      ok: false,
      status: 403,
      error: "QA admin privileges are required.",
    };
  }

  return { ok: true };
}
