// app/lib/db/show-archive-vault-repo.ts
// Protected Drizzle repository for Milestone G3: Show Archive & Revival Vault.
// Uses strict Drizzle column projections on every table and NEVER queries
// student or family PII columns (no people emails, phones, addresses, DOBs,
// medical notes, or guardian contacts).

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { revalidateCacheTag, tenantConfigCacheTag } from "@/app/lib/cache-tags";
import { resolveProductionCastSize } from "@/app/lib/cast-size";
import { getDistinctCastCountsByProductionPg } from "./cast-size-repo";
import {
  addSnapshotToVault,
  assembleShowArchiveSnapshot,
  cloneRevivalBlueprint,
  DEFAULT_SHOW_ARCHIVE_VAULT_STATE,
  normalizeShowArchiveVaultState,
  updateSnapshotRevivalMetadata,
  type ArchiveRevivalNotes,
  type OrganizationShowArchiveVaultState,
  type RawArchiveCreativeTeamInput,
  type RawArchiveRoleInput,
  type RawArchiveSceneInput,
  type RevivalBlueprintClone,
  type RevivalCloneRecord,
  type ShowArchiveSnapshot,
} from "@/app/lib/show-archive-helpers";

export interface ArchivableProductionOption {
  id: number;
  title: string;
  seasonName: string;
  sessionLabel: string;
  status: string;
  productionType: string;
  venueName: string;
  openingNight: string | null;
  closingNight: string | null;
  castCount: number;
  sceneCount: number;
  alreadyArchived: boolean;
}

export interface VaultSeasonOption {
  id: number;
  name: string;
  status: string | null;
}

export interface VaultVenueOption {
  id: number;
  name: string;
}

