import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { toMediaUrl } from "@/app/lib/spaces-media";
import { resolveProductionCastSize } from "@/app/lib/cast-size";
import { getDistinctCastCountsByProductionPg } from "./cast-size-repo";
import { getOrganizationBySlugPg } from "./core-repo";
import {
  buildActorHistoryItems,
  buildRoleHistoryItems,
  compareShowHistoryNewestFirst,
  isAllowedHistoryMediaUrl,
  isPastProduction,
  isWithinHistoryWindow,
  normalizeHistoryKey,
  paginateShowHistory,
  productionYear,
  roleHistoryAvailable,
  seasonLabel,
  type ActorHistoryItem,
  type RoleHistoryItem,
  type ShowHistoryDetail,
  type ShowHistoryMediaItem,
  type ShowHistorySummary,
} from "@/app/lib/show-history";

function mediaUrl(raw: string | null | undefined): string | null {
  const mapped = toMediaUrl(raw || null) || raw || null;
  if (!mapped) return null;
  return isAllowedHistoryMediaUrl(mapped) ? mapped : null;
}

function personName(row: {
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
}): string {
  return row.fullName?.trim() || `${row.firstName || ""} ${row.lastName || ""}`.trim();
}

async function loadOrgProductions(organizationId: number) {
  const db = getDb();
  return db
    .select({
      prod: schema.productions,
      seasonName: schema.seasons.name,
      venueName: schema.venues.name,
    })
    .from(schema.productions)
    .leftJoin(schema.seasons, eq(schema.productions.seasonId, schema.seasons.id))
    .leftJoin(schema.venues, eq(schema.productions.venueId, schema.venues.id))
    .where(eq(schema.productions.organizationId, organizationId));
}

export async function listMemberShowHistoryPg(
  tenantSlug: string,
  options: { limit: number; cursor: number | null; now?: Date }
): Promise<{
  orgName: string;
  orgSlug: string;
  items: ShowHistorySummary[];
  nextCursor: number | null;
} | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const now = options.now ?? new Date();
  const [rows, castCounts] = await Promise.all([
    loadOrgProductions(org.id),
    getDistinctCastCountsByProductionPg(org.id),
  ]);

  const db = getDb();
  const assetCounts = await db
    .select({
      productionId: schema.assets.productionId,
      url: schema.assets.url,
    })
    .from(schema.assets)
    .where(eq(schema.assets.organizationId, org.id));

  const photoCountByProd = new Map<number, number>();
  for (const asset of assetCounts) {
    if (asset.productionId == null) continue;
    if (!mediaUrl(asset.url)) continue;
    photoCountByProd.set(
      asset.productionId,
      (photoCountByProd.get(asset.productionId) ?? 0) + 1
    );
  }

  const summaries: Array<ShowHistorySummary & { closingNight: string | null; openingNight: string | null }> =
    [];

  for (const row of rows) {
    if (
      !isPastProduction(
        {
          status: row.prod.status,
          openingNight: row.prod.openingNight,
          closingNight: row.prod.closingNight,
        },
        now
      )
    ) {
      continue;
    }

    const year = productionYear({
      closingNight: row.prod.closingNight,
      openingNight: row.prod.openingNight,
      seasonName: row.seasonName,
      sessionLabel: row.prod.sessionLabel,
    });
    if (!isWithinHistoryWindow(year, now)) continue;

    const posterUrl = mediaUrl(row.prod.showImageUrl);
    summaries.push({
      id: row.prod.id,
      title: row.prod.title,
      season: seasonLabel({
        seasonName: row.seasonName,
        sessionLabel: row.prod.sessionLabel,
        year,
      }),
      year,
      session: row.prod.sessionLabel || "",
      status: row.prod.status || "Archived",
      posterUrl,
      photoCount: photoCountByProd.get(row.prod.id) || (posterUrl ? 1 : 0),
      castCount:
        resolveProductionCastSize(
          castCounts.get(row.prod.id) ?? 0,
          row.prod.historicalCastSize
        ) ?? 0,
      closingNight: row.prod.closingNight,
      openingNight: row.prod.openingNight,
    });
  }

  summaries.sort(compareShowHistoryNewestFirst);
  const page = paginateShowHistory(summaries, options);

  return {
    orgName: org.name,
    orgSlug: org.slug,
    items: page.items.map(({ closingNight: _c, openingNight: _o, ...item }) => item),
    nextCursor: page.nextCursor,
  };
}

