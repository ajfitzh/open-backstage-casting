import { randomUUID } from "crypto";
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import type { RunnerAlert } from "@/db/schema/operations";
import { getOrganizationBySlugPg } from "./core-repo";
import { resolveOrgRowByPkThenBaserowId } from "./id-resolution";
import {
  createEmptyLiveState,
  type LiveCaptionState,
  type ProductionLiveStateDto,
  type ShowCallerBootstrapDto,
  type ShowCallerCastOption,
  type ShowCallerSceneOption,
  type StageClockState,
  type StudentShowPlotDto,
} from "@/app/lib/show-week-types";
import { normalizeStageClockState } from "@/app/lib/stage-clock-helpers";
import { normalizeLiveCaptionState } from "@/app/lib/captions-helpers";
import {
  closeOpenTimingEntries,
  type ProductionRunTimingDto,
  type RunTimingEntry,
  type RunTimingType,
} from "@/app/lib/run-of-show-helpers";
import {
  normalizeMicChannel,
  normalizeMicPlotDcaConfig,
  type ProductionMicPlotDcaConfig,
} from "@/app/lib/mic-plot-helpers";
import {
  normalizeScriptCueFlag,
  normalizeScriptCueFlags,
  type ScriptCueFlag,
} from "@/app/lib/script-cue-helpers";
import {
  EMPTY_PRESET_DECK_STATE,
  normalizePresetDeckState,
  type PresetDeckSceneInput,
  type PresetDeckStudentPlotInput,
  type ProductionPresetDeckState,
} from "@/app/lib/preset-deck-helpers";
import {
  EMPTY_QUICK_CHANGE_CONFIG,
  normalizeQuickChangeConfig,
  type ProductionQuickChangeConfig,
  type QuickChangeCastInput,
  type QuickChangeSceneInput,
} from "@/app/lib/quick-change-helpers";
import {
  EMPTY_TECH_ROSTER_CONFIG,
  normalizeTechRosterConfig,
  type ProductionTechRosterConfig,
  type TechRosterCrewOption,
  type TechRosterEventInput,
} from "@/app/lib/tech-roster-helpers";
import { revalidateCacheTag, tenantConfigCacheTag } from "@/app/lib/cache-tags";

function extId(row: { id: number; baserowId?: number | null }): number {
  return row.baserowId ?? row.id;
}

async function resolveProductionRow(orgId: number, productionId: number) {
  return resolveOrgRowByPkThenBaserowId(getDb(), schema.productions, orgId, productionId);
}

async function resolvePersonRow(orgId: number, personId: number) {
  return resolveOrgRowByPkThenBaserowId(getDb(), schema.people, orgId, personId);
}

function normalizeLiveStateRow(
  productionId: number,
  row: typeof schema.productionLiveState.$inferSelect | undefined
): ProductionLiveStateDto {
  if (!row) return createEmptyLiveState(productionId);
  const alerts = Array.isArray(row.activeRunnerAlerts)
    ? row.activeRunnerAlerts.filter(
        (a): a is RunnerAlert =>
          Boolean(a && typeof a.id === "string" && typeof a.actorName === "string")
      )
    : [];
  const castNames = Array.isArray(row.onDeckCastNames)
    ? row.onDeckCastNames.filter((n): n is string => typeof n === "string" && Boolean(n.trim()))
    : [];
  return {
    productionId,
    currentSceneId: row.currentSceneId ?? null,
    currentSceneLabel: row.currentSceneLabel ?? null,
    onDeckSceneId: row.onDeckSceneId ?? null,
    onDeckSceneLabel: row.onDeckSceneLabel ?? null,
    onDeckCastNames: castNames,
    activeRunnerAlerts: alerts,
    stageClock: normalizeStageClockState(row.stageClock),
    liveCaption: normalizeLiveCaptionState(row.liveCaption),
    rehearsalDismissed: Boolean(row.rehearsalDismissed),
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export async function getProductionLiveStatePg(
  tenantSlug: string,
  productionId: number
): Promise<ProductionLiveStateDto> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return createEmptyLiveState(productionId);
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return createEmptyLiveState(productionId);

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) return createEmptyLiveState(productionId);

  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.productionLiveState)
    .where(
      and(
        eq(schema.productionLiveState.organizationId, org.id),
        eq(schema.productionLiveState.productionId, prod.id)
      )
    )
    .limit(1);

  return normalizeLiveStateRow(productionId, row);
}

