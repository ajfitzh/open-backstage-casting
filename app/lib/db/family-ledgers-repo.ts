// Protected Drizzle repository for Unified Family Season Passes & Production Ledgers (Milestone G2).
// Uses strict Drizzle column projections on existing tables—never queries or stores
// payment card numbers, SSNs, medical notes, or authentication credentials.

import { asc, desc, eq } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { revalidateCacheTag, tenantConfigCacheTag } from "@/app/lib/cache-tags";
import {
  DEFAULT_ORGANIZATION_LEDGERS_STATE,
  normalizeLedgerDate,
  normalizeOrganizationLedgersState,
  normalizeSiblingDiscountRule,
  redeemSeasonPassCredits,
  restoreSeasonPassRedemption,
  sanitizeLedgerText,
  type FamilyLedgerEntry,
  type FamilySeasonPass,
  type LedgerEntryCategory,
  type OrganizationLedgersState,
  type SiblingDiscountRule,
} from "@/app/lib/family-ledger-helpers";

export interface FamilyDirectoryRow {
  familyId: number;
  familyName: string;
  email: string;
  studentNames: string[];
}

export interface LedgerSeasonOption {
  id: number;
  name: string;
  startDate: string | null;
  endDate: string | null;
}

export interface LedgerProductionOption {
  id: number;
  title: string;
  seasonId: number | null;
}

export interface FamilyLedgersDashboardBundle {
  tenantSlug: string;
  organizationName: string;
  referenceDate: string;
  families: FamilyDirectoryRow[];
  seasons: LedgerSeasonOption[];
  productions: LedgerProductionOption[];
  state: OrganizationLedgersState;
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

function readLedgersState(settings: Record<string, unknown> | null): OrganizationLedgersState {
  if (!settings || settings.familyLedgersState === undefined) {
    return normalizeOrganizationLedgersState(DEFAULT_ORGANIZATION_LEDGERS_STATE);
  }
  return normalizeOrganizationLedgersState(settings.familyLedgersState);
}

async function persistLedgersState(
  org: { id: number; slug: string; settings: Record<string, unknown> | null },
  nextState: OrganizationLedgersState
): Promise<OrganizationLedgersState> {
  const clean = normalizeOrganizationLedgersState({
    ...nextState,
    updatedAt: new Date().toISOString(),
  });

  const currentSettings = org.settings ?? {};
  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        familyLedgersState: clean,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return clean;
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

export async function getFamilyLedgersDashboardPg(
  tenantSlug: string
): Promise<FamilyLedgersDashboardBundle | null> {
  if (!isPostgresEnabled()) return null;

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const [familyRows, peopleRows, seasonRows, prodRows] = await Promise.all([
    db
      .select({
        id: schema.families.id,
        name: schema.families.name,
        email: schema.families.email,
      })
      .from(schema.families)
      .where(eq(schema.families.organizationId, org.id))
      .orderBy(asc(schema.families.name), asc(schema.families.id)),
    db
      .select({
        id: schema.people.id,
        familyId: schema.people.familyId,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        fullName: schema.people.fullName,
        roles: schema.people.roles,
      })
      .from(schema.people)
      .where(eq(schema.people.organizationId, org.id))
      .orderBy(asc(schema.people.lastName), asc(schema.people.firstName)),
    db
      .select({
        id: schema.seasons.id,
        name: schema.seasons.name,
        startDate: schema.seasons.startDate,
        endDate: schema.seasons.endDate,
      })
      .from(schema.seasons)
      .where(eq(schema.seasons.organizationId, org.id))
      .orderBy(desc(schema.seasons.id)),
    db
      .select({
        id: schema.productions.id,
        title: schema.productions.title,
        seasonId: schema.productions.seasonId,
      })
      .from(schema.productions)
      .where(eq(schema.productions.organizationId, org.id))
      .orderBy(desc(schema.productions.id)),
  ]);

  const studentsByFamilyId = new Map<number, string[]>();
  for (const person of peopleRows) {
    if (person.familyId === null) continue;
    const roles = Array.isArray(person.roles) ? person.roles : [];
    const isAdultRole = roles.some((r) =>
      /parent|guardian|committee|staff|admin|director|producer|contractor/i.test(r)
    );
    if (isAdultRole) continue;
    const name = displayPersonName(person);
    if (!name) continue;
    const list = studentsByFamilyId.get(person.familyId) ?? [];
    list.push(name);
    studentsByFamilyId.set(person.familyId, list);
  }

  const families: FamilyDirectoryRow[] = familyRows.map((f) => ({
    familyId: f.id,
    familyName:
      sanitizeLedgerText(f.name, 140) ||
      sanitizeLedgerText(f.email, 140) ||
      `Family #${f.id}`,
    email: f.email || "",
    studentNames: studentsByFamilyId.get(f.id) ?? [],
  }));

  const state = readLedgersState((org.settings as Record<string, unknown> | null) ?? null);

  return {
    tenantSlug: org.slug,
    organizationName: org.name,
    referenceDate: new Date().toISOString().slice(0, 10),
    families,
    seasons: seasonRows.map((s) => ({
      id: s.id,
      name: s.name,
      startDate: s.startDate ?? null,
      endDate: s.endDate ?? null,
    })),
    productions: prodRows.map((p) => ({
      id: p.id,
      title: p.title,
      seasonId: p.seasonId ?? null,
    })),
    state,
  };
}

export async function addFamilyLedgerEntryPg(
  tenantSlug: string,
  input: {
    familyId: number;
    seasonId?: number | null;
    productionId?: number | null;
    productionTitle?: string | null;
    category: LedgerEntryCategory;
    description: string;
    amountCents: number;
    entryDate: string;
    dueDate?: string | null;
    referenceNote?: string | null;
    createdBy: string;
  }
): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const entryDate = normalizeLedgerDate(input.entryDate);
  if (!entryDate) return { success: false, error: "Valid entry date (YYYY-MM-DD) is required." };
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    return { success: false, error: "Amount must be a positive integer in cents." };
  }

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const current = readLedgersState(settings);

