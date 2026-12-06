// Pure, framework-free Background-Check-Gated Volunteer Shift Sign-Up helpers (Milestone G1).
// Strict TypeScript types (no `any`), zero framework/DB imports, browser- and Node-safe.

export type BackgroundCheckStatus =
  | "cleared"
  | "expiring-soon"
  | "expired"
  | "pending"
  | "missing"
  | "revoked";

export type StoredClearanceState = "cleared" | "pending" | "revoked" | "missing";

export interface VolunteerClearanceRecord {
  personId: number;
  state: StoredClearanceState;
  clearedDate: string | null;
  expiresDate: string | null;
  providerRef: string | null;
  updatedAt?: string;
}

export interface BackgroundCheckEvaluation {
  status: BackgroundCheckStatus;
  isEligibleForGatedShift: boolean;
  clearedDate: string | null;
  effectiveExpiresDate: string | null;
  daysUntilExpiration: number | null;
  expiresBeforeShift: boolean;
  reason: string;
}

export interface VolunteerShift {
  id: string;
  roleName: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  location: string;
  capacity: number;
  allowWaitlist: boolean;
  requiresBackgroundCheck: boolean;
  notes: string;
}

export type VolunteerSignupStatus = "confirmed" | "waitlisted";

export interface VolunteerSignup {
  id: string;
  shiftId: string;
  personId: number;
  status: VolunteerSignupStatus;
  signedUpAt: string;
  assignedBy?: string;
}

export interface ProductionVolunteerShiftsState {
  validityMonths: number;
  expiringSoonDays: number;
  shifts: VolunteerShift[];
  signups: VolunteerSignup[];
  updatedAt?: string;
}

export type VolunteerSignupRejectionCode =
  | "already_signed_up"
  | "background_check_required"
  | "time_conflict"
  | "shift_full";

export type VolunteerSignupEligibility =
  | {
      eligible: true;
      targetStatus: VolunteerSignupStatus;
      warning: string | null;
      message: string;
    }
  | {
      eligible: false;
      code: VolunteerSignupRejectionCode;
      clearanceStatus?: BackgroundCheckStatus;
      conflictingShiftIds?: string[];
      message: string;
    };

export interface ShiftCoverageSummary {
  shiftId: string;
  roleName: string;
  shiftDate: string;
  requiresBackgroundCheck: boolean;
  capacity: number;
  confirmedCount: number;
  waitlistedCount: number;
  openSlots: number;
  isFull: boolean;
  nonCompliantConfirmedCount: number;
}

export interface VolunteerCoverageRollup {
  totalShifts: number;
  gatedShiftsCount: number;
  openShiftsCount: number;
  totalCapacity: number;
  totalConfirmed: number;
  totalWaitlisted: number;
  openSlots: number;
  fillRatePercent: number;
  fullyStaffedShiftsCount: number;
  understaffedShiftsCount: number;
  compliantConfirmedCount: number;
  nonCompliantConfirmedCount: number;
  perShift: ShiftCoverageSummary[];
}

export const DEFAULT_VALIDITY_MONTHS = 12;
export const DEFAULT_EXPIRING_SOON_DAYS = 30;

export const DEFAULT_GATED_VOLUNTEER_ROLES: readonly string[] = [
  "Backstage Chaperone",
  "Dressing Room Monitor",
  "Greenroom Lead",
  "Stage Door Monitor",
];

export const DEFAULT_OPEN_VOLUNTEER_ROLES: readonly string[] = [
  "Lobby Usher",
  "Concessions",
  "Merch & Cast-Grams",
  "Set Strike",
  "Box Office Greeter",
];

export const DEFAULT_PRODUCTION_VOLUNTEER_SHIFTS_STATE: Readonly<ProductionVolunteerShiftsState> =
  {
    validityMonths: DEFAULT_VALIDITY_MONTHS,
    expiringSoonDays: DEFAULT_EXPIRING_SOON_DAYS,
    shifts: [],
    signups: [],
  };

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_24H_RE = /^(\d{1,2}):(\d{2})$/;
const HTML_TAG_RE = /<[^>]*>/g;
const SCRIPT_STYLE_BLOCK_RE = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sanitizeVolunteerText(
  input: string | null | undefined,
  maxLength = 160
): string {
  if (typeof input !== "string" || input.length === 0) return "";
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 160;
  let cleaned = input
    .replace(SCRIPT_STYLE_BLOCK_RE, " ")
    .replace(HTML_TAG_RE, " ")
    .replace(CONTROL_CHAR_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length > limit) {
    cleaned = `${cleaned.slice(0, Math.max(1, limit - 1)).trimEnd()}…`;
  }
  return cleaned;
}

