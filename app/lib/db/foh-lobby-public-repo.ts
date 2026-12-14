// Public-safe Drizzle repository for the Front-of-House Lobby TV Display (Milestone F3).
// Strictly PII-free: uses explicit Drizzle column projections and never queries
// patron ticket orders, patron emails, or student/family contact/medical/auth columns.

import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { toMediaUrl } from "@/app/lib/spaces-media";
import {
  buildPerformerInitials,
  buildPlaybillPublicPath,
  normalizeCastTrack,
  normalizeDigitalPlaybillConfig,
  sanitizeAccentColor,
} from "@/app/lib/digital-playbill-helpers";
import {
  DEFAULT_FOH_LOBBY_CONFIG,
  normalizeFohLobbyConfig,
  sanitizeLobbyText,
  sanitizeLobbyUrl,
  selectDefaultPerformanceId,
  type FohLobbyConfig,
  type LobbyCastSpotlight,
  type LobbyPerformanceSummary,
} from "@/app/lib/foh-lobby-helpers";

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
}

export interface PublicLobbyDisplayBundle {
  tenantSlug: string;
  productionId: number;
  canonicalProductionId: number;
  organizationName: string;
  organizationLogoUrl: string | null;
  accentColor: string;
  title: string;
  venueName: string | null;
  venueAddress: string | null;
  showImageUrl: string | null;
  playbillPublicPath: string;
  performances: LobbyPerformanceSummary[];
  selectedPerformanceId: number | null;
  castSpotlights: LobbyCastSpotlight[];
  sponsors: string[];
  runtimeNote: string | null;
  intermissionNote: string | null;
  config: FohLobbyConfig;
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

const PRODUCTION_PUBLIC_PROJECTION = {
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
};

async function resolveProjectedProduction(
  orgId: number,
  numericId: number
): Promise<ProjectedProduction | null> {
  if (!Number.isInteger(numericId) || numericId <= 0) return null;
  const db = getDb();

  const [byPk] = await db
    .select(PRODUCTION_PUBLIC_PROJECTION)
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
    .select(PRODUCTION_PUBLIC_PROJECTION)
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

function readShowSettingsEntry(
  settings: Record<string, unknown> | null,
  key: "fohLobbyByShow" | "digitalPlaybillByShow",
  candidateIds: number[]
): unknown {
  const byShow = settings?.[key];
  if (typeof byShow !== "object" || byShow === null || Array.isArray(byShow)) {
    return undefined;
  }
  const record = byShow as Record<string, unknown>;
  for (const id of candidateIds) {
    if (record[String(id)] !== undefined) {
      return record[String(id)];
    }
  }
  return undefined;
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

async function buildPublicLobbyBundle(
  org: ProjectedOrg,
  prod: ProjectedProduction,
  requestedProductionId: number,
  preferredPerformanceId?: number | null
): Promise<PublicLobbyDisplayBundle> {
  const db = getDb();

  const [venueRows, perfRows, assignRows] = await Promise.all([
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
  ]);

  const roleIds = Array.from(
    new Set(assignRows.map((a) => a.roleId).filter((id): id is number => id !== null))
  );
  const personIds = Array.from(
    new Set(assignRows.map((a) => a.personId).filter((id): id is number => id !== null))
  );

  const [roleRows, peopleRows] = await Promise.all([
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
    personIds.length > 0
      ? db
          .select({
            id: schema.people.id,
            firstName: schema.people.firstName,
            lastName: schema.people.lastName,
            fullName: schema.people.fullName,
            headshotUrl: schema.people.headshotUrl,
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
  const personById = new Map(peopleRows.map((p) => [p.id, p]));

  const seenSpotlightPersonIds = new Set<number>();
  const spotlightCandidates: Array<{ rank: number; spotlight: LobbyCastSpotlight }> = [];

  for (const assign of assignRows) {
    if (assign.personId === null || seenSpotlightPersonIds.has(assign.personId)) continue;
    const person = personById.get(assign.personId);
    if (!person) continue;
    const actorName = sanitizeLobbyText(displayPersonName(person), 100);
    if (!actorName) continue;

    seenSpotlightPersonIds.add(assign.personId);
    const role = assign.roleId !== null ? roleById.get(assign.roleId) : undefined;
    const roleTypeLower = (role?.roleType || "").toLowerCase();
    const rank =
      roleTypeLower.includes("lead") || roleTypeLower.includes("principal")
        ? 0
        : roleTypeLower.includes("support") || roleTypeLower.includes("featured")
          ? 1
          : 2;

    spotlightCandidates.push({
      rank,
      spotlight: {
        personId: person.id,
        actorName,
        roleName: sanitizeLobbyText(role?.roleName, 100) || "Ensemble",
        castTrack: normalizeCastTrack(assign.castTrack),
        headshotUrl: sanitizeLobbyUrl(toMediaUrl(person.headshotUrl)),
        initials: buildPerformerInitials(actorName),
      },
    });
  }

  spotlightCandidates.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const aHasPhoto = a.spotlight.headshotUrl ? 0 : 1;
    const bHasPhoto = b.spotlight.headshotUrl ? 0 : 1;
    if (aHasPhoto !== bHasPhoto) return aHasPhoto - bHasPhoto;
    return a.spotlight.actorName.localeCompare(b.spotlight.actorName);
  });

  const candidateIds = [requestedProductionId, prod.id];
  if (prod.baserowId !== null) candidateIds.push(prod.baserowId);

  const rawLobbyCfg = readShowSettingsEntry(org.settings, "fohLobbyByShow", candidateIds);
  const lobbyConfig = normalizeFohLobbyConfig(rawLobbyCfg ?? DEFAULT_FOH_LOBBY_CONFIG);

  const rawPlaybillCfg = readShowSettingsEntry(org.settings, "digitalPlaybillByShow", candidateIds);
  const playbillConfig = normalizeDigitalPlaybillConfig(rawPlaybillCfg);

  const performances: LobbyPerformanceSummary[] = perfRows.map((perf) => ({
    id: perf.id,
    label: sanitizeLobbyText(perf.label, 120) || "Performance",
    performanceDate: sanitizeLobbyText(perf.performanceDate, 80) || null,
    doorsOpenAt: sanitizeLobbyText(perf.doorsOpenAt, 60) || null,
  }));

  const selectedPerformanceId = selectDefaultPerformanceId(
    performances,
    Date.now(),
    preferredPerformanceId ?? lobbyConfig.activePerformanceId
  );

  const venue = venueRows[0] ?? null;
  const orgSettings = org.settings ?? {};
  const accentColor = sanitizeAccentColor(
    typeof orgSettings.primaryColor === "string" ? orgSettings.primaryColor : null
  );
  const orgLogoUrl = sanitizeLobbyUrl(
    typeof orgSettings.logoUrl === "string" ? orgSettings.logoUrl : null
  );

  return {
    tenantSlug: org.slug,
    productionId: requestedProductionId,
    canonicalProductionId: prod.id,
    organizationName: sanitizeLobbyText(org.name, 140) || "Staged Theater",
    organizationLogoUrl: orgLogoUrl,
    accentColor,
    title: sanitizeLobbyText(prod.title, 160) || "Untitled Production",
    venueName: sanitizeLobbyText(venue?.marketingName || venue?.name || prod.location, 140) || null,
    venueAddress: sanitizeLobbyText(venue?.address, 220) || null,
    showImageUrl: sanitizeLobbyUrl(toMediaUrl(prod.showImageUrl)),
    playbillPublicPath: buildPlaybillPublicPath(requestedProductionId),
    performances,
    selectedPerformanceId,
    castSpotlights: spotlightCandidates.map((entry) => entry.spotlight),
    sponsors: playbillConfig.sponsors,
    runtimeNote: playbillConfig.runtimeNote || null,
    intermissionNote: playbillConfig.intermissionNote || null,
    config: lobbyConfig,
  };
}

export async function getPublicLobbyDisplayBundlePg(
  tenantSlug: string,
  productionId: number,
  preferredPerformanceId?: number | null
): Promise<PublicLobbyDisplayBundle | null> {
  if (!isPostgresEnabled() || !Number.isInteger(productionId) || productionId <= 0) {
    return null;
  }

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return null;

  const prod = await resolveProjectedProduction(org.id, productionId);
  if (!prod) return null;

  return buildPublicLobbyBundle(org, prod, productionId, preferredPerformanceId);
}

export async function getActivePublicLobbyDisplayBundlePg(
  tenantSlug: string,
  preferredPerformanceId?: number | null
): Promise<PublicLobbyDisplayBundle | null> {
  if (!isPostgresEnabled()) return null;

  const org = await getProjectedOrgBySlug(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const [activeProd] = await db
    .select(PRODUCTION_PUBLIC_PROJECTION)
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
    return buildPublicLobbyBundle(
      org,
      activeProd,
      activeProd.baserowId ?? activeProd.id,
      preferredPerformanceId
    );
  }

  const [latestProd] = await db
    .select(PRODUCTION_PUBLIC_PROJECTION)
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, org.id))
    .orderBy(desc(schema.productions.id))
    .limit(1);

  if (!latestProd) return null;
  return buildPublicLobbyBundle(
    org,
    latestProd,
    latestProd.baserowId ?? latestProd.id,
    preferredPerformanceId
  );
}