  const nextEntry: FamilyLedgerEntry = {
    id: `led-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    familyId: input.familyId,
    seasonId: input.seasonId ?? null,
    productionId: input.productionId ?? null,
    productionTitle: sanitizeLedgerText(input.productionTitle ?? "", 140) || null,
    category: input.category,
    description: sanitizeLedgerText(input.description, 200) || input.category,
    amountCents: input.amountCents,
    entryDate,
    dueDate: normalizeLedgerDate(input.dueDate ?? null),
    referenceNote: sanitizeLedgerText(input.referenceNote ?? "", 120) || null,
    createdAt: new Date().toISOString(),
    createdBy: sanitizeLedgerText(input.createdBy, 120) || undefined,
  };

  const saved = await persistLedgersState(
    { id: org.id, slug: org.slug, settings },
    { ...current, entries: [...current.entries, nextEntry] }
  );
  return { success: true, state: saved };
}

export async function deleteFamilyLedgerEntryPg(
  tenantSlug: string,
  entryId: string
): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const current = readLedgersState(settings);
  const nextEntries = current.entries.filter((e) => e.id !== entryId);
  if (nextEntries.length === current.entries.length) {
    return { success: false, error: "Ledger entry not found." };
  }

  const saved = await persistLedgersState(
    { id: org.id, slug: org.slug, settings },
    { ...current, entries: nextEntries }
  );
  return { success: true, state: saved };
}

export async function issueFamilySeasonPassPg(
  tenantSlug: string,
  input: {
    familyId: number;
    seasonId?: number | null;
    seasonLabel: string;
    passName: string;
    totalCredits: number;
    expiresDate?: string | null;
    priceCents: number;
    postChargeToLedger: boolean;
    issuedBy: string;
  }
): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const current = readLedgersState(settings);
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);

  const nextPass: FamilySeasonPass = {
    id: `pass-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    familyId: input.familyId,
    seasonId: input.seasonId ?? null,
    seasonLabel: sanitizeLedgerText(input.seasonLabel, 100),
    passName: sanitizeLedgerText(input.passName, 140) || "Family Season Pass",
    totalCredits: Math.max(0, Math.floor(input.totalCredits)),
    expiresDate: normalizeLedgerDate(input.expiresDate ?? null),
    revoked: false,
    priceCents: Math.max(0, Math.trunc(input.priceCents)),
    issuedAt: nowIso,
    redemptions: [],
  };

