// Pure household eligibility helpers (Node ESM unit-test friendly, no @/ imports)

export interface HouseholdMember {
  id?: number | string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  name?: string | null;
  dateOfBirth?: string | null;
  dob?: string | null;
  roles?: string[] | string | null;
  email?: string | null;
}

export interface HouseholdAudition {
  id?: number | string | null;
  studentId?: number | string | null;
  name?: string | null;
  status?: string | null;
  role?: string | null;
  productionId?: number | string | null;
  _show?: {
    id?: number | string | null;
    title?: string | null;
    status?: string | null;
  } | null;
}

export interface UpcomingShowInfo {
  id?: number | string | null;
  title?: string | null;
  status?: string | null;
  productionSession?: string | null;
  track?: string | null;
  minAge?: number | null;
  maxAge?: number | null;
  openingNight?: string | null;
}

export interface HouseholdEligibilityInput {
  familyMembers: HouseholdMember[];
  activeAuditions: HouseholdAudition[];
  upcomingShow: UpcomingShowInfo | null | undefined;
  referenceDate?: Date | string;
}

export interface HouseholdEligibilityResult {
  hasCastOrAuditioningKids: boolean;
  hasEligibleUnregisteredChild: boolean;
  hasAnyDobOnFile: boolean;
  showCastHeader: boolean;
  showAuditionBanner: boolean;
  eligibleChildNames: string[];
}

const INACTIVE_AUDITION_STATUSES = new Set([
  "withdrawn",
  "declined",
  "cancelled",
  "canceled",
  "dropped",
]);

function normalizeName(name: string | null | undefined): string {
  return (name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function getMemberDisplayName(member: HouseholdMember): string {
  const full = (member.fullName || member.name || "").trim();
  if (full) return full;
  const combined = `${member.firstName || ""} ${member.lastName || ""}`.trim();
  return combined || "Student";
}

function parseReferenceDate(referenceDate?: Date | string): Date {
  if (referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime())) {
    return referenceDate;
  }
  if (typeof referenceDate === "string" && referenceDate.trim()) {
    const parsed = parseCalendarDate(referenceDate);
    if (parsed) return parsed;
  }
  return new Date();
}

function parseCalendarDate(raw: string | null | undefined): Date | null {
  const value = (raw || "").trim();
  if (!value || value.toLowerCase() === "not set" || value.toLowerCase() === "unknown") {
    return null;
  }

  // Prefer explicit YYYY-MM-DD parsing to avoid UTC timezone off-by-one shifts
  const isoMatch = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const date = new Date(year, month - 1, day);
      if (
        date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day
      ) {
        return date;
      }
    }
    return null;
  }

  // Support MM/DD/YYYY
  const usMatch = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (usMatch) {
    const month = Number(usMatch[1]);
    const day = Number(usMatch[2]);
    const year = Number(usMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const date = new Date(year, month - 1, day);
      if (
        date.getFullYear() === year &&
        date.getMonth() === month - 1 &&
        date.getDate() === day
      ) {
        return date;
      }
    }
    return null;
  }

  const fallback = new Date(value);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function computeAgeAtDate(
  dob: string | null | undefined,
  referenceDate?: Date | string
): number | null {
  const birth = parseCalendarDate(dob);
  if (!birth) return null;

  const ref = parseReferenceDate(referenceDate);
  let age = ref.getFullYear() - birth.getFullYear();
  const monthDiff = ref.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && ref.getDate() < birth.getDate())) {
    age -= 1;
  }

  if (age < 0 || age > 120) return null;
  return age;
}