export interface ShowArchiveVaultDashboardBundle {
  tenantSlug: string;
  organizationName: string;
  vault: OrganizationShowArchiveVaultState;
  productions: ArchivableProductionOption[];
  seasons: VaultSeasonOption[];
  venues: VaultVenueOption[];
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

function readVaultState(
  settings: Record<string, unknown> | null
): OrganizationShowArchiveVaultState {
  if (!settings || settings.showArchiveVault === undefined) {
    return normalizeShowArchiveVaultState(DEFAULT_SHOW_ARCHIVE_VAULT_STATE);
  }
  return normalizeShowArchiveVaultState(settings.showArchiveVault);
}

async function persistVaultState(
  org: { id: number; slug: string; settings: Record<string, unknown> | null },
  nextState: OrganizationShowArchiveVaultState
): Promise<OrganizationShowArchiveVaultState> {
  const clean = normalizeShowArchiveVaultState({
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
        showArchiveVault: clean,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return clean;
}

export async function getShowArchiveVaultDashboardPg(
  tenantSlug: string
): Promise<ShowArchiveVaultDashboardBundle | null> {
  if (!isPostgresEnabled()) return null;

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const vault = readVaultState((org.settings as Record<string, unknown> | null) ?? null);
  const archivedProductionIds = new Set<number>(
    vault.snapshots
      .map((s) => s.sourceProductionId)
      .filter((id): id is number => typeof id === "number" && id > 0)
  );

  const [prodRows, castCounts, sceneCounts, seasonRows, venueRows] = await Promise.all([
    db
      .select({
        id: schema.productions.id,
        title: schema.productions.title,
        sessionLabel: schema.productions.sessionLabel,
        status: schema.productions.status,
        type: schema.productions.type,
        location: schema.productions.location,
        openingNight: schema.productions.openingNight,
        closingNight: schema.productions.closingNight,
        historicalCastSize: schema.productions.historicalCastSize,
        seasonName: schema.seasons.name,
        venueName: schema.venues.name,
      })
      .from(schema.productions)
      .leftJoin(schema.seasons, eq(schema.productions.seasonId, schema.seasons.id))
      .leftJoin(schema.venues, eq(schema.productions.venueId, schema.venues.id))
      .where(eq(schema.productions.organizationId, org.id))
      .orderBy(desc(schema.productions.id)),

    getDistinctCastCountsByProductionPg(org.id),

    db
      .select({
        productionId: schema.scenes.productionId,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.scenes)
      .where(eq(schema.scenes.organizationId, org.id))
      .groupBy(schema.scenes.productionId),

    db
      .select({
        id: schema.seasons.id,
        name: schema.seasons.name,
        status: schema.seasons.status,
      })
      .from(schema.seasons)
      .where(eq(schema.seasons.organizationId, org.id))
      .orderBy(desc(schema.seasons.id)),

    db
      .select({
        id: schema.venues.id,
        name: schema.venues.name,
      })
      .from(schema.venues)
      .where(eq(schema.venues.organizationId, org.id))
      .orderBy(asc(schema.venues.name)),
  ]);

  const sceneCountMap = new Map<number, number>();
  for (const row of sceneCounts) {
    if (row.productionId != null) {
      sceneCountMap.set(row.productionId, row.count);
    }
  }

  const productions: ArchivableProductionOption[] = prodRows.map((p) => ({
    id: p.id,
    title: p.title,
    seasonName: p.seasonName || "",
    sessionLabel: p.sessionLabel || "",
    status: p.status || "Planning",
    productionType: p.type || "Main Stage",
    venueName: p.venueName || p.location || "",
    openingNight: p.openingNight ?? null,
    closingNight: p.closingNight ?? null,
    castCount:
      resolveProductionCastSize(castCounts.get(p.id) ?? 0, p.historicalCastSize) ?? 0,
    sceneCount: sceneCountMap.get(p.id) ?? 0,
    alreadyArchived: archivedProductionIds.has(p.id),
  }));

  return {
    tenantSlug: org.slug,
    organizationName: org.name,
    vault,
    productions,
    seasons: seasonRows.map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status ?? null,
    })),
    venues: venueRows.map((v) => ({
      id: v.id,
      name: v.name,
    })),
  };
}

export async function archiveProductionToVaultPg(
  tenantSlug: string,
  input: {
    productionId: number;
    revivalNotes?: Partial<ArchiveRevivalNotes>;
    revivalTags?: string[];
    archivedByRole?: string;
    allowDuplicate?: boolean;
  }
): Promise<
  | { success: true; snapshot: ShowArchiveSnapshot; vault: OrganizationShowArchiveVaultState }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Show Archive Vault requires PostgreSQL." };
  }

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) {
    return { success: false, error: "Organization not found." };
  }

  const db = getDb();
  const [prod] = await db
    .select({
      id: schema.productions.id,
      title: schema.productions.title,
      masterShowId: schema.productions.masterShowId,
      sessionLabel: schema.productions.sessionLabel,
      type: schema.productions.type,
      location: schema.productions.location,
      historicalCastSize: schema.productions.historicalCastSize,
      firstRehearsalDate: schema.productions.firstRehearsalDate,
      techWeekStart: schema.productions.techWeekStart,
      openingNight: schema.productions.openingNight,
      closingNight: schema.productions.closingNight,
      seasonName: schema.seasons.name,
      venueName: schema.venues.name,
      licensor: schema.masterShows.licensor,
    })
    .from(schema.productions)
    .leftJoin(schema.seasons, eq(schema.productions.seasonId, schema.seasons.id))
    .leftJoin(schema.venues, eq(schema.productions.venueId, schema.venues.id))
    .leftJoin(
      schema.masterShows,
      eq(schema.productions.masterShowId, schema.masterShows.id)
    )
    .where(
      and(
        eq(schema.productions.organizationId, org.id),
        eq(schema.productions.id, input.productionId)
      )
    )
    .limit(1);

  if (!prod) {
    return { success: false, error: "Production not found." };
  }

  // Strictly projected queries: never query `people` PII columns.
  const [assignmentRows, masterRoleRows, sceneRows, teamRows] = await Promise.all([
    db
      .select({
        roleId: schema.assignments.roleId,
        personId: schema.assignments.personId,
        roleName: schema.blueprintRoles.roleName,
        roleType: schema.blueprintRoles.roleType,
        castingConstraints: schema.blueprintRoles.castingConstraints,
        vocalRange: schema.blueprintRoles.vocalRange,
      })
      .from(schema.assignments)
      .leftJoin(
        schema.blueprintRoles,
        eq(schema.assignments.roleId, schema.blueprintRoles.id)
      )
      .where(
        and(
          eq(schema.assignments.organizationId, org.id),
          eq(schema.assignments.productionId, prod.id)
        )
      ),

    prod.masterShowId
      ? db
          .select({
            id: schema.blueprintRoles.id,
            roleName: schema.blueprintRoles.roleName,
            roleType: schema.blueprintRoles.roleType,
            castingConstraints: schema.blueprintRoles.castingConstraints,
            vocalRange: schema.blueprintRoles.vocalRange,
          })
          .from(schema.blueprintRoles)
          .where(
            and(
              eq(schema.blueprintRoles.organizationId, org.id),
              eq(schema.blueprintRoles.masterShowId, prod.masterShowId)
            )
          )
          .orderBy(asc(schema.blueprintRoles.roleName))
      : Promise.resolve([]),

    db
      .select({
        id: schema.scenes.id,
        sceneName: schema.scenes.sceneName,
        act: schema.scenes.act,
        sceneType: schema.scenes.sceneType,
        sceneSize: schema.scenes.sceneSize,
        location: schema.scenes.location,
        pages: schema.scenes.pages,
        minimumPerformers: schema.scenes.minimumPerformers,
        sortOrder: schema.scenes.sortOrder,
        blueprintRoleIds: schema.scenes.blueprintRoleIds,
        blockingData: schema.scenes.blockingData,
      })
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
        roleName: schema.staffPositions.roleName,
        department: schema.staffPositions.department,
      })
      .from(schema.showTeam)
      .leftJoin(
        schema.staffPositions,
        eq(schema.showTeam.positionId, schema.staffPositions.id)
      )
      .where(
        and(
          eq(schema.showTeam.organizationId, org.id),
          eq(schema.showTeam.productionId, prod.id)
        )
      ),
  ]);

  // Build role breakdown combining masterShow blueprintRoles + production assignments
  const roleById = new Map<number, RawArchiveRoleInput>();
  const roleByName = new Map<string, RawArchiveRoleInput>();

  for (const br of masterRoleRows) {
    const entry: RawArchiveRoleInput = {
      roleName: br.roleName,
      roleType: br.roleType ?? "Other",
      castingConstraints: br.castingConstraints ?? "",
      vocalRange: br.vocalRange ?? "",
      assignedCount: 0,
    };
    roleById.set(br.id, entry);
    roleByName.set(br.roleName.trim().toLowerCase(), entry);
  }

  const distinctCastPersonIds = new Set<number>();
  for (const a of assignmentRows) {
    if (typeof a.personId === "number" && a.personId > 0) {
      distinctCastPersonIds.add(a.personId);
    }
    if (a.roleId && roleById.has(a.roleId)) {
      const target = roleById.get(a.roleId)!;
      target.assignedCount = (target.assignedCount ?? 0) + 1;
    } else if (a.roleName) {
      const key = a.roleName.trim().toLowerCase();
      const existing = roleByName.get(key);
      if (existing) {
        existing.assignedCount = (existing.assignedCount ?? 0) + 1;
      } else {
        const created: RawArchiveRoleInput = {
          roleName: a.roleName,
          roleType: a.roleType ?? "Other",
          castingConstraints: a.castingConstraints ?? "",
          vocalRange: a.vocalRange ?? "",
          assignedCount: 1,
        };
        roleByName.set(key, created);
      }
    }
  }

  const rawRoles = Array.from(roleByName.values());
  const totalCastCount =
    resolveProductionCastSize(distinctCastPersonIds.size, prod.historicalCastSize) ?? 0;

  // Map role IDs -> role names for scenes
  const roleNameById = new Map<number, string>();
  for (const br of masterRoleRows) {
    roleNameById.set(br.id, br.roleName);
  }

  const rawScenes: RawArchiveSceneInput[] = sceneRows.map((s) => {
    const blocking = s.blockingData;
    const beats = Array.isArray(blocking?.beats)
      ? blocking.beats.map((b) => ({
          lightingCue: b.lightingCue ?? null,
          soundCueNumber: b.soundCueNumber ?? null,
          soundCueTitle: b.soundCueTitle ?? null,
        }))
      : [];
    const setPieceCount = Array.isArray(blocking?.setPieces)
      ? blocking.setPieces.length
      : 0;
    const roleNames = Array.isArray(s.blueprintRoleIds)
      ? s.blueprintRoleIds
          .map((rid) => roleNameById.get(rid))
          .filter((name): name is string => Boolean(name))
      : [];

    return {
      sceneName: s.sceneName,
      act: s.act ?? "Act 1",
      sceneType: s.sceneType ?? "Scene",
      sceneSize: s.sceneSize ?? "",
      location: s.location ?? "",
      pages: s.pages ?? "",
      minimumPerformers: s.minimumPerformers ?? null,
      sortOrder: s.sortOrder ?? 0,
      roleNames,
      beats,
      setPieceCount,
    };
  });

  // Read script cue count from org settings if present
  const orgSettings = (org.settings as Record<string, unknown> | null) ?? null;
  const scriptCuesByShow = orgSettings?.scriptCuesByShow as
    | Record<string, unknown[]>
    | undefined;
  const showCues = scriptCuesByShow?.[String(prod.id)];
  const scriptCueCount = Array.isArray(showCues) ? showCues.length : 0;

  // Creative team roles (aggregated by role + department, no person names)
  const creativeTeamRoles: RawArchiveCreativeTeamInput[] = teamRows
    .filter((t) => Boolean(t.roleName))
    .map((t) => ({
      roleName: t.roleName!,
      department: t.department ?? "Production",
      headcount: 1,
    }));

  const snapshot = assembleShowArchiveSnapshot({
    sourceProductionId: prod.id,
    sourceMasterShowId: prod.masterShowId ?? null,
    archivedByRole: input.archivedByRole || "Director",
    title: prod.title,
    season: prod.seasonName ?? "",
    sessionLabel: prod.sessionLabel ?? "",
    productionType: prod.type ?? "Main Stage",
    venue: prod.venueName || prod.location || "",
    licensor: prod.licensor ?? "",
    firstRehearsalDate: prod.firstRehearsalDate ?? null,
    techWeekStart: prod.techWeekStart ?? null,
    openingNight: prod.openingNight ?? null,
    closingNight: prod.closingNight ?? null,
    totalCastCount,
    roles: rawRoles,
    scenes: rawScenes,
    scriptCueCount,
    creativeTeamRoles,
    revivalNotes: input.revivalNotes,
    revivalTags: input.revivalTags,
  });

  const currentVault = readVaultState(orgSettings);
  const added = addSnapshotToVault(currentVault, snapshot, {
    allowDuplicate: input.allowDuplicate,
  });
  if (!added.ok) {
    return { success: false, error: added.error };
  }

  const savedVault = await persistVaultState(
    { id: org.id, slug: org.slug, settings: orgSettings },
    added.state
  );

  return { success: true, snapshot, vault: savedVault };
}