export async function getMemberShowHistoryDetailPg(
  tenantSlug: string,
  productionId: number,
  now: Date = new Date()
): Promise<ShowHistoryDetail | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const [row] = await db
    .select({
      prod: schema.productions,
      seasonName: schema.seasons.name,
      venueName: schema.venues.name,
    })
    .from(schema.productions)
    .leftJoin(schema.seasons, eq(schema.productions.seasonId, schema.seasons.id))
    .leftJoin(schema.venues, eq(schema.productions.venueId, schema.venues.id))
    .where(
      and(
        eq(schema.productions.organizationId, org.id),
        eq(schema.productions.id, productionId)
      )
    )
    .limit(1);

  if (!row) return null;
  if (
    !isPastProduction(
      {
        status: row.prod.status,
        openingNight: row.prod.openingNight,
        closingNight: row.prod.closingNight,
      },
      now
    )
  ) {
    return null;
  }

  const year = productionYear({
    closingNight: row.prod.closingNight,
    openingNight: row.prod.openingNight,
    seasonName: row.seasonName,
    sessionLabel: row.prod.sessionLabel,
  });
  if (!isWithinHistoryWindow(year, now)) return null;

  const [castRows, assetRows, castCounts] = await Promise.all([
    db
      .select({
        personId: schema.people.id,
        fullName: schema.people.fullName,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        roleName: schema.blueprintRoles.roleName,
      })
      .from(schema.assignments)
      .leftJoin(schema.people, eq(schema.assignments.personId, schema.people.id))
      .leftJoin(schema.blueprintRoles, eq(schema.assignments.roleId, schema.blueprintRoles.id))
      .where(
        and(
          eq(schema.assignments.organizationId, org.id),
          eq(schema.assignments.productionId, row.prod.id)
        )
      )
      .orderBy(asc(schema.blueprintRoles.roleName), asc(schema.people.fullName)),
    db
      .select()
      .from(schema.assets)
      .where(
        and(
          eq(schema.assets.organizationId, org.id),
          eq(schema.assets.productionId, row.prod.id)
        )
      ),
    getDistinctCastCountsByProductionPg(org.id),
  ]);

  const posterUrl = mediaUrl(row.prod.showImageUrl);
  const media: ShowHistoryMediaItem[] = [];
  for (const asset of assetRows) {
    const url = mediaUrl(asset.url);
    if (!url) continue;
    media.push({
      id: asset.id,
      caption: asset.name || null,
      url,
      type: asset.type || "Photo",
    });
  }
  if (posterUrl && !media.some((item) => item.url === posterUrl)) {
    media.unshift({
      id: -1,
      caption: `${row.prod.title} poster`,
      url: posterUrl,
      type: "Playbill",
    });
  }

  const roleCounts = new Map<string, number>();
  for (const entry of castRows) {
    const key = normalizeHistoryKey(entry.roleName || "Cast");
    roleCounts.set(key, (roleCounts.get(key) ?? 0) + 1);
  }

  const cast = castRows
    .map((entry) => {
      const role = entry.roleName || "Cast";
      return {
        personId: entry.personId ?? null,
        name: personName(entry),
        role,
        roleHistoryAvailable: roleHistoryAvailable(
          role,
          roleCounts.get(normalizeHistoryKey(role)) ?? 0
        ),
      };
    })
    .filter((entry) => Boolean(entry.name));

  return {
    id: row.prod.id,
    title: row.prod.title,
    season: seasonLabel({
      seasonName: row.seasonName,
      sessionLabel: row.prod.sessionLabel,
      year,
    }),
    year,
    session: row.prod.sessionLabel || "",
    status: row.prod.status || "Archived",
    posterUrl,
    photoCount: media.length,
    castCount:
      resolveProductionCastSize(
        castCounts.get(row.prod.id) ?? 0,
        row.prod.historicalCastSize
      ) ?? cast.length,
    openingNight: row.prod.openingNight || null,
    closingNight: row.prod.closingNight || null,
    venue: row.venueName || row.prod.location || "",
    cast,
    media,
  };
}

