import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { toMediaUrl } from "@/app/lib/spaces-media";
import { revalidateCacheTag, tenantConfigCacheTag } from "@/app/lib/cache-tags";
import {
  assembleDigitalPlaybill,
  DEFAULT_DIGITAL_PLAYBILL_CONFIG,
  normalizeDigitalPlaybillConfig,
  type AssembledDigitalPlaybill,
  type DigitalPlaybillConfig,
  type DigitalPlaybillInput,
  type PlaybillCastAssignmentInput,
  type PlaybillCrewMemberInput,
  type PlaybillSceneInput,
} from "@/app/lib/digital-playbill-helpers";

interface ProjectedOrg {
  id: number;
  slug: string;
  name: string;
  settings: Record<string, unknown> | null;
}

interface ProjectedProduction {
  id: number;
  baserowId: number | null;
  title: string;
  sessionLabel: string | null;
  type: string | null;
  status: string | null;
  location: string | null;
  showImageUrl: string | null;
  openingNight: string | null;
  closingNight: string | null;
  venueId: number | null;
  seasonId: number | null;
}

export interface DigitalPlaybillBundle {
  productionId: number;
  canonicalProductionId: number;
  input: DigitalPlaybillInput;
  config: DigitalPlaybillConfig;
  playbill: AssembledDigitalPlaybill;
}

async function getProjectedOrgBySlug(tenantSlug: string): Promise<ProjectedOrg | null> {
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

  if (!org) return null;
  return {
    id: org.id,
    slug: org.slug,
    name: org.name,
    settings: (org.settings as Record<string, unknown> | null) ?? null,
  };
}