export async function updateArchiveRevivalNotesPg(
  tenantSlug: string,
  input: {
    snapshotId: string;
    revivalNotes?: Partial<ArchiveRevivalNotes>;
    revivalTags?: string[];
  }
): Promise<
  | { success: true; snapshot: ShowArchiveSnapshot; vault: OrganizationShowArchiveVaultState }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Show Archive Vault requires PostgreSQL." };
  }

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) {
    return { success: false, error: "Organization not found." };
  }

  const orgSettings = (org.settings as Record<string, unknown> | null) ?? null;
  const currentVault = readVaultState(orgSettings);
  const idx = currentVault.snapshots.findIndex((s) => s.snapshotId === input.snapshotId);
  if (idx < 0) {
    return { success: false, error: "Archived snapshot not found." };
  }

  const updatedSnapshot = updateSnapshotRevivalMetadata(currentVault.snapshots[idx], {
    revivalNotes: input.revivalNotes,
    revivalTags: input.revivalTags,
  });

  const nextSnapshots = [...currentVault.snapshots];
  nextSnapshots[idx] = updatedSnapshot;

  const savedVault = await persistVaultState(
    { id: org.id, slug: org.slug, settings: orgSettings },
    { ...currentVault, snapshots: nextSnapshots }
  );

  return { success: true, snapshot: updatedSnapshot, vault: savedVault };
}