export async function upsertProductionLiveStatePg(
  tenantSlug: string,
  productionId: number,
  patch: {
    currentSceneId?: number | null;
    currentSceneLabel?: string | null;
    onDeckSceneId?: number | null;
    onDeckSceneLabel?: string | null;
    onDeckCastNames?: string[];
    activeRunnerAlerts?: RunnerAlert[];
    stageClock?: StageClockState | null;
    liveCaption?: LiveCaptionState | null;
    rehearsalDismissed?: boolean;
  }
): Promise<ProductionLiveStateDto> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) throw new Error("Production not found");

  const db = getDb();
  const existing = await getProductionLiveStatePg(tenantSlug, productionId);
  const now = new Date();

  const nextValues = {
    currentSceneId:
      patch.currentSceneId !== undefined ? patch.currentSceneId : existing.currentSceneId,
    currentSceneLabel:
      patch.currentSceneLabel !== undefined
        ? patch.currentSceneLabel
        : existing.currentSceneLabel,
    onDeckSceneId:
      patch.onDeckSceneId !== undefined ? patch.onDeckSceneId : existing.onDeckSceneId,
    onDeckSceneLabel:
      patch.onDeckSceneLabel !== undefined
        ? patch.onDeckSceneLabel
        : existing.onDeckSceneLabel,
    onDeckCastNames:
      patch.onDeckCastNames !== undefined ? patch.onDeckCastNames : existing.onDeckCastNames,
    activeRunnerAlerts:
      patch.activeRunnerAlerts !== undefined
        ? patch.activeRunnerAlerts
        : existing.activeRunnerAlerts,
    stageClock:
      patch.stageClock !== undefined ? patch.stageClock : existing.stageClock,
    liveCaption:
      patch.liveCaption !== undefined ? patch.liveCaption : existing.liveCaption,
    rehearsalDismissed:
      patch.rehearsalDismissed !== undefined
        ? patch.rehearsalDismissed
        : existing.rehearsalDismissed,
    updatedAt: now,
  };

  const [saved] = await db
    .insert(schema.productionLiveState)
    .values({
      organizationId: org.id,
      productionId: prod.id,
      ...nextValues,
    })
    .onConflictDoUpdate({
      target: [
        schema.productionLiveState.organizationId,
        schema.productionLiveState.productionId,
      ],
      set: nextValues,
    })
    .returning();

  return normalizeLiveStateRow(productionId, saved);
}

export async function getShowCallerBootstrapPg(
  tenantSlug: string,
  productionId: number
): Promise<ShowCallerBootstrapDto | null> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return null;
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) return null;

  const db = getDb();
  const [sceneRows, sceneAssignRows, assignmentRows, liveState] = await Promise.all([
    db
      .select()
      .from(schema.scenes)
      .where(
        and(
          eq(schema.scenes.organizationId, org.id),
          eq(schema.scenes.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.scenes.sortOrder), asc(schema.scenes.id)),
    db
      .select({
        sceneId: schema.sceneAssignments.sceneId,
        personId: schema.sceneAssignments.personId,
        fullName: schema.people.fullName,
      })
      .from(schema.sceneAssignments)
      .leftJoin(schema.people, eq(schema.sceneAssignments.personId, schema.people.id))
      .where(
        and(
          eq(schema.sceneAssignments.organizationId, org.id),
          eq(schema.sceneAssignments.productionId, prod.id)
        )
      ),
    db
      .select({
        personId: schema.assignments.personId,
        roleId: schema.assignments.roleId,
        roleName: schema.blueprintRoles.roleName,
        blueprintRoleId: schema.blueprintRoles.id,
        blueprintRoleBaserowId: schema.blueprintRoles.baserowId,
        personBaserowId: schema.people.baserowId,
        personFullName: schema.people.fullName,
      })
      .from(schema.assignments)
      .leftJoin(
        schema.blueprintRoles,
        eq(schema.assignments.roleId, schema.blueprintRoles.id)
      )
      .leftJoin(schema.people, eq(schema.assignments.personId, schema.people.id))
      .where(
        and(
          eq(schema.assignments.organizationId, org.id),
          eq(schema.assignments.productionId, prod.id)
        )
      ),
    getProductionLiveStatePg(tenantSlug, productionId),
  ]);

  // Build person name lookups (by internal id and external baserowId) and blueprintRole -> person names
  const nameByAnyPersonId = new Map<number, string>();
  const namesByBlueprintRoleId = new Map<number, Set<string>>();
  const castMap = new Map<number, ShowCallerCastOption>();

  for (const row of assignmentRows) {
    if (!row.personId || !row.personFullName) continue;
    const cleanName = row.personFullName.trim();
    if (!cleanName) continue;

    nameByAnyPersonId.set(row.personId, cleanName);
    if (row.personBaserowId) {
      nameByAnyPersonId.set(row.personBaserowId, cleanName);
    }

    if (row.blueprintRoleId) {
      const set = namesByBlueprintRoleId.get(row.blueprintRoleId) ?? new Set<string>();
      set.add(cleanName);
      namesByBlueprintRoleId.set(row.blueprintRoleId, set);
    }
    if (row.blueprintRoleBaserowId) {
      const set = namesByBlueprintRoleId.get(row.blueprintRoleBaserowId) ?? new Set<string>();
      set.add(cleanName);
      namesByBlueprintRoleId.set(row.blueprintRoleBaserowId, set);
    }

    const externalPersonId = row.personBaserowId ?? row.personId;
    const existing = castMap.get(externalPersonId);
    const cleanRole = row.roleName?.trim() || "";
    if (existing) {
      if (cleanRole && !existing.roles.includes(cleanRole)) {
        existing.roles.push(cleanRole);
      }
    } else {
      castMap.set(externalPersonId, {
        personId: externalPersonId,
        name: cleanName,
        roles: cleanRole ? [cleanRole] : [],
      });
    }
  }

  // Scene assignments grouped by internal sceneId
  const assignedNamesByScene = new Map<number, Set<string>>();
  for (const sa of sceneAssignRows) {
    if (!sa.sceneId || !sa.fullName?.trim()) continue;
    const set = assignedNamesByScene.get(sa.sceneId) ?? new Set<string>();
    set.add(sa.fullName.trim());
    assignedNamesByScene.set(sa.sceneId, set);
  }

  const scenes: ShowCallerSceneOption[] = sceneRows.map((scene, idx) => {
    const names = new Set<string>();

    // 1. Direct scene_assignments
    const direct = assignedNamesByScene.get(scene.id);
    if (direct) {
      for (const n of direct) names.add(n);
    }

    // 2. Blocking beats positions (keys are personIds)
    const beats = Array.isArray(scene.blockingData?.beats) ? scene.blockingData.beats : [];
    for (const beat of beats) {
      if (!beat?.positions || typeof beat.positions !== "object") continue;
      for (const actorKey of Object.keys(beat.positions)) {
        const numericKey = Number(actorKey);
        if (Number.isFinite(numericKey) && nameByAnyPersonId.has(numericKey)) {
          names.add(nameByAnyPersonId.get(numericKey)!);
        }
      }
    }

    // 3. Blueprint role IDs mapped to cast assignments
    if (Array.isArray(scene.blueprintRoleIds)) {
      for (const bpId of scene.blueprintRoleIds) {
        const bpNames = namesByBlueprintRoleId.get(bpId);
        if (bpNames) {
          for (const n of bpNames) names.add(n);
        }
      }
    }

    return {
      id: extId(scene),
      name: scene.sceneName,
      act: scene.act || "",
      order: scene.sortOrder ?? idx + 1,
      castNames: Array.from(names).sort((a, b) => a.localeCompare(b)),
    };
  });

  const cast = Array.from(castMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  return {
    productionId,
    productionTitle: prod.title,
    scenes,
    cast,
    liveState,
  };
}

export async function getStudentShowPlotsPg(
  tenantSlug: string,
  productionId: number
): Promise<StudentShowPlotDto[]> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return [];
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) return [];

  const db = getDb();
  const rows = await db
    .select({
      personId: schema.studentShowPlots.personId,
      personBaserowId: schema.people.baserowId,
      micNumber: schema.studentShowPlots.micNumber,
      personalProps: schema.studentShowPlots.personalProps,
      quickChanges: schema.studentShowPlots.quickChanges,
      updatedAt: schema.studentShowPlots.updatedAt,
    })
    .from(schema.studentShowPlots)
    .leftJoin(schema.people, eq(schema.studentShowPlots.personId, schema.people.id))
    .where(
      and(
        eq(schema.studentShowPlots.organizationId, org.id),
        eq(schema.studentShowPlots.productionId, prod.id)
      )
    );

  return rows.map((r) => ({
    personId: r.personId,
    externalPersonId: r.personBaserowId ?? r.personId,
    productionId,
    micNumber: r.micNumber ?? null,
    personalProps: r.personalProps ?? null,
    quickChanges: r.quickChanges ?? null,
    updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
  }));
}