export function normalizeIsoDate(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const direct = trimmed.match(ISO_DATE_RE);
  if (direct) {
    const year = Number(direct[1]);
    const month = Number(direct[2]);
    const day = Number(direct[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() === year &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day
    ) {
      return `${direct[1]}-${direct[2]}-${direct[3]}`;
    }
    return null;
  }

  // Handle ISO datetime strings like "2026-05-14T18:00:00Z"
  const prefix = trimmed.slice(0, 10);
  if (ISO_DATE_RE.test(prefix)) {
    return normalizeIsoDate(prefix);
  }

  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

function isoDateToUtcMs(isoDate: string): number | null {
  const normalized = normalizeIsoDate(isoDate);
  if (!normalized) return null;
  const match = normalized.match(ISO_DATE_RE);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function addMonthsToIsoDate(isoDate: string, months: number): string | null {
  const normalized = normalizeIsoDate(isoDate);
  if (!normalized) return null;
  const match = normalized.match(ISO_DATE_RE);
  if (!match) return null;

  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const safeMonths = Math.max(1, Math.floor(months));

  const targetMonthTotal = year * 12 + monthIdx + safeMonths;
  const targetYear = Math.floor(targetMonthTotal / 12);
  const targetMonthIdx = targetMonthTotal % 12;
  const maxDayInTargetMonth = new Date(
    Date.UTC(targetYear, targetMonthIdx + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(day, maxDayInTargetMonth);

  const mm = String(targetMonthIdx + 1).padStart(2, "0");
  const dd = String(clampedDay).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

function diffDaysBetweenIsoDates(fromIso: string, toIso: string): number | null {
  const fromMs = isoDateToUtcMs(fromIso);
  const toMs = isoDateToUtcMs(toIso);
  if (fromMs === null || toMs === null) return null;
  return Math.round((toMs - fromMs) / (24 * 60 * 60 * 1000));
}

export function normalizeShiftTime(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = trimmed.match(TIME_24H_RE);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours === 24 && minutes === 0) return "24:00";
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function normalizeVolunteerClearanceRecord(
  personId: number,
  raw: unknown,
  legacyBackgroundCheckDate?: string | null
): VolunteerClearanceRecord {
  const legacyDate = normalizeIsoDate(legacyBackgroundCheckDate);

  if (!isRecord(raw)) {
    return {
      personId,
      state: legacyDate ? "cleared" : "missing",
      clearedDate: legacyDate,
      expiresDate: null,
      providerRef: null,
    };
  }

  const rawState = raw.state;
  const clearedDate = normalizeIsoDate(
    typeof raw.clearedDate === "string" ? raw.clearedDate : legacyDate
  );
  const expiresDate = normalizeIsoDate(
    typeof raw.expiresDate === "string" ? raw.expiresDate : null
  );
  const providerRef =
    sanitizeVolunteerText(typeof raw.providerRef === "string" ? raw.providerRef : "", 64) ||
    null;

  let state: StoredClearanceState;
  if (
    rawState === "cleared" ||
    rawState === "pending" ||
    rawState === "revoked" ||
    rawState === "missing"
  ) {
    state = rawState;
  } else {
    state = clearedDate ? "cleared" : "missing";
  }

  const updatedAt =
    typeof raw.updatedAt === "string" && raw.updatedAt.trim().length > 0
      ? raw.updatedAt.trim()
      : undefined;

  return {
    personId,
    state,
    clearedDate,
    expiresDate,
    providerRef,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

// ============================================================================
// BACKGROUND-CHECK CLEARANCE EVALUATION
// ============================================================================

export interface EvaluateBackgroundCheckInput {
  record?: Partial<VolunteerClearanceRecord> | null;
  legacyBackgroundCheckDate?: string | null;
  referenceDate: string;
  targetShiftDate?: string | null;
  validityMonths?: number;
  expiringSoonDays?: number;
}

export function evaluateBackgroundCheckClearance(
  input: EvaluateBackgroundCheckInput
): BackgroundCheckEvaluation {
  const refDate =
    normalizeIsoDate(input.referenceDate) ?? new Date().toISOString().slice(0, 10);
  const shiftDate = normalizeIsoDate(input.targetShiftDate);
  const validityMonths =
    typeof input.validityMonths === "number" &&
    Number.isFinite(input.validityMonths) &&
    input.validityMonths >= 1 &&
    input.validityMonths <= 36
      ? Math.round(input.validityMonths)
      : DEFAULT_VALIDITY_MONTHS;
  const expiringSoonDays =
    typeof input.expiringSoonDays === "number" &&
    Number.isFinite(input.expiringSoonDays) &&
    input.expiringSoonDays >= 1
      ? Math.round(input.expiringSoonDays)
      : DEFAULT_EXPIRING_SOON_DAYS;

  const state = input.record?.state;
  const clearedDate = normalizeIsoDate(
    input.record?.clearedDate ?? input.legacyBackgroundCheckDate ?? null
  );
  const explicitExpires = normalizeIsoDate(input.record?.expiresDate ?? null);

  if (state === "revoked") {
    return {
      status: "revoked",
      isEligibleForGatedShift: false,
      clearedDate,
      effectiveExpiresDate: explicitExpires,
      daysUntilExpiration: null,
      expiresBeforeShift: false,
      reason: "Background check clearance has been revoked.",
    };
  }

  if (state === "pending") {
    return {
      status: "pending",
      isEligibleForGatedShift: false,
      clearedDate: null,
      effectiveExpiresDate: null,
      daysUntilExpiration: null,
      expiresBeforeShift: false,
      reason: "Background check is currently pending review.",
    };
  }

  if (state === "missing" || (!clearedDate && !explicitExpires)) {
    return {
      status: "missing",
      isEligibleForGatedShift: false,
      clearedDate: null,
      effectiveExpiresDate: null,
      daysUntilExpiration: null,
      expiresBeforeShift: false,
      reason: "No background check clearance on file.",
    };
  }

  const effectiveExpiresDate =
    explicitExpires ?? (clearedDate ? addMonthsToIsoDate(clearedDate, validityMonths) : null);

  if (!effectiveExpiresDate) {
    return {
      status: "missing",
      isEligibleForGatedShift: false,
      clearedDate: null,
      effectiveExpiresDate: null,
      daysUntilExpiration: null,
      expiresBeforeShift: false,
      reason: "Background check date is invalid.",
    };
  }

  const daysUntilExpiration = diffDaysBetweenIsoDates(refDate, effectiveExpiresDate);
  if (daysUntilExpiration !== null && daysUntilExpiration < 0) {
    return {
      status: "expired",
      isEligibleForGatedShift: false,
      clearedDate,
      effectiveExpiresDate,
      daysUntilExpiration,
      expiresBeforeShift: shiftDate !== null ? effectiveExpiresDate < shiftDate : false,
      reason: `Background check expired on ${effectiveExpiresDate}. Renewal required.`,
    };
  }

  // Valid today, but expires BEFORE the target shift date -> flag as expired for that shift
  if (shiftDate !== null && effectiveExpiresDate < shiftDate) {
    return {
      status: "expired",
      isEligibleForGatedShift: false,
      clearedDate,
      effectiveExpiresDate,
      daysUntilExpiration,
      expiresBeforeShift: true,
      reason: `Background check expires on ${effectiveExpiresDate}, before the shift on ${shiftDate}.`,
    };
  }

  if (daysUntilExpiration !== null && daysUntilExpiration <= expiringSoonDays) {
    return {
      status: "expiring-soon",
      isEligibleForGatedShift: true,
      clearedDate,
      effectiveExpiresDate,
      daysUntilExpiration,
      expiresBeforeShift: false,
      reason: `Cleared through ${effectiveExpiresDate} (expires in ${daysUntilExpiration} day${daysUntilExpiration === 1 ? "" : "s"}).`,
    };
  }

  return {
    status: "cleared",
    isEligibleForGatedShift: true,
    clearedDate,
    effectiveExpiresDate,
    daysUntilExpiration,
    expiresBeforeShift: false,
    reason: `Cleared through ${effectiveExpiresDate}.`,
  };
}

// ============================================================================
// SHIFT TIME INTERVALS & OVERLAP CONFLICT DETECTION
// ============================================================================

export function parseShiftIntervalMs(
  shift: Pick<VolunteerShift, "shiftDate" | "startTime" | "endTime">
): { startMs: number; endMs: number } | null {
  const baseDateMs = isoDateToUtcMs(shift.shiftDate);
  const normStart = normalizeShiftTime(shift.startTime);
  const normEnd = normalizeShiftTime(shift.endTime);
  if (baseDateMs === null || !normStart || !normEnd) return null;

  const [startH, startM] = normStart.split(":").map(Number);
  const [endH, endM] = normEnd.split(":").map(Number);

  const startOffsetMs = (startH * 60 + startM) * 60 * 1000;
  let endOffsetMs = (endH * 60 + endM) * 60 * 1000;

  // Overnight shift crossing midnight (e.g., 22:00 -> 01:00)
  if (endOffsetMs <= startOffsetMs) {
    endOffsetMs += 24 * 60 * 60 * 1000;
  }

  return {
    startMs: baseDateMs + startOffsetMs,
    endMs: baseDateMs + endOffsetMs,
  };
}

export function doShiftsOverlap(
  a: Pick<VolunteerShift, "shiftDate" | "startTime" | "endTime">,
  b: Pick<VolunteerShift, "shiftDate" | "startTime" | "endTime">
): boolean {
  const intA = parseShiftIntervalMs(a);
  const intB = parseShiftIntervalMs(b);
  if (!intA || !intB) return false;
  // Strictly overlapping: adjacent shifts (a.endMs === b.startMs) do NOT conflict
  return intA.startMs < intB.endMs && intB.startMs < intA.endMs;
}

export function findOverlappingVolunteerShifts(
  candidateShift: VolunteerShift,
  allShifts: readonly VolunteerShift[],
  allSignups: readonly VolunteerSignup[],
  personId: number
): VolunteerShift[] {
  const shiftById = new Map(allShifts.map((s) => [s.id, s]));
  const conflicts: VolunteerShift[] = [];

  for (const signup of allSignups) {
    if (signup.personId !== personId) continue;
    if (signup.status !== "confirmed") continue;
    if (signup.shiftId === candidateShift.id) continue;

    const existing = shiftById.get(signup.shiftId);
    if (!existing) continue;
    if (doShiftsOverlap(candidateShift, existing)) {
      conflicts.push(existing);
    }
  }

  return conflicts;
}

// ============================================================================
// VOLUNTEER SHIFT SIGN-UP GATING & CAPACITY/WAITLIST ENFORCEMENT
// ============================================================================

export function evaluateVolunteerShiftSignup(input: {
  shift: VolunteerShift;
  personId: number;
  clearance: BackgroundCheckEvaluation;
  allShifts: readonly VolunteerShift[];
  allSignups: readonly VolunteerSignup[];
}): VolunteerSignupEligibility {
  const { shift, personId, clearance, allShifts, allSignups } = input;

  const alreadySignedUp = allSignups.some(
    (s) => s.shiftId === shift.id && s.personId === personId
  );
  if (alreadySignedUp) {
    return {
      eligible: false,
      code: "already_signed_up",
      message: "Volunteer is already signed up for this shift.",
    };
  }

  if (shift.requiresBackgroundCheck && !clearance.isEligibleForGatedShift) {
    return {
      eligible: false,
      code: "background_check_required",
      clearanceStatus: clearance.status,
      message: `${shift.roleName} requires a valid background check through ${shift.shiftDate}. ${clearance.reason}`,
    };
  }

  const overlapping = findOverlappingVolunteerShifts(
    shift,
    allShifts,
    allSignups,
    personId
  );
  if (overlapping.length > 0) {
    const labels = overlapping
      .map((s) => `${s.roleName} (${s.startTime}–${s.endTime})`)
      .join(", ");
    return {
      eligible: false,
      code: "time_conflict",
      conflictingShiftIds: overlapping.map((s) => s.id),
      message: `Schedule conflict with existing shift: ${labels}.`,
    };
  }

  const confirmedCount = allSignups.filter(
    (s) => s.shiftId === shift.id && s.status === "confirmed"
  ).length;
  const safeCapacity = Math.max(0, Math.floor(shift.capacity));

  const warning =
    shift.requiresBackgroundCheck && clearance.status === "expiring-soon"
      ? clearance.reason
      : null;

  if (safeCapacity === 0 || confirmedCount >= safeCapacity) {
    if (shift.allowWaitlist) {
      return {
        eligible: true,
        targetStatus: "waitlisted",
        warning,
        message: `Shift is at capacity (${confirmedCount}/${safeCapacity}); added to waitlist.`,
      };
    }
    return {
      eligible: false,
      code: "shift_full",
      message:
        safeCapacity === 0
          ? "This shift has zero open capacity and waitlist is disabled."
          : `This shift is full (${confirmedCount}/${safeCapacity}) and waitlist is disabled.`,
    };
  }

  return {
    eligible: true,
    targetStatus: "confirmed",
    warning,
    message: `Confirmed for ${shift.roleName} on ${shift.shiftDate}.`,
  };
}

// ============================================================================
// COVERAGE & COMPLIANCE ROLLUP STATS
// ============================================================================

export function computeVolunteerCoverageRollup(input: {
  shifts: readonly VolunteerShift[];
  signups: readonly VolunteerSignup[];
  clearancesByPersonId: ReadonlyMap<number, BackgroundCheckEvaluation>;
  evaluateForShift?: (
    personId: number,
    shiftDate: string
  ) => BackgroundCheckEvaluation;
}): VolunteerCoverageRollup {
  let gatedShiftsCount = 0;
  let openShiftsCount = 0;
  let totalCapacity = 0;
  let totalConfirmed = 0;
  let totalWaitlisted = 0;
  let fullyStaffedShiftsCount = 0;
  let understaffedShiftsCount = 0;
  let compliantConfirmedCount = 0;
  let nonCompliantConfirmedCount = 0;

  const perShift: ShiftCoverageSummary[] = [];

  for (const shift of input.shifts) {
    if (shift.requiresBackgroundCheck) gatedShiftsCount += 1;
    else openShiftsCount += 1;

    const capacity = Math.max(0, Math.floor(shift.capacity));
    const shiftSignups = input.signups.filter((s) => s.shiftId === shift.id);
    const confirmed = shiftSignups.filter((s) => s.status === "confirmed");
    const waitlisted = shiftSignups.filter((s) => s.status === "waitlisted");

    let shiftNonCompliant = 0;
    for (const signup of confirmed) {
      if (!shift.requiresBackgroundCheck) {
        compliantConfirmedCount += 1;
        continue;
      }
      const evaluation = input.evaluateForShift
        ? input.evaluateForShift(signup.personId, shift.shiftDate)
        : input.clearancesByPersonId.get(signup.personId);
      if (evaluation?.isEligibleForGatedShift) {
        compliantConfirmedCount += 1;
      } else {
        nonCompliantConfirmedCount += 1;
        shiftNonCompliant += 1;
      }
    }

    const openSlots = Math.max(0, capacity - confirmed.length);
    const isFull = capacity > 0 && confirmed.length >= capacity;
    if (capacity > 0) {
      if (isFull) fullyStaffedShiftsCount += 1;
      else understaffedShiftsCount += 1;
    }

    totalCapacity += capacity;
    totalConfirmed += confirmed.length;
    totalWaitlisted += waitlisted.length;

    perShift.push({
      shiftId: shift.id,
      roleName: shift.roleName,
      shiftDate: shift.shiftDate,
      requiresBackgroundCheck: shift.requiresBackgroundCheck,
      capacity,
      confirmedCount: confirmed.length,
      waitlistedCount: waitlisted.length,
      openSlots,
      isFull,
      nonCompliantConfirmedCount: shiftNonCompliant,
    });
  }

  const openSlots = Math.max(0, totalCapacity - totalConfirmed);
  const fillRatePercent =
    totalCapacity > 0
      ? Math.min(100, Math.round((totalConfirmed / totalCapacity) * 100))
      : 0;

  return {
    totalShifts: input.shifts.length,
    gatedShiftsCount,
    openShiftsCount,
    totalCapacity,
    totalConfirmed,
    totalWaitlisted,
    openSlots,
    fillRatePercent,
    fullyStaffedShiftsCount,
    understaffedShiftsCount,
    compliantConfirmedCount,
    nonCompliantConfirmedCount,
    perShift,
  };
}

// ============================================================================
// STATE NORMALIZATION
// ============================================================================

export function normalizeProductionVolunteerShiftsState(
  raw: unknown
): ProductionVolunteerShiftsState {
  if (!isRecord(raw)) {
    return {
      ...DEFAULT_PRODUCTION_VOLUNTEER_SHIFTS_STATE,
      shifts: [],
      signups: [],
    };
  }

  const rawValidity = Number(raw.validityMonths);
  const validityMonths =
    Number.isFinite(rawValidity) && rawValidity >= 1 && rawValidity <= 36
      ? Math.round(rawValidity)
      : DEFAULT_VALIDITY_MONTHS;

  const rawExpiring = Number(raw.expiringSoonDays);
  const expiringSoonDays =
    Number.isFinite(rawExpiring) && rawExpiring >= 7 && rawExpiring <= 180
      ? Math.round(rawExpiring)
      : DEFAULT_EXPIRING_SOON_DAYS;

  const shifts: VolunteerShift[] = [];
  const shiftIds = new Set<string>();
  if (Array.isArray(raw.shifts)) {
    for (const item of raw.shifts) {
      if (!isRecord(item)) continue;
      const id = sanitizeVolunteerText(typeof item.id === "string" ? item.id : "", 64);
      const roleName = sanitizeVolunteerText(
        typeof item.roleName === "string" ? item.roleName : "",
        120
      );
      const shiftDate = normalizeIsoDate(
        typeof item.shiftDate === "string" ? item.shiftDate : null
      );
      const startTime = normalizeShiftTime(
        typeof item.startTime === "string" ? item.startTime : null
      );
      const endTime = normalizeShiftTime(
        typeof item.endTime === "string" ? item.endTime : null
      );
      if (!id || !roleName || !shiftDate || !startTime || !endTime || shiftIds.has(id)) {
        continue;
      }
      shiftIds.add(id);
      const rawCap = Number(item.capacity);
      const capacity =
        Number.isFinite(rawCap) && rawCap >= 0 ? Math.min(200, Math.floor(rawCap)) : 1;

      shifts.push({
        id,
        roleName,
        shiftDate,
        startTime,
        endTime,
        location: sanitizeVolunteerText(
          typeof item.location === "string" ? item.location : "",
          120
        ),
        capacity,
        allowWaitlist: typeof item.allowWaitlist === "boolean" ? item.allowWaitlist : true,
        requiresBackgroundCheck:
          typeof item.requiresBackgroundCheck === "boolean"
            ? item.requiresBackgroundCheck
            : false,
        notes: sanitizeVolunteerText(typeof item.notes === "string" ? item.notes : "", 280),
      });
    }
  }

  shifts.sort((a, b) => {
    const dateCmp = a.shiftDate.localeCompare(b.shiftDate);
    if (dateCmp !== 0) return dateCmp;
    const startCmp = a.startTime.localeCompare(b.startTime);
    if (startCmp !== 0) return startCmp;
    return a.roleName.localeCompare(b.roleName);
  });

  const signups: VolunteerSignup[] = [];
  const seenPairs = new Set<string>();
  if (Array.isArray(raw.signups)) {
    for (const item of raw.signups) {
      if (!isRecord(item)) continue;
      const id = sanitizeVolunteerText(typeof item.id === "string" ? item.id : "", 64);
      const shiftId = sanitizeVolunteerText(
        typeof item.shiftId === "string" ? item.shiftId : "",
        64
      );
      const personId = Number(item.personId);
      if (
        !id ||
        !shiftId ||
        !shiftIds.has(shiftId) ||
        !Number.isInteger(personId) ||
        personId <= 0
      ) {
        continue;
      }
      const pairKey = `${shiftId}::${personId}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const status: VolunteerSignupStatus =
        item.status === "waitlisted" ? "waitlisted" : "confirmed";
      const signedUpAt =
        typeof item.signedUpAt === "string" && item.signedUpAt.trim().length > 0
          ? item.signedUpAt.trim()
          : new Date(0).toISOString();
      const assignedBy =
        typeof item.assignedBy === "string" && item.assignedBy.trim().length > 0
          ? sanitizeVolunteerText(item.assignedBy, 120)
          : undefined;

      signups.push({
        id,
        shiftId,
        personId,
        status,
        signedUpAt,
        ...(assignedBy ? { assignedBy } : {}),
      });
    }
  }

  const updatedAt =
    typeof raw.updatedAt === "string" && raw.updatedAt.trim().length > 0
      ? raw.updatedAt.trim()
      : undefined;

  return {
    validityMonths,
    expiringSoonDays,
    shifts,
    signups,
    ...(updatedAt ? { updatedAt } : {}),
  };
}
