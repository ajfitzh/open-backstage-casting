// app/lib/audition-prefill.ts
// Pure helpers for session-aware audition prefill & dynamic age calculation.

import type { AuditionFormData } from "@/app/components/audition-wizard/types";

export interface LinkedChildProfile {
  id: number;
  firstName: string;
  lastName: string;
  fullName: string;
  dob: string | null;
  headshotUrl: string | null;
  email: string;
  phone: string;
  parentEmail: string;
  parentPhone: string;
}

/**
 * Calculates age in completed years on `referenceDate` from a `YYYY-MM-DD` DOB string.
 * Parses calendar parts directly to avoid UTC/local timezone off-by-one errors.
 */
export function calculateAgeOnDate(
  dob: string | null | undefined,
  referenceDate?: string | Date | null
): number | null {
  if (!dob || typeof dob !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dob.trim());
  if (!match) return null;

  const birthYear = Number.parseInt(match[1], 10);
  const birthMonth = Number.parseInt(match[2], 10);
  const birthDay = Number.parseInt(match[3], 10);
  if (birthMonth < 1 || birthMonth > 12 || birthDay < 1 || birthDay > 31) return null;

  let refYear: number;
  let refMonth: number;
  let refDay: number;

  if (typeof referenceDate === "string" && referenceDate.trim()) {
    const refMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(referenceDate.trim());
    if (!refMatch) return null;
    refYear = Number.parseInt(refMatch[1], 10);
    refMonth = Number.parseInt(refMatch[2], 10);
    refDay = Number.parseInt(refMatch[3], 10);
  } else {
    const ref = referenceDate instanceof Date ? referenceDate : new Date();
    refYear = ref.getUTCFullYear();
    refMonth = ref.getUTCMonth() + 1;
    refDay = ref.getUTCDate();
  }

  let age = refYear - birthYear;
  if (refMonth < birthMonth || (refMonth === birthMonth && refDay < birthDay)) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

/**
 * Maps a linked child's master profile into the AuditionFormData fields
 * so a returning parent only confirms/updates what changed for this show.
 */
export function buildAuditionPrefillPatch(
  child: LinkedChildProfile
): Partial<AuditionFormData> {
  return {
    fullName: child.fullName || `${child.firstName} ${child.lastName}`.trim(),
    dob: child.dob || "",
    headshotUrl: child.headshotUrl || null,
  };
}