export async function getStudentShowPlotsForFamilyPg(
  tenantSlug: string,
  productionIds: number[],
  personIds: number[]
): Promise<StudentShowPlotDto[]> {
  if (!isPostgresEnabled() || productionIds.length === 0 || personIds.length === 0) {
    return [];
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const db = getDb();
  const [prodRows, peopleRows] = await Promise.all([
    db
      .select({ id: schema.productions.id, baserowId: schema.productions.baserowId })
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.organizationId, org.id),
          or(
            inArray(schema.productions.id, productionIds),
            inArray(schema.productions.baserowId, productionIds)
          )
        )
      ),
    db
      .select({ id: schema.people.id, baserowId: schema.people.baserowId })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, org.id),
          or(
            inArray(schema.people.id, personIds),
            inArray(schema.people.baserowId, personIds)
          )
        )
      ),
  ]);

  if (prodRows.length === 0 || peopleRows.length === 0) return [];

  const internalProdIds = prodRows.map((p) => p.id);
  const internalPersonIds = peopleRows.map((p) => p.id);
  const extProdByInternal = new Map<number, number>(
    prodRows.map((p) => [p.id, extId(p)])
  );
  const extPersonByInternal = new Map<number, number>(
    peopleRows.map((p) => [p.id, extId(p)])
  );

  const rows = await db
    .select()
    .from(schema.studentShowPlots)
    .where(
      and(
        eq(schema.studentShowPlots.organizationId, org.id),
        inArray(schema.studentShowPlots.productionId, internalProdIds),
        inArray(schema.studentShowPlots.personId, internalPersonIds)
      )
    );

  return rows.map((r) => ({
    personId: r.personId,
    externalPersonId: extPersonByInternal.get(r.personId) ?? r.personId,
    productionId: extProdByInternal.get(r.productionId) ?? r.productionId,
    micNumber: r.micNumber ?? null,
    personalProps: r.personalProps ?? null,
    quickChanges: r.quickChanges ?? null,
    updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
  }));
}