export function getShowAgeWindow(upcomingShow: UpcomingShowInfo | null | undefined): {
  minAge: number;
  maxAge: number;
} {
  if (!upcomingShow) return { minAge: 8, maxAge: 18 };

  const explicitMin =
    typeof upcomingShow.minAge === "number" && Number.isFinite(upcomingShow.minAge)
      ? upcomingShow.minAge
      : null;
  const explicitMax =
    typeof upcomingShow.maxAge === "number" && Number.isFinite(upcomingShow.maxAge)
      ? upcomingShow.maxAge
      : null;

  const combinedMeta = [
    upcomingShow.title || "",
    upcomingShow.productionSession || "",
    upcomingShow.track || "",
  ].join(" ");

  const isLiteOrKids = /\b(lite|kids|cyt\s*kids|jr\.?\s*kids)\b/i.test(combinedMeta);
  const defaultMin = isLiteOrKids ? 5 : 8;
  const defaultMax = isLiteOrKids ? 12 : 18;

  return {
    minAge: explicitMin ?? defaultMin,
    maxAge: explicitMax ?? defaultMax,
  };
}

function isActiveHouseholdAudition(audition: HouseholdAudition): boolean {
  const status = (audition.status || "").trim().toLowerCase();
  if (status && INACTIVE_AUDITION_STATUSES.has(status)) return false;
  return true;
}

function isMemberRegisteredForShow(
  member: HouseholdMember,
  auditions: HouseholdAudition[],
  upcomingShowId: number | string | null | undefined
): boolean {
  if (upcomingShowId == null || upcomingShowId === "") return false;
  const targetShowId = String(upcomingShowId);
  const memberId = member.id != null && member.id !== "" ? String(member.id) : null;
  const memberNormName = normalizeName(getMemberDisplayName(member));

  return auditions.some((aud) => {
    if (!isActiveHouseholdAudition(aud)) return false;
    const audShowId = aud._show?.id ?? aud.productionId;
    if (audShowId == null || String(audShowId) !== targetShowId) return false;

    const audStudentId =
      aud.studentId != null && aud.studentId !== "" ? String(aud.studentId) : null;
    if (memberId && audStudentId && memberId === audStudentId) {
      return true;
    }

    const audNormName = normalizeName(aud.name);
    if (memberNormName && audNormName && memberNormName === audNormName) {
      return true;
    }

    return false;
  });
}

export function evaluateHouseholdEligibility({
  familyMembers,
  activeAuditions,
  upcomingShow,
  referenceDate,
}: HouseholdEligibilityInput): HouseholdEligibilityResult {
  const safeMembers = Array.isArray(familyMembers) ? familyMembers : [];
  const safeAuditions = Array.isArray(activeAuditions) ? activeAuditions : [];

  const liveAuditions = safeAuditions.filter(isActiveHouseholdAudition);
  const hasCastOrAuditioningKids = liveAuditions.length > 0;

  let hasAnyDobOnFile = false;
  const eligibleChildNames: string[] = [];
  const seenNames = new Set<string>();

  const { minAge, maxAge } = getShowAgeWindow(upcomingShow);

  for (const member of safeMembers) {
    const rawDob = member.dateOfBirth ?? member.dob ?? null;
    const age = computeAgeAtDate(rawDob, referenceDate);
    if (age !== null) {
      hasAnyDobOnFile = true;
    }

    if (!upcomingShow || age === null) continue;
    if (age < minAge || age > maxAge) continue;

    if (isMemberRegisteredForShow(member, liveAuditions, upcomingShow.id)) {
      continue;
    }

    const displayName = getMemberDisplayName(member);
    const normKey = normalizeName(displayName);
    if (!seenNames.has(normKey)) {
      seenNames.add(normKey);
      eligibleChildNames.push(displayName);
    }
  }

  const hasEligibleUnregisteredChild = Boolean(upcomingShow) && eligibleChildNames.length > 0;

  return {
    hasCastOrAuditioningKids,
    hasEligibleUnregisteredChild,
    hasAnyDobOnFile,
    showCastHeader: hasCastOrAuditioningKids,
    showAuditionBanner: hasEligibleUnregisteredChild,
    eligibleChildNames,
  };
}
