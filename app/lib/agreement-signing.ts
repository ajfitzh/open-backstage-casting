// app/lib/agreement-signing.ts
// Pure validation helpers for POST /api/v1/agreements/[id]/sign (TASK-074).
// Never log signature, IP, or device data outside the audit store.

export interface SignAgreementPayload {
  typedName: string;
  initials: string | null;
}

export function parseAgreementId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function parseSignAgreementPayload(
  body: unknown
): { ok: true; data: SignAgreementPayload } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  if (typeof obj.typedName !== "string" || obj.typedName.trim().length < 2) {
    return { ok: false, error: "typedName must be at least 2 characters." };
  }
  const initials =
    typeof obj.initials === "string" && obj.initials.trim().length > 0
      ? obj.initials.trim().slice(0, 8)
      : null;
  return {
    ok: true,
    data: { typedName: obj.typedName.trim(), initials },
  };
}