export async function upsertStudentShowPlotPg(
  tenantSlug: string,
  productionId: number,
  personId: number,
  data: {
    micNumber?: string | null;
    personalProps?: string | null;
    quickChanges?: string | null;
  }
): Promise<StudentShowPlotDto> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const [prod, person] = await Promise.all([
    resolveProductionRow(org.id, productionId),
    resolvePersonRow(org.id, personId),
  ]);
  if (!prod) throw new Error("Production not found");
  if (!person) throw new Error("Student/person not found");

  const clean = (val: string | null | undefined, maxLen: number): string | null => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed ? trimmed.slice(0, maxLen) : null;
  };

  const values = {
    micNumber: clean(data.micNumber, 60),
    personalProps: clean(data.personalProps, 400),
    quickChanges: clean(data.quickChanges, 500),
    updatedAt: new Date(),
  };

  const db = getDb();
  const [saved] = await db
    .insert(schema.studentShowPlots)
    .values({
      organizationId: org.id,
      productionId: prod.id,
      personId: person.id,
      ...values,
    })
    .onConflictDoUpdate({
      target: [
        schema.studentShowPlots.organizationId,
        schema.studentShowPlots.productionId,
        schema.studentShowPlots.personId,
      ],
      set: values,
    })
    .returning();

  return {
    personId: person.id,
    externalPersonId: extId(person),
    productionId,
    micNumber: saved.micNumber ?? null,
    personalProps: saved.personalProps ?? null,
    quickChanges: saved.quickChanges ?? null,
    updatedAt: saved.updatedAt ? saved.updatedAt.toISOString() : null,
  };
}

// ---------------------------------------------------------------------------
// A2: Production Run-of-Show Stopwatch & Act/Scene Timings
// ---------------------------------------------------------------------------

function normalizeRunTimingRow(
  externalProductionId: number,
  row: typeof schema.productionRunTimings.$inferSelect
): ProductionRunTimingDto {
  const runType: RunTimingType =
    row.runType === "rehearsal" || row.runType === "dress" ? row.runType : "performance";
  const entries = Array.isArray(row.entries)
    ? row.entries.filter(
        (e): e is RunTimingEntry =>
          Boolean(e && typeof e.id === "string" && typeof e.sceneLabel === "string")
      )
    : [];
  return {
    id: row.id,
    productionId: externalProductionId,
    runLabel: row.runLabel,
    runType,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    entries,
    createdBy: row.createdBy ?? null,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export async function listProductionRunTimingsPg(
  tenantSlug: string,
  productionId: number
): Promise<ProductionRunTimingDto[]> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return [];
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) return [];

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.productionRunTimings)
    .where(
      and(
        eq(schema.productionRunTimings.organizationId, org.id),
        eq(schema.productionRunTimings.productionId, prod.id)
      )
    )
    .orderBy(desc(schema.productionRunTimings.startedAt), desc(schema.productionRunTimings.id))
    .limit(40);

  return rows.map((r) => normalizeRunTimingRow(productionId, r));
}

export async function startProductionRunTimingPg(
  tenantSlug: string,
  productionId: number,
  input: {
    runLabel: string;
    runType: RunTimingType;
    initialSceneId?: number | null;
    initialSceneLabel?: string | null;
    initialActLabel?: string | null;
    createdBy?: string | null;
  }
): Promise<ProductionRunTimingDto> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) throw new Error("Production not found");

  const now = new Date();
  const nowIso = now.toISOString();
  const initialEntries: RunTimingEntry[] = input.initialSceneLabel?.trim()
    ? [
        {
          id: randomUUID().slice(0, 12),
          sceneId: input.initialSceneId ?? null,
          sceneLabel: input.initialSceneLabel.trim(),
          actLabel: input.initialActLabel?.trim() || "Act I",
          startedAt: nowIso,
          endedAt: null,
          durationSec: null,
        },
      ]
    : [];

  const db = getDb();
  const [created] = await db
    .insert(schema.productionRunTimings)
    .values({
      organizationId: org.id,
      productionId: prod.id,
      runLabel: input.runLabel.trim(),
      runType: input.runType,
      startedAt: now,
      endedAt: null,
      entries: initialEntries,
      createdBy: input.createdBy?.trim() || null,
      updatedAt: now,
    })
    .returning();

  return normalizeRunTimingRow(productionId, created);
}

export async function logRunTimingSplitPg(
  tenantSlug: string,
  productionId: number,
  runId: number,
  input: {
    sceneId?: number | null;
    sceneLabel: string;
    actLabel: string;
  }
): Promise<ProductionRunTimingDto | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) throw new Error("Production not found");

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.productionRunTimings)
    .where(
      and(
        eq(schema.productionRunTimings.organizationId, org.id),
        eq(schema.productionRunTimings.productionId, prod.id),
        eq(schema.productionRunTimings.id, runId)
      )
    )
    .limit(1);

  if (!existing) return null;

  const now = new Date();
  const nowIso = now.toISOString();
  const prevEntries = Array.isArray(existing.entries) ? existing.entries : [];
  const closedPrev = closeOpenTimingEntries(prevEntries, nowIso);
  const nextEntry: RunTimingEntry = {
    id: randomUUID().slice(0, 12),
    sceneId: input.sceneId ?? null,
    sceneLabel: input.sceneLabel.trim(),
    actLabel: input.actLabel.trim() || "Act I",
    startedAt: nowIso,
    endedAt: null,
    durationSec: null,
  };

  const [updated] = await db
    .update(schema.productionRunTimings)
    .set({
      entries: [...closedPrev, nextEntry],
      endedAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.productionRunTimings.organizationId, org.id),
        eq(schema.productionRunTimings.productionId, prod.id),
        eq(schema.productionRunTimings.id, existing.id)
      )
    )
    .returning();

  return normalizeRunTimingRow(productionId, updated);
}