export async function deleteArchiveSnapshotPg(
  tenantSlug: string,
  snapshotId: string
): Promise<
  | { success: true; vault: OrganizationShowArchiveVaultState }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Show Archive Vault requires PostgreSQL." };
  }

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) {
    return { success: false, error: "Organization not found." };
  }

  const orgSettings = (org.settings as Record<string, unknown> | null) ?? null;
  const currentVault = readVaultState(orgSettings);
  const nextSnapshots = currentVault.snapshots.filter((s) => s.snapshotId !== snapshotId);
  if (nextSnapshots.length === currentVault.snapshots.length) {
    return { success: false, error: "Archived snapshot not found." };
  }

  const savedVault = await persistVaultState(
    { id: org.id, slug: org.slug, settings: orgSettings },
    { ...currentVault, snapshots: nextSnapshots }
  );

  return { success: true, vault: savedVault };
}

export async function cloneRevivalBlueprintToProductionPg(
  tenantSlug: string,
  input: {
    snapshotId: string;
    newTitle?: string;
    seasonId?: number | null;
    sessionLabel?: string;
    venueId?: number | null;
    productionType?: string;
    clonedByRole?: string;
  }
): Promise<
  | {
      success: true;
      productionId: number;
      blueprint: RevivalBlueprintClone;
      cloneRecord: RevivalCloneRecord;
      vault: OrganizationShowArchiveVaultState;
    }
  | { success: false; error: string }
