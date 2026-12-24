// Protected Drizzle repository for Background-Check-Gated Volunteer Shifts (Milestone G1).
// Uses strict Drizzle column projections on existing tables and never stores SSNs or
// sensitive external report details—only clearance status, dates, and optional provider ref.

import { and, asc, eq } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { revalidateCacheTag, tenantConfigCacheTag } from "@/app/lib/cache-tags";
import {
  DEFAULT_PRODUCTION_VOLUNTEER_SHIFTS_STATE,
  evaluateBackgroundCheckClearance,
  evaluateVolunteerShiftSignup,
  normalizeIsoDate,
  normalizeProductionVolunteerShiftsState,
  normalizeShiftTime,
  normalizeVolunteerClearanceRecord,
  sanitizeVolunteerText,
  type ProductionVolunteerShiftsState,
  type StoredClearanceState,
  type VolunteerClearanceRecord,
  type VolunteerShift,
  type VolunteerSignup,
  type VolunteerSignupEligibility,
} from "@/app/lib/volunteer-shifts-helpers";
import { todayIso } from "@/app/lib/scenario-clock";

export interface VolunteerDirectoryEntry {
  personId: number;
  name: string;
  email: string;
  roles: string[];
  isCommitteeVolunteer: boolean;
  clearance: VolunteerClearanceRecord;
}

export interface VolunteerShiftsDashboardBundle {
  tenantSlug: string;
  organizationName: string;
  productionId: number;
  canonicalProductionId: number;
  productionTitle: string;
  referenceDate: string;
  state: ProductionVolunteerShiftsState;
  volunteers: VolunteerDirectoryEntry[];
}

async function getProjectedOrgBySlug(tenantSlug: string) {
  const cleanSlug = tenantSlug.trim().toLowerCase();
  if (!cleanSlug) return null;
  const db = getDb();
  const [org] = await db
    .select({
      id: schema.organizations.id,
      slug: schema.organizations.slug,
      name: schema.organizations.name,
      settings: schema.organizations.settings,
    })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, cleanSlug))
    .limit(1);
  return org ?? null;
}

async function resolveProjectedProduction(orgId: number, numericId: number) {
  if (!Number.isInteger(numericId) || numericId <= 0) return null;
  const db = getDb();
  const projection = {
    id: schema.productions.id,
    baserowId: schema.productions.baserowId,
    title: schema.productions.title,
    openingNight: schema.productions.openingNight,
    closingNight: schema.productions.closingNight,
  };

  const [byPk] = await db
    .select(projection)
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.id, numericId)
      )
    )
    .limit(1);
  if (byPk) return byPk;

  const [byBaserow] = await db
    .select(projection)
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.baserowId, numericId)
      )
    )
    .limit(1);
  return byBaserow ?? null;
}

function readShiftsStateFromSettings(
  settings: Record<string, unknown> | null,
  candidateIds: number[]
): ProductionVolunteerShiftsState {
  const byShow = settings?.volunteerShiftsByShow;
  if (typeof byShow !== "object" || byShow === null || Array.isArray(byShow)) {
    return normalizeProductionVolunteerShiftsState(
      DEFAULT_PRODUCTION_VOLUNTEER_SHIFTS_STATE
    );
  }
  const record = byShow as Record<string, unknown>;
  for (const id of candidateIds) {
    if (record[String(id)] !== undefined) {
      return normalizeProductionVolunteerShiftsState(record[String(id)]);
    }
  }
  return normalizeProductionVolunteerShiftsState(
    DEFAULT_PRODUCTION_VOLUNTEER_SHIFTS_STATE
  );
}

function readClearancesMapFromSettings(
  settings: Record<string, unknown> | null
): Record<string, unknown> {
  const raw = settings?.volunteerClearancesByPerson;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {};
  }
  return raw as Record<string, unknown>;
}

function displayPersonName(person: {
  fullName: string;
  firstName: string;
  lastName: string;
}): string {
  const full = person.fullName.trim();
  if (full) return full;
  return `${person.firstName.trim()} ${person.lastName.trim()}`.trim();
}

