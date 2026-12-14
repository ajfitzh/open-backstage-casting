import { and, eq, inArray, or } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { normalizeDigitalPlaybillConfig } from "@/app/lib/digital-playbill-helpers";
import {
  DEFAULT_FOH_LOBBY_CONFIG,
  normalizeFohLobbyConfig,
} from "@/app/lib/foh-lobby-helpers";
import { getFamilyMembersPg } from "@/app/lib/db/casting-repo";
import { hasPermission } from "@/app/lib/permissions";
import {
  buildCandidateMediaRefs,
  parseSpacesMediaRef,
} from "@/app/lib/spaces-media";

function readShowSettingsMap(
  settings: Record<string, unknown> | null,
  key: "digitalPlaybillByShow" | "fohLobbyByShow"
): Record<string, unknown> {
  const raw = settings?.[key];
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {};
  }
  return raw as Record<string, unknown>;
}

/**
 * Returns true if `objectKey` is used as a production's `showImageUrl` (cover poster/artwork)
 * for `tenantSlug`, allowing public/anonymous rendering on tickets, playbills, lobby, and archive.
 */
export async function isPublicShowCoverImagePg(
  tenantSlug: string,
  objectKey: string
): Promise<boolean> {
  if (!isPostgresEnabled()) return false;
  const cleanSlug = tenantSlug.trim().toLowerCase();
  if (!cleanSlug || !objectKey) return false;

  const db = getDb();
  const [org] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, cleanSlug))
    .limit(1);

  if (!org) return false;

  const candidates = buildCandidateMediaRefs(objectKey);
  const [match] = await db
    .select({ id: schema.productions.id })
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, org.id),
        inArray(schema.productions.showImageUrl, candidates)
      )
    )
    .limit(1);

  return Boolean(match);
}

/**
 * Returns true if `userEmail` holds any active production role (`showTeam`) in `tenantSlug`
 * that grants `view_cast_list` (e.g., Stage Manager, Producer, Director, Choreographer, Music Director).
 */
export async function hasProductionCastListAccessPg(
  tenantSlug: string,
  userEmail: string
): Promise<boolean> {
  if (!isPostgresEnabled()) return false;
  const cleanSlug = tenantSlug.trim().toLowerCase();
  const cleanEmail = userEmail.trim().toLowerCase();
  if (!cleanSlug || !cleanEmail) return false;

  const db = getDb();
  const [org] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, cleanSlug))
    .limit(1);
  if (!org) return false;

  const matchingPeople = await db
    .select({ id: schema.people.id })
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, org.id),
        or(
          eq(schema.people.email, cleanEmail),
          eq(schema.people.secondaryEmail, cleanEmail)
        )
      )
    );
  if (matchingPeople.length === 0) return false;

  const rows = await db
    .select({
      status: schema.showTeam.status,
      roleName: schema.staffPositions.roleName,
    })
    .from(schema.showTeam)
    .leftJoin(
      schema.staffPositions,
      eq(schema.showTeam.positionId, schema.staffPositions.id)
    )
    .where(
      and(
        eq(schema.showTeam.organizationId, org.id),
        inArray(
          schema.showTeam.personId,
          matchingPeople.map((p) => p.id)
        )
      )
    );

  return rows.some(
    (row) =>
      (row.status || "").toLowerCase() !== "inactive" &&
      Boolean(row.roleName) &&
      hasPermission("", row.roleName, "view_cast_list")
  );
}

/**
 * Returns true if `objectKey` is the headshot of a person who appears in at least one
 * public Digital Playbill or enabled Front-of-House Lobby Display for `tenantSlug`
 * with headshots enabled.
 */