export async function finishProductionRunTimingPg(
  tenantSlug: string,
  productionId: number,
  runId: number
): Promise<ProductionRunTimingDto | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) throw new Error("Production not found");

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.productionRunTimings)
    .where(
      and(
        eq(schema.productionRunTimings.organizationId, org.id),
        eq(schema.productionRunTimings.productionId, prod.id),
        eq(schema.productionRunTimings.id, runId)
      )
    )
    .limit(1);

  if (!existing) return null;

  const now = new Date();
  const nowIso = now.toISOString();
  const closedEntries = closeOpenTimingEntries(
    Array.isArray(existing.entries) ? existing.entries : [],
    nowIso
  );

  const [updated] = await db
    .update(schema.productionRunTimings)
    .set({
      entries: closedEntries,
      endedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.productionRunTimings.organizationId, org.id),
        eq(schema.productionRunTimings.productionId, prod.id),
        eq(schema.productionRunTimings.id, existing.id)
      )
    )
    .returning();

  return normalizeRunTimingRow(productionId, updated);
}

export async function deleteProductionRunTimingPg(
  tenantSlug: string,
  productionId: number,
  runId: number
): Promise<boolean> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return false;

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) return false;

  const db = getDb();
  const [deleted] = await db
    .delete(schema.productionRunTimings)
    .where(
      and(
        eq(schema.productionRunTimings.organizationId, org.id),
        eq(schema.productionRunTimings.productionId, prod.id),
        eq(schema.productionRunTimings.id, runId)
      )
    )
    .returning({ id: schema.productionRunTimings.id });

  return Boolean(deleted);
}

// ---------------------------------------------------------------------------
// A3: Wireless Mic & DCA Scene Plotter
// ---------------------------------------------------------------------------

export async function saveActorMicNumberPg(
  tenantSlug: string,
  productionId: number,
  personId: number,
  micNumber: string | null | undefined
): Promise<StudentShowPlotDto> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const [prod, person] = await Promise.all([
    resolveProductionRow(org.id, productionId),
    resolvePersonRow(org.id, personId),
  ]);
  if (!prod) throw new Error("Production not found");
  if (!person) throw new Error("Student/person not found");

  const normalizedMic = normalizeMicChannel(micNumber) || null;
  const now = new Date();
  const db = getDb();

  const [saved] = await db
    .insert(schema.studentShowPlots)
    .values({
      organizationId: org.id,
      productionId: prod.id,
      personId: person.id,
      micNumber: normalizedMic,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        schema.studentShowPlots.organizationId,
        schema.studentShowPlots.productionId,
        schema.studentShowPlots.personId,
      ],
      set: {
        micNumber: normalizedMic,
        updatedAt: now,
      },
    })
    .returning();

  return {
    personId: person.id,
    externalPersonId: extId(person),
    productionId,
    micNumber: saved.micNumber ?? null,
    personalProps: saved.personalProps ?? null,
    quickChanges: saved.quickChanges ?? null,
    updatedAt: saved.updatedAt ? saved.updatedAt.toISOString() : null,
  };
}

export async function saveMicPlotDcaConfigPg(
  tenantSlug: string,
  productionId: number,
  config: ProductionMicPlotDcaConfig
): Promise<ProductionMicPlotDcaConfig> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const cleanConfig = normalizeMicPlotDcaConfig(config);
  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const existingByShow = (currentSettings.micPlotDcaByShow || {}) as Record<
    string,
    ProductionMicPlotDcaConfig
  >;

  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        micPlotDcaByShow: {
          ...existingByShow,
          [String(productionId)]: cleanConfig,
        },
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return cleanConfig;
}

// ---------------------------------------------------------------------------
// A4: Inline Script Cue Margin Flags (LX, SQ, FLY, SPOT, DECK, PROJECTION)
// ---------------------------------------------------------------------------

export async function getScriptCueFlagsPg(
  tenantSlug: string,
  productionId: number
): Promise<ScriptCueFlag[]> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return [];
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const settings = (org.settings || {}) as Record<string, unknown>;
  const byShow = (settings.scriptCuesByShow || {}) as Record<string, unknown>;
  return normalizeScriptCueFlags(byShow[String(productionId)]);
}

export async function upsertScriptCueFlagPg(
  tenantSlug: string,
  productionId: number,
  input: Omit<ScriptCueFlag, "id"> & { id?: string }
): Promise<{ cue: ScriptCueFlag; cues: ScriptCueFlag[] }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const resolvedId = input.id?.trim() || `cue_${randomUUID().slice(0, 12)}`;
  const normalized = normalizeScriptCueFlag({ ...input, id: resolvedId });
  if (!normalized) {
    throw new Error("Invalid script cue payload");
  }

  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const existingByShow = (currentSettings.scriptCuesByShow || {}) as Record<
    string,
    ScriptCueFlag[]
  >;
  const currentList = normalizeScriptCueFlags(existingByShow[String(productionId)]);
  const idx = currentList.findIndex((c) => c.id === normalized.id);
  const nextList =
    idx >= 0
      ? currentList.map((c, i) => (i === idx ? normalized : c))
      : [...currentList, normalized];

  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        scriptCuesByShow: {
          ...existingByShow,
          [String(productionId)]: nextList,
        },
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return { cue: normalized, cues: nextList };
}

