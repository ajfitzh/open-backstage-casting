// app/lib/family-profile.ts
// Pure projection and validation helpers for TASK-080 and TASK-081.
// Never log contact details, emergency contacts, or medical/allergy requests.

export interface FamilyProfileProjection {
  personId: number;
  fullName: string;
  phone: string | null;
  address: string | null;
  familyEmail: string | null;
}

export interface FamilyProfilePatch {
  phone?: string | null;
  address?: string | null;
  familyEmail?: string | null;
}

export function projectFamilyProfile(row: {
  id: number;
  fullName: string;
  phone: string | null;
  address: string | null;
  familyEmail: string | null;
}): FamilyProfileProjection {
  return {
    personId: row.id,
    fullName: row.fullName,
    phone: row.phone,
    address: row.address,
    familyEmail: row.familyEmail,
  };
}

function optionalNullableText(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseFamilyProfilePatch(
  body: unknown
): { ok: true; data: FamilyProfilePatch } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const patch: FamilyProfilePatch = {};
  if ("phone" in obj) patch.phone = optionalNullableText(obj.phone);
  if ("address" in obj) patch.address = optionalNullableText(obj.address);
  if ("familyEmail" in obj) patch.familyEmail = optionalNullableText(obj.familyEmail);
  return { ok: true, data: patch };
}

export interface MemberPatchPayload {
  firstName?: string;
  lastName?: string;
  sensitiveChangeRequest?: boolean;
}

export function parseMemberPatch(
  body: unknown
): { ok: true; data: MemberPatchPayload } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const data: MemberPatchPayload = {};
  if (typeof obj.firstName === "string") data.firstName = obj.firstName.trim();
  if (typeof obj.lastName === "string") data.lastName = obj.lastName.trim();
  if (
    typeof obj.allergyUpdateRequest === "string" ||
    typeof obj.medicalUpdateRequest === "string"
  ) {
    // Sensitive updates follow a review-request path rather than direct writes.
    data.sensitiveChangeRequest = true;
  }
  return { ok: true, data };
}