  const nextEntries = [...current.entries];
  if (input.postChargeToLedger && nextPass.priceCents > 0) {
    nextEntries.push({
      id: `led-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      familyId: input.familyId,
      seasonId: input.seasonId ?? null,
      productionId: null,
      productionTitle: null,
      category: "season-pass",
      description: `${nextPass.passName} (${nextPass.totalCredits} ticket credits)`,
      amountCents: nextPass.priceCents,
      entryDate: todayIso,
      dueDate: todayIso,
      referenceNote: nextPass.id,
      createdAt: nowIso,
      createdBy: sanitizeLedgerText(input.issuedBy, 120) || undefined,
    });
  }

  const saved = await persistLedgersState(
    { id: org.id, slug: org.slug, settings },
    { ...current, entries: nextEntries, passes: [...current.passes, nextPass] }
  );
  return { success: true, state: saved };
}

export async function redeemFamilySeasonPassPg(
  tenantSlug: string,
  input: {
    passId: string;
    credits: number;
    productionId?: number | null;
    productionTitle: string;
    performanceLabel?: string;
    redeemedBy: string;
  }
): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const current = readLedgersState(settings);
  const target = current.passes.find((p) => p.id === input.passId);
  if (!target) return { success: false, error: "Season pass not found." };

  const result = redeemSeasonPassCredits(target, {
    credits: input.credits,
    productionId: input.productionId ?? null,
    productionTitle: input.productionTitle,
    performanceLabel: input.performanceLabel,
    referenceDate: new Date().toISOString().slice(0, 10),
    redeemedBy: input.redeemedBy,
  });

  if (!result.ok) {
    return { success: false, error: result.message };
  }

  const nextPasses = current.passes.map((p) =>
    p.id === target.id ? result.updatedPass : p
  );
  const saved = await persistLedgersState(
    { id: org.id, slug: org.slug, settings },
    { ...current, passes: nextPasses }
  );
  return { success: true, state: saved };
}

export async function restoreFamilySeasonPassRedemptionPg(
  tenantSlug: string,
  input: { passId: string; redemptionId: string }
): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const current = readLedgersState(settings);
  const target = current.passes.find((p) => p.id === input.passId);
  if (!target) return { success: false, error: "Season pass not found." };

  const restored = restoreSeasonPassRedemption(target, input.redemptionId);
  if (!restored.ok) return { success: false, error: restored.message };

  const nextPasses = current.passes.map((p) =>
    p.id === target.id ? restored.updatedPass : p
  );
  const saved = await persistLedgersState(
    { id: org.id, slug: org.slug, settings },
    { ...current, passes: nextPasses }
  );
  return { success: true, state: saved };
}

export async function toggleRevokeFamilySeasonPassPg(
  tenantSlug: string,
  passId: string,
  revoked: boolean
): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const current = readLedgersState(settings);
  if (!current.passes.some((p) => p.id === passId)) {
    return { success: false, error: "Season pass not found." };
  }

  const nextPasses = current.passes.map((p) =>
    p.id === passId ? { ...p, revoked } : p
  );
  const saved = await persistLedgersState(
    { id: org.id, slug: org.slug, settings },
    { ...current, passes: nextPasses }
  );
  return { success: true, state: saved };
}

export async function updateSiblingDiscountRulePg(
  tenantSlug: string,
  rule: SiblingDiscountRule
): Promise<{ success: boolean; state?: OrganizationLedgersState; error?: string }> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const current = readLedgersState(settings);
  const normalizedRule = normalizeSiblingDiscountRule(rule);

  const saved = await persistLedgersState(
    { id: org.id, slug: org.slug, settings },
    { ...current, siblingDiscountRule: normalizedRule }
  );
  return { success: true, state: saved };
}