export async function deleteScriptCueFlagPg(
  tenantSlug: string,
  productionId: number,
  cueId: string
): Promise<{ deleted: boolean; cues: ScriptCueFlag[] }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const existingByShow = (currentSettings.scriptCuesByShow || {}) as Record<
    string,
    ScriptCueFlag[]
  >;
  const currentList = normalizeScriptCueFlags(existingByShow[String(productionId)]);
  const nextList = currentList.filter((c) => c.id !== cueId);
  const deleted = nextList.length !== currentList.length;

  if (deleted) {
    const db = getDb();
    await db
      .update(schema.organizations)
      .set({
        settings: {
          ...currentSettings,
          scriptCuesByShow: {
            ...existingByShow,
            [String(productionId)]: nextList,
          },
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.organizations.id, org.id));

    await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  }

  return { deleted, cues: nextList };
}

// ---------------------------------------------------------------------------
// B2: Scene-by-Scene Prop & Furniture Preset Deck Sheets
// ---------------------------------------------------------------------------

export async function getPresetDeckStatePg(
  tenantSlug: string,
  productionId: number
): Promise<ProductionPresetDeckState> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return { ...EMPTY_PRESET_DECK_STATE };
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ...EMPTY_PRESET_DECK_STATE };

  const settings = (org.settings || {}) as Record<string, unknown>;
  const byShow = (settings.presetDeckByShow || {}) as Record<string, unknown>;
  return normalizePresetDeckState(byShow[String(productionId)]);
}

export async function savePresetDeckStatePg(
  tenantSlug: string,
  productionId: number,
  state: ProductionPresetDeckState
): Promise<ProductionPresetDeckState> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const clean = normalizePresetDeckState(state);
  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const existingByShow = (currentSettings.presetDeckByShow || {}) as Record<
    string,
    ProductionPresetDeckState
  >;

  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        presetDeckByShow: {
          ...existingByShow,
          [String(productionId)]: clean,
        },
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return clean;
}

export async function getPresetDeckBundlePg(
  tenantSlug: string,
  productionId: number
): Promise<{
  productionId: number;
  productionTitle: string;
  scenes: PresetDeckSceneInput[];
  studentPlots: PresetDeckStudentPlotInput[];
  deckState: ProductionPresetDeckState;
} | null> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return null;
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) return null;

  const db = getDb();
  const [sceneRows, sceneAssignRows, plotRows] = await Promise.all([
    db
      .select()
      .from(schema.scenes)
      .where(
        and(
          eq(schema.scenes.organizationId, org.id),
          eq(schema.scenes.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.scenes.sortOrder), asc(schema.scenes.id)),
    db
      .select({
        sceneId: schema.sceneAssignments.sceneId,
        personId: schema.sceneAssignments.personId,
      })
      .from(schema.sceneAssignments)
      .where(
        and(
          eq(schema.sceneAssignments.organizationId, org.id),
          eq(schema.sceneAssignments.productionId, prod.id)
        )
      ),
    db
      .select({
        personId: schema.studentShowPlots.personId,
        personalProps: schema.studentShowPlots.personalProps,
        fullName: schema.people.fullName,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
      })
      .from(schema.studentShowPlots)
      .leftJoin(schema.people, eq(schema.studentShowPlots.personId, schema.people.id))
      .where(
        and(
          eq(schema.studentShowPlots.organizationId, org.id),
          eq(schema.studentShowPlots.productionId, prod.id)
        )
      ),
  ]);

  const castByScene = new Map<number, Set<number>>();
  for (const row of sceneAssignRows) {
    if (!row.sceneId || !row.personId) continue;
    let set = castByScene.get(row.sceneId);
    if (!set) {
      set = new Set<number>();
      castByScene.set(row.sceneId, set);
    }
    set.add(row.personId);
  }

  const scenes: PresetDeckSceneInput[] = sceneRows.map((s) => {
    const blocking = s.blockingData as { setPieces?: unknown } | null;
    const setPieces = Array.isArray(blocking?.setPieces) ? blocking.setPieces : [];
    return {
      id: s.id,
      sceneName: s.sceneName,
      act: (s.act || "").trim(),
      sortOrder: s.sortOrder ?? 0,
      setPieces,
      castPersonIds: Array.from(castByScene.get(s.id) ?? []),
    };
  });

  const studentPlots: PresetDeckStudentPlotInput[] = plotRows.map((r) => ({
    personId: r.personId,
    actorName:
      r.fullName?.trim() ||
      `${r.firstName || ""} ${r.lastName || ""}`.trim() ||
      `Actor #${r.personId}`,
    personalProps: r.personalProps ?? null,
  }));

  const settings = (org.settings || {}) as Record<string, unknown>;
  const byShow = (settings.presetDeckByShow || {}) as Record<string, unknown>;
  const deckState = normalizePresetDeckState(byShow[String(productionId)]);

  return {
    productionId,
    productionTitle: prod.title || `Production #${productionId}`,
    scenes,
    studentPlots,
    deckState,
  };
}

// ---------------------------------------------------------------------------
// B3: Timed Quick-Change & Dresser Track Calculator
// ---------------------------------------------------------------------------