export async function isPublicPlaybillOrLobbyHeadshotPg(
  tenantSlug: string,
  objectKey: string
): Promise<boolean> {
  if (!isPostgresEnabled()) return false;
  const cleanSlug = tenantSlug.trim().toLowerCase();
  if (!cleanSlug || !objectKey) return false;

  const db = getDb();
  const [org] = await db
    .select({
      id: schema.organizations.id,
      settings: schema.organizations.settings,
    })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, cleanSlug))
    .limit(1);

  if (!org) return false;

  const candidates = buildCandidateMediaRefs(objectKey);
  const matchingPeople = await db
    .select({ id: schema.people.id })
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, org.id),
        inArray(schema.people.headshotUrl, candidates)
      )
    );

  if (matchingPeople.length === 0) return false;
  const personIds = matchingPeople.map((p) => p.id);

  const settings = (org.settings as Record<string, unknown> | null) ?? null;
  const playbillMap = readShowSettingsMap(settings, "digitalPlaybillByShow");
  const lobbyMap = readShowSettingsMap(settings, "fohLobbyByShow");

  // Load productions for this org so we can match both internal id and baserowId keys
  const orgProductions = await db
    .select({
      id: schema.productions.id,
      baserowId: schema.productions.baserowId,
      status: schema.productions.status,
    })
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, org.id));

  const headshotEnabledPlaybillProdIds: number[] = [];
  const crewHeadshotEnabledProdIds: number[] = [];
  const publicLobbyProdIds: number[] = [];

  for (const prod of orgProductions) {
    const candidateIds = [String(prod.id)];
    if (prod.baserowId !== null) candidateIds.push(String(prod.baserowId));

    const rawPlaybill = candidateIds
      .map((id) => playbillMap[id])
      .find((entry) => entry !== undefined);
    const playbillConfig = normalizeDigitalPlaybillConfig(rawPlaybill);

    if (playbillConfig.visibility.showHeadshots) {
      headshotEnabledPlaybillProdIds.push(prod.id);
      if (playbillConfig.visibility.showCreativeTeam) {
        crewHeadshotEnabledProdIds.push(prod.id);
      }
    }

    const rawLobby = candidateIds
      .map((id) => lobbyMap[id])
      .find((entry) => entry !== undefined);
    const lobbyConfig = normalizeFohLobbyConfig(rawLobby ?? DEFAULT_FOH_LOBBY_CONFIG);
    const lobbyExplicitlyEnabled = rawLobby !== undefined && lobbyConfig.showCastSpotlightSlide;
    const activeShowLobbyDefault =
      prod.status === "Active" && lobbyConfig.showCastSpotlightSlide;

    if (
      (lobbyExplicitlyEnabled || activeShowLobbyDefault) &&
      playbillConfig.visibility.showHeadshots
    ) {
      publicLobbyProdIds.push(prod.id);
    }
  }

  const allEligibleProdIds = Array.from(
    new Set([...headshotEnabledPlaybillProdIds, ...publicLobbyProdIds])
  );
  if (allEligibleProdIds.length === 0) return false;

  // Check cast role assignments across eligible productions (covers both playbill & lobby)
  const [assignMatch] = await db
    .select({ id: schema.assignments.id })
    .from(schema.assignments)
    .where(
      and(
        eq(schema.assignments.organizationId, org.id),
        inArray(schema.assignments.productionId, allEligibleProdIds),
        inArray(schema.assignments.personId, personIds)
      )
    )
    .limit(1);

  if (assignMatch) return true;

  if (headshotEnabledPlaybillProdIds.length === 0) return false;

  // Check Cast auditions and active showTeam crew on headshot-enabled playbills
  const [castAuditionMatch, crewRows] = await Promise.all([
    db
      .select({ id: schema.auditions.id })
      .from(schema.auditions)
      .where(
        and(
          eq(schema.auditions.organizationId, org.id),
          inArray(schema.auditions.productionId, headshotEnabledPlaybillProdIds),
          inArray(schema.auditions.performerId, personIds),
          eq(schema.auditions.status, "Cast")
        )
      )
      .limit(1),
    crewHeadshotEnabledProdIds.length > 0
      ? db
          .select({
            id: schema.showTeam.id,
            status: schema.showTeam.status,
          })
          .from(schema.showTeam)
          .where(
            and(
              eq(schema.showTeam.organizationId, org.id),
              inArray(schema.showTeam.productionId, crewHeadshotEnabledProdIds),
              inArray(schema.showTeam.personId, personIds)
            )
          )
      : Promise.resolve([]),
  ]);

  if (castAuditionMatch[0]) return true;
  return crewRows.some((row) => (row.status || "").toLowerCase() !== "inactive");
}

/**
 * Returns true if `objectKey` belongs to the signed-in viewer's own person record
 * or any member of their household in `tenantSlug`.
 */
export async function isHouseholdOwnedMediaPg(
  tenantSlug: string,
  userEmail: string,
  objectKey: string,
  folder: "headshots" | "auditions" | "legacy-root" | "uploads"
): Promise<boolean> {
  if (!isPostgresEnabled()) return false;
  const cleanSlug = tenantSlug.trim().toLowerCase();
  const cleanEmail = userEmail.trim().toLowerCase();
  if (!cleanSlug || !cleanEmail || !objectKey) return false;

  const members = (await getFamilyMembersPg(cleanSlug, cleanEmail).catch(() => null)) ?? [];
  if (members.length === 0) return false;

  // Check household headshots first
  if (folder === "headshots" || folder === "legacy-root" || folder === "uploads") {
    for (const member of members) {
      if (member.headshot && parseSpacesMediaRef(member.headshot) === objectKey) {
        return true;
      }
    }
  }

  if (folder === "headshots") {
    return false;
  }

  // Check household audition videos
  const db = getDb();
  const [org] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, cleanSlug))
    .limit(1);
  if (!org) return false;

  const externalIds = members
    .map((m) => Number(m.id))
    .filter((id) => Number.isFinite(id) && id > 0);
  if (externalIds.length === 0) return false;

  const [byPk, byBaserow] = await Promise.all([
    db
      .select({ id: schema.people.id })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, org.id),
          inArray(schema.people.id, externalIds)
        )
      ),
    db
      .select({ id: schema.people.id })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, org.id),
          inArray(schema.people.baserowId, externalIds)
        )
      ),
  ]);

  const internalPersonIds = Array.from(
    new Set([...byPk.map((p) => p.id), ...byBaserow.map((p) => p.id)])
  );
  if (internalPersonIds.length === 0) return false;

  const auditionRows = await db
    .select({
      auditionVideoUrl: schema.auditions.auditionVideoUrl,
      danceVideoUrl: schema.auditions.danceVideoUrl,
      callbackVideoUrl: schema.auditions.callbackVideoUrl,
      backingTrackUrl: schema.auditions.backingTrackUrl,
    })
    .from(schema.auditions)
    .where(
      and(
        eq(schema.auditions.organizationId, org.id),
        inArray(schema.auditions.performerId, internalPersonIds)
      )
    );

  for (const row of auditionRows) {
    if (
      (row.auditionVideoUrl && parseSpacesMediaRef(row.auditionVideoUrl) === objectKey) ||
      (row.danceVideoUrl && parseSpacesMediaRef(row.danceVideoUrl) === objectKey) ||
      (row.callbackVideoUrl && parseSpacesMediaRef(row.callbackVideoUrl) === objectKey) ||
      (row.backingTrackUrl && parseSpacesMediaRef(row.backingTrackUrl) === objectKey)
    ) {
      return true;
    }
  }

  return false;
}