async function resolveProjectedProduction(
  orgId: number,
  numericId: number
): Promise<ProjectedProduction | null> {
  if (!Number.isInteger(numericId) || numericId <= 0) return null;
  const db = getDb();

  const projection = {
    id: schema.productions.id,
    baserowId: schema.productions.baserowId,
    title: schema.productions.title,
    sessionLabel: schema.productions.sessionLabel,
    type: schema.productions.type,
    status: schema.productions.status,
    location: schema.productions.location,
    showImageUrl: schema.productions.showImageUrl,
    openingNight: schema.productions.openingNight,
    closingNight: schema.productions.closingNight,
    venueId: schema.productions.venueId,
    seasonId: schema.productions.seasonId,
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

function readPlaybillConfigFromSettings(
  settings: Record<string, unknown> | null,
  candidateIds: number[]
): DigitalPlaybillConfig {
  const byShow = settings?.digitalPlaybillByShow;
  if (typeof byShow !== "object" || byShow === null || Array.isArray(byShow)) {
    return normalizeDigitalPlaybillConfig(DEFAULT_DIGITAL_PLAYBILL_CONFIG);
  }
  const record = byShow as Record<string, unknown>;
  for (const id of candidateIds) {
    const raw = record[String(id)];
    if (raw !== undefined) {
      return normalizeDigitalPlaybillConfig(raw);
    }
  }
  return normalizeDigitalPlaybillConfig(DEFAULT_DIGITAL_PLAYBILL_CONFIG);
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

async function buildBundleForProduction(
  org: ProjectedOrg,
  prod: ProjectedProduction,
  requestedProductionId: number
): Promise<DigitalPlaybillBundle> {
  const db = getDb();

  const [
    venueRows,
    seasonRows,
    perfRows,
    assignRows,
    auditionRows,
    crewRows,
    sceneRows,
  ] = await Promise.all([
    prod.venueId
      ? db
          .select({
            id: schema.venues.id,
            name: schema.venues.name,
            marketingName: schema.venues.marketingName,
            address: schema.venues.address,
          })
          .from(schema.venues)
          .where(
            and(
              eq(schema.venues.organizationId, org.id),
              eq(schema.venues.id, prod.venueId)
            )
          )
          .limit(1)
      : Promise.resolve([]),
    prod.seasonId
      ? db
          .select({
            id: schema.seasons.id,
            name: schema.seasons.name,
          })
          .from(schema.seasons)
          .where(
            and(
              eq(schema.seasons.organizationId, org.id),
              eq(schema.seasons.id, prod.seasonId)
            )
          )
          .limit(1)
      : Promise.resolve([]),
    db
      .select({
        id: schema.performances.id,
        label: schema.performances.label,
        performanceDate: schema.performances.performanceDate,
        doorsOpenAt: schema.performances.doorsOpenAt,
      })
      .from(schema.performances)
      .where(
        and(
          eq(schema.performances.organizationId, org.id),
          eq(schema.performances.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.performances.performanceDate), asc(schema.performances.id)),
    db
      .select({
        id: schema.assignments.id,
        personId: schema.assignments.personId,
        roleId: schema.assignments.roleId,
        auditionId: schema.assignments.auditionId,
        castTrack: schema.assignments.castTrack,
      })
      .from(schema.assignments)
      .where(
        and(
          eq(schema.assignments.organizationId, org.id),
          eq(schema.assignments.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.assignments.id)),
    db
      .select({
        id: schema.auditions.id,
        performerId: schema.auditions.performerId,
        programBio: schema.auditions.programBio,
        congratsAdText: schema.auditions.congratsAdText,
        status: schema.auditions.status,
      })
      .from(schema.auditions)
      .where(
        and(
          eq(schema.auditions.organizationId, org.id),
          eq(schema.auditions.productionId, prod.id)
        )
      ),
    db
      .select({
        id: schema.showTeam.id,
        personId: schema.showTeam.personId,
        positionId: schema.showTeam.positionId,
        status: schema.showTeam.status,
      })
      .from(schema.showTeam)
      .where(
        and(
          eq(schema.showTeam.organizationId, org.id),
          eq(schema.showTeam.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.showTeam.id)),
    db
      .select({
        id: schema.scenes.id,
        sceneName: schema.scenes.sceneName,
        act: schema.scenes.act,
        sceneType: schema.scenes.sceneType,
        location: schema.scenes.location,
        sortOrder: schema.scenes.sortOrder,
      })
      .from(schema.scenes)
      .where(
        and(
          eq(schema.scenes.organizationId, org.id),
          eq(schema.scenes.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.scenes.sortOrder), asc(schema.scenes.id)),
  ]);

  const roleIds = Array.from(
    new Set(assignRows.map((a) => a.roleId).filter((id): id is number => id !== null))
  );
  const positionIds = Array.from(
    new Set(crewRows.map((c) => c.positionId).filter((id): id is number => id !== null))
  );
  const personIds = Array.from(
    new Set([
      ...assignRows.map((a) => a.personId).filter((id): id is number => id !== null),
      ...crewRows.map((c) => c.personId).filter((id): id is number => id !== null),
      ...auditionRows
        .filter((a) => a.status === "Cast")
        .map((a) => a.performerId)
        .filter((id): id is number => id !== null),
    ])
  );

  const [roleRows, positionRows, peopleRows] = await Promise.all([
    roleIds.length > 0
      ? db
          .select({
            id: schema.blueprintRoles.id,
            roleName: schema.blueprintRoles.roleName,
            roleType: schema.blueprintRoles.roleType,
          })
          .from(schema.blueprintRoles)
          .where(
            and(
              eq(schema.blueprintRoles.organizationId, org.id),
              inArray(schema.blueprintRoles.id, roleIds)
            )
          )
      : Promise.resolve([]),
    positionIds.length > 0
      ? db
          .select({
            id: schema.staffPositions.id,
            roleName: schema.staffPositions.roleName,
            department: schema.staffPositions.department,
          })
          .from(schema.staffPositions)
          .where(
            and(
              eq(schema.staffPositions.organizationId, org.id),
              inArray(schema.staffPositions.id, positionIds)
            )
          )
      : Promise.resolve([]),
    personIds.length > 0
      ? db
          .select({
            id: schema.people.id,
            firstName: schema.people.firstName,
            lastName: schema.people.lastName,
            fullName: schema.people.fullName,
            headshotUrl: schema.people.headshotUrl,
            editedBio: schema.people.editedBio,
          })
          .from(schema.people)
          .where(
            and(
              eq(schema.people.organizationId, org.id),
              inArray(schema.people.id, personIds)
            )
          )
      : Promise.resolve([]),
  ]);

  const roleById = new Map(roleRows.map((r) => [r.id, r]));
  const positionById = new Map(positionRows.map((p) => [p.id, p]));
  const personById = new Map(peopleRows.map((p) => [p.id, p]));
  const auditionById = new Map(auditionRows.map((a) => [a.id, a]));
  const auditionByPersonId = new Map<
    number,
    { programBio: string | null; congratsAdText: string | null }
  >();
  for (const aud of auditionRows) {
    if (aud.performerId === null) continue;
    const existing = auditionByPersonId.get(aud.performerId);
    if (!existing || (!existing.programBio && aud.programBio)) {
      auditionByPersonId.set(aud.performerId, {
        programBio: aud.programBio,
        congratsAdText: aud.congratsAdText,
      });
    }
  }

  const assignedPersonIds = new Set<number>();
  const castAssignments: PlaybillCastAssignmentInput[] = [];

  for (const assign of assignRows) {
    if (assign.personId === null) continue;
    const person = personById.get(assign.personId);
    if (!person) continue;
    const actorName = displayPersonName(person);
    if (!actorName) continue;

    assignedPersonIds.add(assign.personId);
    const role = assign.roleId !== null ? roleById.get(assign.roleId) : undefined;
    const aud =
      (assign.auditionId !== null ? auditionById.get(assign.auditionId) : undefined) ??
      auditionByPersonId.get(assign.personId);

    castAssignments.push({
      assignmentId: assign.id,
      personId: person.id,
      actorName,
      roleName: role?.roleName || "Ensemble",
      roleType: role?.roleType ?? null,
      castTrack: assign.castTrack ?? null,
      headshotUrl: toMediaUrl(person.headshotUrl) ?? null,
      programBio: aud?.programBio ?? null,
      editedBio: person.editedBio ?? null,
      congratsAd: aud?.congratsAdText ?? null,
    });
  }

  // Fallback for productions where cast members are marked status="Cast" on auditions
  // without explicit role assignments yet.
  for (const aud of auditionRows) {
    if (aud.status !== "Cast" || aud.performerId === null) continue;
    if (assignedPersonIds.has(aud.performerId)) continue;
    const person = personById.get(aud.performerId);
    if (!person) continue;
    const actorName = displayPersonName(person);
    if (!actorName) continue;

    assignedPersonIds.add(aud.performerId);
    castAssignments.push({
      assignmentId: -aud.id,
      personId: person.id,
      actorName,
      roleName: "Ensemble",
      roleType: "Ensemble",
      castTrack: null,
      headshotUrl: toMediaUrl(person.headshotUrl) ?? null,
      programBio: aud.programBio ?? null,
      editedBio: person.editedBio ?? null,
      congratsAd: aud.congratsAdText ?? null,
    });
  }

  const crewMembers: PlaybillCrewMemberInput[] = [];
  for (const member of crewRows) {
    if (member.personId === null) continue;
    if (member.status && member.status.toLowerCase() === "inactive") continue;
    const person = personById.get(member.personId);
    if (!person) continue;
    const name = displayPersonName(person);
    if (!name) continue;
    const position = member.positionId !== null ? positionById.get(member.positionId) : undefined;
    crewMembers.push({
      id: member.id,
      personId: person.id,
      name,
      roleName: position?.roleName || "Production Team",
      department: position?.department ?? null,
      headshotUrl: toMediaUrl(person.headshotUrl) ?? null,
      bio: person.editedBio ?? null,
    });
  }

  const scenes: PlaybillSceneInput[] = sceneRows.map((s) => ({
    id: s.id,
    sceneName: s.sceneName,
    act: s.act,
    sceneType: s.sceneType,
    location: s.location,
    sortOrder: s.sortOrder,
  }));

  const venue = venueRows[0] ?? null;
  const season = seasonRows[0] ?? null;
  const orgSettings = org.settings ?? {};
  const accentColor =
    typeof orgSettings.primaryColor === "string" ? orgSettings.primaryColor : null;
  const orgLogoUrl = typeof orgSettings.logoUrl === "string" ? orgSettings.logoUrl : null;

  const candidateIds = [requestedProductionId, prod.id];
  if (prod.baserowId !== null) candidateIds.push(prod.baserowId);
  const config = readPlaybillConfigFromSettings(org.settings, candidateIds);

  const input: DigitalPlaybillInput = {
    productionId: requestedProductionId,
    tenantSlug: org.slug,
    organizationName: org.name,
    organizationLogoUrl: orgLogoUrl,
    accentColor,
    title: prod.title,
    seasonName: season?.name ?? null,
    sessionLabel: prod.sessionLabel ?? null,
    productionType: prod.type ?? null,
    venueName: venue?.marketingName || venue?.name || prod.location || null,
    venueAddress: venue?.address ?? null,
    openingNight: prod.openingNight ?? null,
    closingNight: prod.closingNight ?? null,
    showImageUrl: toMediaUrl(prod.showImageUrl) || null,
    performances: perfRows,
    castAssignments,
    crewMembers,
    scenes,
  };

  const playbill = assembleDigitalPlaybill(input, config);

  return {
    productionId: requestedProductionId,
    canonicalProductionId: prod.id,
    input,
    config,
    playbill,
  };
}

/**
 * Public-safe loader for a production's Digital Playbill.
 * Uses strict Drizzle column projections and never queries PII or family/account columns.
 */
export async function getPublicDigitalPlaybillPg(
  tenantSlug: string,
  productionId: number
): Promise<DigitalPlaybillBundle | null> {
  if (!isPostgresEnabled() || !Number.isInteger(productionId) || productionId <= 0) {
    return null;
  }

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return null;

  const prod = await resolveProjectedProduction(org.id, productionId);
  if (!prod) return null;

  return buildBundleForProduction(org, prod, productionId);
}

/**
 * Loads the Digital Playbill for the tenant's active (or most recent) production.
 */
export async function getActivePublicDigitalPlaybillPg(
  tenantSlug: string
): Promise<DigitalPlaybillBundle | null> {
  if (!isPostgresEnabled()) return null;

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const projection = {
    id: schema.productions.id,
    baserowId: schema.productions.baserowId,
    title: schema.productions.title,
    sessionLabel: schema.productions.sessionLabel,
    type: schema.productions.type,
    status: schema.productions.status,
    location: schema.productions.location,
    showImageUrl: schema.productions.showImageUrl,
    openingNight: schema.productions.openingNight,
    closingNight: schema.productions.closingNight,
    venueId: schema.productions.venueId,
    seasonId: schema.productions.seasonId,
  };

  const [activeProd] = await db
    .select(projection)
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, org.id),
        eq(schema.productions.status, "Active")
      )
    )
    .orderBy(desc(schema.productions.id))
    .limit(1);

  if (activeProd) {
    return buildBundleForProduction(org, activeProd, activeProd.baserowId ?? activeProd.id);
  }

  const [latestProd] = await db
    .select(projection)
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, org.id))
    .orderBy(desc(schema.productions.id))
    .limit(1);

  if (!latestProd) return null;
  return buildBundleForProduction(org, latestProd, latestProd.baserowId ?? latestProd.id);
}

export async function getDigitalPlaybillConfigPg(
  tenantSlug: string,
  productionId: number
): Promise<DigitalPlaybillConfig> {
  if (!isPostgresEnabled() || !Number.isInteger(productionId) || productionId <= 0) {
    return normalizeDigitalPlaybillConfig(DEFAULT_DIGITAL_PLAYBILL_CONFIG);
  }
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) {
    return normalizeDigitalPlaybillConfig(DEFAULT_DIGITAL_PLAYBILL_CONFIG);
  }
  const prod = await resolveProjectedProduction(org.id, productionId);
  const candidateIds = [productionId];
  if (prod) {
    candidateIds.push(prod.id);
    if (prod.baserowId !== null) candidateIds.push(prod.baserowId);
  }
  return readPlaybillConfigFromSettings(org.settings, candidateIds);
}

export async function saveDigitalPlaybillConfigPg(
  tenantSlug: string,
  productionId: number,
  config: DigitalPlaybillConfig
): Promise<DigitalPlaybillConfig> {
  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const prod = await resolveProjectedProduction(org.id, productionId);
  if (!prod) throw new Error("Production not found");

  const clean = normalizeDigitalPlaybillConfig({
    ...config,
    updatedAt: new Date().toISOString(),
  });

  const currentSettings = org.settings ?? {};
  const existingByShow =
    typeof currentSettings.digitalPlaybillByShow === "object" &&
    currentSettings.digitalPlaybillByShow !== null &&
    !Array.isArray(currentSettings.digitalPlaybillByShow)
      ? ({ ...(currentSettings.digitalPlaybillByShow as Record<string, DigitalPlaybillConfig>) })
      : {};

  existingByShow[String(productionId)] = clean;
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
        digitalPlaybillByShow: existingByShow,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return clean;
}