export async function getQuickChangeConfigPg(
  tenantSlug: string,
  productionId: number
): Promise<ProductionQuickChangeConfig> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return { ...EMPTY_QUICK_CHANGE_CONFIG };
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ...EMPTY_QUICK_CHANGE_CONFIG };

  const settings = (org.settings || {}) as Record<string, unknown>;
  const byShow = (settings.quickChangeByShow || {}) as Record<string, unknown>;
  return normalizeQuickChangeConfig(byShow[String(productionId)]);
}

export async function saveQuickChangeConfigPg(
  tenantSlug: string,
  productionId: number,
  config: ProductionQuickChangeConfig
): Promise<ProductionQuickChangeConfig> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const clean = normalizeQuickChangeConfig(config);
  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const existingByShow = (currentSettings.quickChangeByShow || {}) as Record<
    string,
    ProductionQuickChangeConfig
  >;

  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        quickChangeByShow: {
          ...existingByShow,
          [String(productionId)]: clean,
        },
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return clean;
}

export async function getQuickChangeBundlePg(
  tenantSlug: string,
  productionId: number
): Promise<{
  productionId: number;
  productionTitle: string;
  scenes: QuickChangeSceneInput[];
  cast: QuickChangeCastInput[];
  avgDurationBySceneId: Record<number, number>;
  config: ProductionQuickChangeConfig;
} | null> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return null;
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) return null;

  const db = getDb();
  const [sceneRows, sceneAssignRows, assignmentRows, plotRows, garmentRows, timingRows] =
    await Promise.all([
      db
        .select()
        .from(schema.scenes)
        .where(
          and(
            eq(schema.scenes.organizationId, org.id),
            eq(schema.scenes.productionId, prod.id)
          )
        )
        .orderBy(asc(schema.scenes.sortOrder), asc(schema.scenes.id)),
      db
        .select({
          sceneId: schema.sceneAssignments.sceneId,
          personId: schema.sceneAssignments.personId,
          roleName: schema.blueprintRoles.roleName,
        })
        .from(schema.sceneAssignments)
        .leftJoin(
          schema.assignments,
          eq(schema.sceneAssignments.assignmentId, schema.assignments.id)
        )
        .leftJoin(
          schema.blueprintRoles,
          eq(schema.assignments.roleId, schema.blueprintRoles.id)
        )
        .where(
          and(
            eq(schema.sceneAssignments.organizationId, org.id),
            eq(schema.sceneAssignments.productionId, prod.id)
          )
        ),
      db
        .select({
          personId: schema.assignments.personId,
          roleName: schema.blueprintRoles.roleName,
          fullName: schema.people.fullName,
          firstName: schema.people.firstName,
          lastName: schema.people.lastName,
        })
        .from(schema.assignments)
        .leftJoin(
          schema.blueprintRoles,
          eq(schema.assignments.roleId, schema.blueprintRoles.id)
        )
        .leftJoin(schema.people, eq(schema.assignments.personId, schema.people.id))
        .where(
          and(
            eq(schema.assignments.organizationId, org.id),
            eq(schema.assignments.productionId, prod.id)
          )
        ),
      db
        .select({
          personId: schema.studentShowPlots.personId,
          quickChanges: schema.studentShowPlots.quickChanges,
        })
        .from(schema.studentShowPlots)
        .where(
          and(
            eq(schema.studentShowPlots.organizationId, org.id),
            eq(schema.studentShowPlots.productionId, prod.id)
          )
        ),
      db
        .select({
          assignedPersonId: schema.garmentInventory.assignedPersonId,
          category: schema.garmentInventory.category,
          sku: schema.garmentInventory.sku,
          notes: schema.garmentInventory.notes,
        })
        .from(schema.garmentInventory)
        .where(
          and(
            eq(schema.garmentInventory.organizationId, org.id),
            eq(schema.garmentInventory.assignedProductionId, prod.id)
          )
        ),
      db
        .select({ entries: schema.productionRunTimings.entries })
        .from(schema.productionRunTimings)
        .where(
          and(
            eq(schema.productionRunTimings.organizationId, org.id),
            eq(schema.productionRunTimings.productionId, prod.id)
          )
        )
        .limit(30),
    ]);

  // Compute historical average duration per sceneId from production_run_timings
  const durTotals = new Map<number, { sum: number; count: number }>();
  for (const run of timingRows) {
    if (!Array.isArray(run.entries)) continue;
    for (const entry of run.entries) {
      if (
        entry &&
        typeof entry.sceneId === "number" &&
        typeof entry.durationSec === "number" &&
        entry.durationSec > 0
      ) {
        const cur = durTotals.get(entry.sceneId) ?? { sum: 0, count: 0 };
        cur.sum += entry.durationSec;
        cur.count += 1;
        durTotals.set(entry.sceneId, cur);
      }
    }
  }
  const avgDurationBySceneId: Record<number, number> = {};
  for (const [sid, agg] of durTotals.entries()) {
    avgDurationBySceneId[sid] = Math.round(agg.sum / agg.count);
  }

  // Group scene appearances
  const appearancesByScene = new Map<
    number,
    Array<{ personId: number; roleName?: string | null }>
  >();
  for (const sa of sceneAssignRows) {
    if (!sa.sceneId || !sa.personId) continue;
    const arr = appearancesByScene.get(sa.sceneId) ?? [];
    arr.push({ personId: sa.personId, roleName: sa.roleName ?? null });
    appearancesByScene.set(sa.sceneId, arr);
  }

  const scenes: QuickChangeSceneInput[] = sceneRows.map((s) => ({
    id: s.id,
    sceneName: s.sceneName,
    act: (s.act || "").trim(),
    sortOrder: s.sortOrder ?? 0,
    appearances: appearancesByScene.get(s.id) ?? [],
  }));

  // Group quick-change notes & garments by personId
  const notesByPerson = new Map<number, string>();
  for (const p of plotRows) {
    if (p.quickChanges?.trim()) notesByPerson.set(p.personId, p.quickChanges.trim());
  }

  const garmentsByPerson = new Map<number, string[]>();
  for (const g of garmentRows) {
    if (!g.assignedPersonId) continue;
    const label = [g.category, g.notes || g.sku].filter(Boolean).join(" — ").trim();
    if (!label) continue;
    const arr = garmentsByPerson.get(g.assignedPersonId) ?? [];
    arr.push(label);
    garmentsByPerson.set(g.assignedPersonId, arr);
  }

  const castMap = new Map<number, { name: string; roles: Set<string> }>();
  for (const row of assignmentRows) {
    if (!row.personId) continue;
    const name =
      row.fullName?.trim() ||
      `${row.firstName || ""} ${row.lastName || ""}`.trim() ||
      `Cast #${row.personId}`;
    const existing = castMap.get(row.personId) ?? { name, roles: new Set<string>() };
    if (row.roleName?.trim()) existing.roles.add(row.roleName.trim());
    castMap.set(row.personId, existing);
  }

  const cast: QuickChangeCastInput[] = Array.from(castMap.entries())
    .map(([personId, info]) => ({
      personId,
      name: info.name,
      roles: Array.from(info.roles),
      garments: garmentsByPerson.get(personId) ?? [],
      quickChangeNotes: notesByPerson.get(personId) ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const settings = (org.settings || {}) as Record<string, unknown>;
  const byShow = (settings.quickChangeByShow || {}) as Record<string, unknown>;
  const config = normalizeQuickChangeConfig(byShow[String(productionId)]);

  return {
    productionId,
    productionTitle: prod.title || `Production #${productionId}`,
    scenes,
    cast,
    avgDurationBySceneId,
    config,
  };
}

// ---------------------------------------------------------------------------
// B5: Tech Week Shift & Booth Duty Roster
// ---------------------------------------------------------------------------

export async function getTechRosterConfigPg(
  tenantSlug: string,
  productionId: number
): Promise<ProductionTechRosterConfig> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return { ...EMPTY_TECH_ROSTER_CONFIG };
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ...EMPTY_TECH_ROSTER_CONFIG };

  const settings = (org.settings || {}) as Record<string, unknown>;
  const byShow = (settings.techRosterByShow || {}) as Record<string, unknown>;
  return normalizeTechRosterConfig(byShow[String(productionId)]);
}