export async function getMemberActorHistoryPg(
  tenantSlug: string,
  personId: number,
  options: { limit: number; cursor: number | null; now?: Date }
): Promise<{
  personId: number;
  name: string;
  items: ActorHistoryItem[];
  nextCursor: number | null;
} | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const [person] = await db
    .select({
      id: schema.people.id,
      fullName: schema.people.fullName,
      firstName: schema.people.firstName,
      lastName: schema.people.lastName,
    })
    .from(schema.people)
    .where(
      and(eq(schema.people.organizationId, org.id), eq(schema.people.id, personId))
    )
    .limit(1);
  if (!person) return null;

  const now = options.now ?? new Date();
  const rows = await db
    .select({
      assignmentId: schema.assignments.id,
      productionId: schema.productions.id,
      title: schema.productions.title,
      status: schema.productions.status,
      openingNight: schema.productions.openingNight,
      closingNight: schema.productions.closingNight,
      sessionLabel: schema.productions.sessionLabel,
      seasonName: schema.seasons.name,
      roleName: schema.blueprintRoles.roleName,
    })
    .from(schema.assignments)
    .innerJoin(
      schema.productions,
      eq(schema.assignments.productionId, schema.productions.id)
    )
    .leftJoin(schema.seasons, eq(schema.productions.seasonId, schema.seasons.id))
    .leftJoin(schema.blueprintRoles, eq(schema.assignments.roleId, schema.blueprintRoles.id))
    .where(
      and(
        eq(schema.assignments.organizationId, org.id),
        eq(schema.assignments.personId, person.id),
        eq(schema.productions.organizationId, org.id)
      )
    );

  const items = buildActorHistoryItems(rows, now);
  const page = paginateShowHistory(
    items.map((item) => ({ ...item, id: item.assignmentId })),
    options
  );

  return {
    personId: person.id,
    name: personName(person),
    items: page.items.map(({ id: _id, ...item }) => item),
    nextCursor: page.nextCursor,
  };
}

export async function getMemberRoleHistoryPg(
  tenantSlug: string,
  showTitle: string,
  roleName: string,
  options: { limit: number; cursor: number | null; now?: Date }
): Promise<{
  title: string;
  role: string;
  items: RoleHistoryItem[];
  nextCursor: number | null;
} | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const now = options.now ?? new Date();
  const db = getDb();
  const rows = await db
    .select({
      assignmentId: schema.assignments.id,
      personId: schema.people.id,
      fullName: schema.people.fullName,
      firstName: schema.people.firstName,
      lastName: schema.people.lastName,
      productionId: schema.productions.id,
      title: schema.productions.title,
      status: schema.productions.status,
      openingNight: schema.productions.openingNight,
      closingNight: schema.productions.closingNight,
      sessionLabel: schema.productions.sessionLabel,
      seasonName: schema.seasons.name,
      roleName: schema.blueprintRoles.roleName,
    })
    .from(schema.assignments)
    .innerJoin(schema.people, eq(schema.assignments.personId, schema.people.id))
    .innerJoin(
      schema.productions,
      eq(schema.assignments.productionId, schema.productions.id)
    )
    .leftJoin(schema.seasons, eq(schema.productions.seasonId, schema.seasons.id))
    .leftJoin(schema.blueprintRoles, eq(schema.assignments.roleId, schema.blueprintRoles.id))
    .where(
      and(
        eq(schema.assignments.organizationId, org.id),
        eq(schema.productions.organizationId, org.id),
        eq(schema.people.organizationId, org.id)
      )
    );

  const built = buildRoleHistoryItems(rows, showTitle, roleName, now);
  if (!built) return null;
  const page = paginateShowHistory(
    built.items.map((item) => ({ ...item, id: item.assignmentId })),
    options
  );

  return {
    title: built.title,
    role: built.role,
    items: page.items.map(({ id: _id, ...item }) => item),
    nextCursor: page.nextCursor,
  };
}