async function persistShiftsState(
  org: { id: number; slug: string; settings: Record<string, unknown> | null },
  prod: { id: number; baserowId: number | null },
  requestedProductionId: number,
  nextState: ProductionVolunteerShiftsState
): Promise<ProductionVolunteerShiftsState> {
  const clean = normalizeProductionVolunteerShiftsState({
    ...nextState,
    updatedAt: new Date().toISOString(),
  });

  const currentSettings = org.settings ?? {};
  const existingByShow =
    typeof currentSettings.volunteerShiftsByShow === "object" &&
    currentSettings.volunteerShiftsByShow !== null &&
    !Array.isArray(currentSettings.volunteerShiftsByShow)
      ? {
          ...(currentSettings.volunteerShiftsByShow as Record<
            string,
            ProductionVolunteerShiftsState
          >),
        }
      : {};

  existingByShow[String(requestedProductionId)] = clean;
  existingByShow[String(prod.id)] = clean;
  if (prod.baserowId !== null) {
    existingByShow[String(prod.baserowId)] = clean;
  }

  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        volunteerShiftsByShow: existingByShow,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return clean;
}

export async function getVolunteerShiftsDashboardPg(
  tenantSlug: string,
  productionId: number
): Promise<VolunteerShiftsDashboardBundle | null> {
  if (!isPostgresEnabled() || !Number.isInteger(productionId) || productionId <= 0) {
    return null;
  }

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return null;

  const prod = await resolveProjectedProduction(org.id, productionId);
  if (!prod) return null;

  const db = getDb();
  const [peopleRows, prefRows] = await Promise.all([
    db
      .select({
        id: schema.people.id,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        fullName: schema.people.fullName,
        email: schema.people.email,
        roles: schema.people.roles,
        backgroundCheckDate: schema.people.backgroundCheckDate,
      })
      .from(schema.people)
      .where(eq(schema.people.organizationId, org.id))
      .orderBy(asc(schema.people.lastName), asc(schema.people.firstName)),
    db
      .select({
        parentPersonId: schema.committeePrefs.parentPersonId,
      })
      .from(schema.committeePrefs)
      .where(
        and(
          eq(schema.committeePrefs.organizationId, org.id),
          eq(schema.committeePrefs.productionId, prod.id)
        )
      ),
  ]);

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const candidateIds = [productionId, prod.id];
  if (prod.baserowId !== null) candidateIds.push(prod.baserowId);
  const state = readShiftsStateFromSettings(settings, candidateIds);
  const clearanceMap = readClearancesMapFromSettings(settings);

  const committeePersonIds = new Set<number>(
    prefRows
      .map((r) => r.parentPersonId)
      .filter((id): id is number => id !== null && Number.isInteger(id))
  );
  const signedUpPersonIds = new Set<number>(state.signups.map((s) => s.personId));

  const volunteers: VolunteerDirectoryEntry[] = [];
  for (const person of peopleRows) {
    const name = displayPersonName(person);
    if (!name) continue;
    const roles = Array.isArray(person.roles) ? person.roles : [];
    const isCommitteeVolunteer = committeePersonIds.has(person.id);
    const isAdultOrVolunteer =
      isCommitteeVolunteer ||
      signedUpPersonIds.has(person.id) ||
      Boolean(person.backgroundCheckDate) ||
      clearanceMap[String(person.id)] !== undefined ||
      roles.some((r) =>
        /parent|guardian|committee|volunteer|staff|admin|director|producer|stage manager/i.test(
          r
        )
      );

    if (!isAdultOrVolunteer) continue;

    volunteers.push({
      personId: person.id,
      name,
      email: person.email || "",
      roles,
      isCommitteeVolunteer,
      clearance: normalizeVolunteerClearanceRecord(
        person.id,
        clearanceMap[String(person.id)],
        person.backgroundCheckDate
      ),
    });
  }

  volunteers.sort((a, b) => {
    if (a.isCommitteeVolunteer !== b.isCommitteeVolunteer) {
      return a.isCommitteeVolunteer ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  return {
    tenantSlug: org.slug,
    organizationName: org.name,
    productionId,
    canonicalProductionId: prod.id,
    productionTitle: prod.title,
    referenceDate: await todayIso(),
    state,
    volunteers,
  };
}

export async function upsertVolunteerShiftPg(
  tenantSlug: string,
  productionId: number,
  input: {
    id?: string;
    roleName: string;
    shiftDate: string;
    startTime: string;
    endTime: string;
    location?: string;
    capacity: number;
    allowWaitlist: boolean;
    requiresBackgroundCheck: boolean;
    notes?: string;
  }
): Promise<{ success: boolean; state?: ProductionVolunteerShiftsState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const prod = await resolveProjectedProduction(org.id, productionId);
  if (!prod) return { success: false, error: "Production not found." };

  const roleName = sanitizeVolunteerText(input.roleName, 120);
  const shiftDate = normalizeIsoDate(input.shiftDate);
  const startTime = normalizeShiftTime(input.startTime);
  const endTime = normalizeShiftTime(input.endTime);

  if (!roleName || !shiftDate || !startTime || !endTime) {
    return {
      success: false,
      error: "Role name, valid shift date (YYYY-MM-DD), and start/end times (HH:MM) are required.",
    };
  }

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const candidateIds = [productionId, prod.id];
  if (prod.baserowId !== null) candidateIds.push(prod.baserowId);
  const current = readShiftsStateFromSettings(settings, candidateIds);

  const shiftId =
    input.id && input.id.trim().length > 0
      ? sanitizeVolunteerText(input.id, 64)
      : `shift-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const nextShift: VolunteerShift = {
    id: shiftId,
    roleName,
    shiftDate,
    startTime,
    endTime,
    location: sanitizeVolunteerText(input.location ?? "", 120),
    capacity: Math.max(0, Math.min(200, Math.floor(input.capacity))),
    allowWaitlist: Boolean(input.allowWaitlist),
    requiresBackgroundCheck: Boolean(input.requiresBackgroundCheck),
    notes: sanitizeVolunteerText(input.notes ?? "", 280),
  };

  const exists = current.shifts.some((s) => s.id === shiftId);
  const nextShifts = exists
    ? current.shifts.map((s) => (s.id === shiftId ? nextShift : s))
    : [...current.shifts, nextShift];

  const saved = await persistShiftsState(
    { id: org.id, slug: org.slug, settings },
    prod,
    productionId,
    { ...current, shifts: nextShifts }
  );

  return { success: true, state: saved };
}

export async function deleteVolunteerShiftPg(
  tenantSlug: string,
  productionId: number,
  shiftId: string
): Promise<{ success: boolean; state?: ProductionVolunteerShiftsState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const prod = await resolveProjectedProduction(org.id, productionId);
  if (!prod) return { success: false, error: "Production not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const candidateIds = [productionId, prod.id];
  if (prod.baserowId !== null) candidateIds.push(prod.baserowId);
  const current = readShiftsStateFromSettings(settings, candidateIds);

  const nextShifts = current.shifts.filter((s) => s.id !== shiftId);
  const nextSignups = current.signups.filter((s) => s.shiftId !== shiftId);

  const saved = await persistShiftsState(
    { id: org.id, slug: org.slug, settings },
    prod,
    productionId,
    { ...current, shifts: nextShifts, signups: nextSignups }
  );

  return { success: true, state: saved };
}

export async function updateVolunteerShiftPolicyPg(
  tenantSlug: string,
  productionId: number,
  input: { validityMonths: number; expiringSoonDays: number }
): Promise<{ success: boolean; state?: ProductionVolunteerShiftsState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const prod = await resolveProjectedProduction(org.id, productionId);
  if (!prod) return { success: false, error: "Production not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const candidateIds = [productionId, prod.id];
  if (prod.baserowId !== null) candidateIds.push(prod.baserowId);
  const current = readShiftsStateFromSettings(settings, candidateIds);

  const saved = await persistShiftsState(
    { id: org.id, slug: org.slug, settings },
    prod,
    productionId,
    {
      ...current,
      validityMonths: input.validityMonths,
      expiringSoonDays: input.expiringSoonDays,
    }
  );

  return { success: true, state: saved };
}

export async function updateVolunteerClearancePg(
  tenantSlug: string,
  input: {
    personId: number;
    state: StoredClearanceState;
    clearedDate: string | null;
    expiresDate: string | null;
    providerRef: string | null;
  }
): Promise<{ success: boolean; clearance?: VolunteerClearanceRecord; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const db = getDb();
  const [person] = await db
    .select({
      id: schema.people.id,
      backgroundCheckDate: schema.people.backgroundCheckDate,
    })
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, org.id),
        eq(schema.people.id, input.personId)
      )
    )
    .limit(1);

  if (!person) return { success: false, error: "Volunteer record not found." };

  const normalized = normalizeVolunteerClearanceRecord(
    person.id,
    {
      state: input.state,
      clearedDate: input.clearedDate,
      expiresDate: input.expiresDate,
      providerRef: input.providerRef,
      updatedAt: new Date().toISOString(),
    },
    null
  );

  const currentSettings = (org.settings as Record<string, unknown> | null) ?? {};
  const existingClearances: Record<string, VolunteerClearanceRecord> = {
    ...(readClearancesMapFromSettings(currentSettings) as Record<
      string,
      VolunteerClearanceRecord
    >),
  };
  existingClearances[String(person.id)] = normalized;

  await Promise.all([
    db
      .update(schema.organizations)
      .set({
        settings: {
          ...currentSettings,
          volunteerClearancesByPerson: existingClearances,
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.organizations.id, org.id)),
    db
      .update(schema.people)
      .set({
        backgroundCheckDate:
          normalized.state === "cleared" ? normalized.clearedDate : null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.people.organizationId, org.id),
          eq(schema.people.id, person.id)
        )
      ),
  ]);

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return { success: true, clearance: normalized };
}

export async function signUpVolunteerForShiftPg(
  tenantSlug: string,
  productionId: number,
  input: {
    shiftId: string;
    personId: number;
    assignedBy: string;
  }
): Promise<{
  success: boolean;
  eligibility?: VolunteerSignupEligibility;
  state?: ProductionVolunteerShiftsState;
  error?: string;
}> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const prod = await resolveProjectedProduction(org.id, productionId);
  if (!prod) return { success: false, error: "Production not found." };

  const db = getDb();
  const [person] = await db
    .select({
      id: schema.people.id,
      backgroundCheckDate: schema.people.backgroundCheckDate,
    })
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, org.id),
        eq(schema.people.id, input.personId)
      )
    )
    .limit(1);

  if (!person) return { success: false, error: "Volunteer not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const candidateIds = [productionId, prod.id];
  if (prod.baserowId !== null) candidateIds.push(prod.baserowId);
  const current = readShiftsStateFromSettings(settings, candidateIds);

  const shift = current.shifts.find((s) => s.id === input.shiftId);
  if (!shift) return { success: false, error: "Volunteer shift not found." };

  const clearanceMap = readClearancesMapFromSettings(settings);
  const clearanceRecord = normalizeVolunteerClearanceRecord(
    person.id,
    clearanceMap[String(person.id)],
    person.backgroundCheckDate
  );

  const referenceDate = await todayIso();
  const clearanceEval = evaluateBackgroundCheckClearance({
    record: clearanceRecord,
    referenceDate,
    targetShiftDate: shift.shiftDate,
    validityMonths: current.validityMonths,
    expiringSoonDays: current.expiringSoonDays,
  });

  const eligibility = evaluateVolunteerShiftSignup({
    shift,
    personId: person.id,
    clearance: clearanceEval,
    allShifts: current.shifts,
    allSignups: current.signups,
  });

  if (!eligibility.eligible) {
    return {
      success: false,
      eligibility,
      error: eligibility.message,
    };
  }

  const nextSignup: VolunteerSignup = {
    id: `signup-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    shiftId: shift.id,
    personId: person.id,
    status: eligibility.targetStatus,
    signedUpAt: new Date().toISOString(),
    assignedBy: sanitizeVolunteerText(input.assignedBy, 120) || undefined,
  };

  const saved = await persistShiftsState(
    { id: org.id, slug: org.slug, settings },
    prod,
    productionId,
    { ...current, signups: [...current.signups, nextSignup] }
  );

  return { success: true, eligibility, state: saved };
}

export async function removeVolunteerFromShiftPg(
  tenantSlug: string,
  productionId: number,
  input: { shiftId: string; personId: number }
): Promise<{ success: boolean; state?: ProductionVolunteerShiftsState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const prod = await resolveProjectedProduction(org.id, productionId);
  if (!prod) return { success: false, error: "Production not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const candidateIds = [productionId, prod.id];
  if (prod.baserowId !== null) candidateIds.push(prod.baserowId);
  const current = readShiftsStateFromSettings(settings, candidateIds);

  const nextSignups = current.signups.filter(
    (s) => !(s.shiftId === input.shiftId && s.personId === input.personId)
  );

  const saved = await persistShiftsState(
    { id: org.id, slug: org.slug, settings },
    prod,
    productionId,
    { ...current, signups: nextSignups }
  );

  return { success: true, state: saved };
}