export async function saveTechRosterConfigPg(
  tenantSlug: string,
  productionId: number,
  config: ProductionTechRosterConfig
): Promise<ProductionTechRosterConfig> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const clean = normalizeTechRosterConfig(config);
  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const existingByShow = (currentSettings.techRosterByShow || {}) as Record<
    string,
    ProductionTechRosterConfig
  >;

  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        techRosterByShow: {
          ...existingByShow,
          [String(productionId)]: clean,
        },
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return clean;
}

export async function getTechRosterBundlePg(
  tenantSlug: string,
  productionId: number
): Promise<{
  productionId: number;
  productionTitle: string;
  events: TechRosterEventInput[];
  crewOptions: TechRosterCrewOption[];
  config: ProductionTechRosterConfig;
} | null> {
  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return null;
  }
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const prod = await resolveProductionRow(org.id, productionId);
  if (!prod) return null;

  const db = getDb();
  const [eventRows, peopleRows] = await Promise.all([
    db
      .select()
      .from(schema.events)
      .where(
        and(
          eq(schema.events.organizationId, org.id),
          eq(schema.events.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.events.eventDate), asc(schema.events.startTime)),
    db
      .select({
        id: schema.people.id,
        fullName: schema.people.fullName,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        roles: schema.people.roles,
      })
      .from(schema.people)
      .where(eq(schema.people.organizationId, org.id))
      .orderBy(asc(schema.people.fullName))
      .limit(500),
  ]);

  const events: TechRosterEventInput[] = eventRows.map((e) => ({
    id: e.id,
    eventDate: (e.eventDate || "").trim(),
    startTime: (e.startTime || "").trim(),
    endTime: (e.endTime || "").trim(),
    eventType: (e.eventType || "Tech / Performance").trim(),
    notes: (e.notes || "").trim(),
  }));

  const crewOptions: TechRosterCrewOption[] = peopleRows
    .map((p) => ({
      personId: p.id,
      name:
        p.fullName?.trim() ||
        `${p.firstName || ""} ${p.lastName || ""}`.trim() ||
        `Person #${p.id}`,
      roles: Array.isArray(p.roles) ? p.roles : [],
    }))
    .filter((p) => Boolean(p.name));

  const settings = (org.settings || {}) as Record<string, unknown>;
  const byShow = (settings.techRosterByShow || {}) as Record<string, unknown>;
  const config = normalizeTechRosterConfig(byShow[String(productionId)]);

  return {
    productionId,
    productionTitle: prod.title || `Production #${productionId}`,
    events,
    crewOptions,
    config,
  };
}