> {
  if (!isPostgresEnabled()) {
    return { success: false, error: "Show Archive Vault requires PostgreSQL." };
  }

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) {
    return { success: false, error: "Organization not found." };
  }

  const orgSettings = (org.settings as Record<string, unknown> | null) ?? null;
  const currentVault = readVaultState(orgSettings);
  const snapshot = currentVault.snapshots.find((s) => s.snapshotId === input.snapshotId);
  if (!snapshot) {
    return { success: false, error: "Archived snapshot not found." };
  }

  const db = getDb();

  // Resolve optional target season and venue using strict projections
  let targetSeasonId: number | null = null;
  let targetSeasonLabel = "";
  if (input.seasonId) {
    const [season] = await db
      .select({ id: schema.seasons.id, name: schema.seasons.name })
      .from(schema.seasons)
      .where(
        and(
          eq(schema.seasons.organizationId, org.id),
          eq(schema.seasons.id, input.seasonId)
        )
      )
      .limit(1);
    if (season) {
      targetSeasonId = season.id;
      targetSeasonLabel = season.name;
    }
  }

  let targetVenueId: number | null = null;
  let targetVenueName = "";
  if (input.venueId) {
    const [venue] = await db
      .select({ id: schema.venues.id, name: schema.venues.name })
      .from(schema.venues)
      .where(
        and(
          eq(schema.venues.organizationId, org.id),
          eq(schema.venues.id, input.venueId)
        )
      )
      .limit(1);
    if (venue) {
      targetVenueId = venue.id;
      targetVenueName = venue.name;
    }
  }

  const blueprint = cloneRevivalBlueprint(snapshot, {
    newTitle: input.newTitle,
    targetSeasonLabel,
    targetSessionLabel: input.sessionLabel,
    targetVenue: targetVenueName,
    targetProductionType: input.productionType,
  });

  // Resolve or create masterShow so blueprint roles can be seeded cleanly
  let masterShowId: number | null = null;
  if (snapshot.sourceMasterShowId) {
    const [existingMaster] = await db
      .select({ id: schema.masterShows.id })
      .from(schema.masterShows)
      .where(
        and(
          eq(schema.masterShows.organizationId, org.id),
          eq(schema.masterShows.id, snapshot.sourceMasterShowId)
        )
      )
      .limit(1);
    if (existingMaster) {
      masterShowId = existingMaster.id;
    }
  }

  if (!masterShowId) {
    const [createdMaster] = await db
      .insert(schema.masterShows)
      .values({
        organizationId: org.id,
        title: snapshot.metadata.title,
        licensor: snapshot.metadata.licensor || null,
        contentTags: [...blueprint.revivalTags],
      })
      .returning({ id: schema.masterShows.id });
    masterShowId = createdMaster.id;
  }

  // Seed missing blueprintRoles for masterShowId
  const existingRoles = await db
    .select({
      id: schema.blueprintRoles.id,
      roleName: schema.blueprintRoles.roleName,
    })
    .from(schema.blueprintRoles)
    .where(
      and(
        eq(schema.blueprintRoles.organizationId, org.id),
        eq(schema.blueprintRoles.masterShowId, masterShowId)
      )
    );

  const roleIdByLowerName = new Map<string, number>();
  for (const r of existingRoles) {
    roleIdByLowerName.set(r.roleName.trim().toLowerCase(), r.id);
  }

  let seededRoleCount = 0;
  for (const roleBp of blueprint.roleBlueprints) {
    const key = roleBp.roleName.trim().toLowerCase();
    if (roleIdByLowerName.has(key)) continue;
    const [insertedRole] = await db
      .insert(schema.blueprintRoles)
      .values({
        organizationId: org.id,
        masterShowId,
        roleName: roleBp.roleName,
        roleType: roleBp.roleType,
        castingConstraints: roleBp.castingConstraints || null,
        vocalRange: roleBp.vocalRange || null,
      })
      .returning({ id: schema.blueprintRoles.id });
    roleIdByLowerName.set(key, insertedRole.id);
    seededRoleCount += 1;
  }

  // Insert clean Planning production (dates explicitly null, zero student assignments)
  const [createdProd] = await db
    .insert(schema.productions)
    .values({
      organizationId: org.id,
      masterShowId,
      seasonId: targetSeasonId,
      venueId: targetVenueId,
      title: blueprint.productionTemplate.title,
      sessionLabel: blueprint.productionTemplate.sessionLabel || null,
      type: blueprint.productionTemplate.productionType,
      status: "Planning",
      location: targetVenueName || null,
      firstRehearsalDate: null,
      techWeekStart: null,
      openingNight: null,
      closingNight: null,
    })
    .returning({ id: schema.productions.id });

  // Seed clean scenes for the new production (no student assignments, empty blocking beats)
  let seededSceneCount = 0;
  if (blueprint.sceneTemplates.length > 0) {
    await db.insert(schema.scenes).values(
      blueprint.sceneTemplates.map((sc, idx) => ({
        organizationId: org.id,
        productionId: createdProd.id,
        sceneName: sc.sceneName,
        act: sc.act || "Act 1",
        sceneType: sc.sceneType || "Scene",
        sceneSize: sc.sceneSize || null,
        location: sc.location || null,
        pages: sc.pages || null,
        minimumPerformers: sc.minimumPerformers,
        sortOrder: idx,
        blueprintRoleIds: sc.roleNames
          .map((rn) => roleIdByLowerName.get(rn.trim().toLowerCase()))
          .filter((id): id is number => typeof id === "number"),
        blockingData: { setPieces: [], beats: [] },
      }))
    );
    seededSceneCount = blueprint.sceneTemplates.length;
  }

  const cloneRecord: RevivalCloneRecord = {
    cloneId: blueprint.blueprintId,
    snapshotId: snapshot.snapshotId,
    sourceTitle: snapshot.metadata.title,
    newProductionId: createdProd.id,
    newTitle: blueprint.productionTemplate.title,
    clonedAt: blueprint.clonedAt,
    clonedByRole: input.clonedByRole || "Director",
    seededRoleCount: blueprint.roleBlueprints.length,
    seededSceneCount,
  };

  const savedVault = await persistVaultState(
    { id: org.id, slug: org.slug, settings: orgSettings },
    {
      ...currentVault,
      revivalClones: [cloneRecord, ...currentVault.revivalClones].slice(0, 100),
    }
  );

  return {
    success: true,
    productionId: createdProd.id,
    blueprint,
    cloneRecord,
    vault: savedVault,
  };
}
