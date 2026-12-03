// app/lib/db/season-planner-repo.ts
// PostgreSQL repository for the Multi-Show Season Planner.

import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg } from "./core-repo";
import { resolveProductionCastSize } from "@/app/lib/cast-size";
import { getDistinctCastCountsByProductionPg } from "./cast-size-repo";
import {
  extractProductionYear,
  normalizeSeasonTerm,
  normalizeSlotTrack,
  normalizeTitleKey,
  type CatalogShow,
  type PlannedProduction,
  type SeasonOption,
  type SeasonTerm,
  type SlotTrack,
} from "@/app/lib/season-planner-helpers";
import { normalizeProductionTitle, normalizeSessionLabel } from "@/app/lib/text-hygiene";

export interface SeasonPlannerBootstrapData {
  seasons: SeasonOption[];
  catalog: CatalogShow[];
  productions: PlannedProduction[];
  currentYear: number;
}

function isHistoricalStatus(status: string | null | undefined): boolean {
  const s = (status || "").trim().toLowerCase();
  return s !== "planning" && s !== "draft" && s !== "cancelled" && s !== "canceled";
}

export async function getSeasonPlannerDataPg(
  tenant: string
): Promise<SeasonPlannerBootstrapData> {
  const currentYear = new Date().getFullYear();
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) {
    return { seasons: [], catalog: [], productions: [], currentYear };
  }

  const db = getDb();

  const [seasonRows, masterShowRows, productionRows, castCounts] = await Promise.all([
    db
      .select()
      .from(schema.seasons)
      .where(eq(schema.seasons.organizationId, org.id))
      .orderBy(desc(schema.seasons.startDate), desc(schema.seasons.id)),
    db
      .select()
      .from(schema.masterShows)
      .where(eq(schema.masterShows.organizationId, org.id))
      .orderBy(asc(schema.masterShows.title)),
    db
      .select({
        prod: schema.productions,
        venueName: schema.venues.name,
        seasonName: schema.seasons.name,
      })
      .from(schema.productions)
      .leftJoin(schema.venues, eq(schema.productions.venueId, schema.venues.id))
      .leftJoin(schema.seasons, eq(schema.productions.seasonId, schema.seasons.id))
      .where(eq(schema.productions.organizationId, org.id))
      .orderBy(desc(schema.productions.id)),
    getDistinctCastCountsByProductionPg(org.id),
  ]);

  const masterById = new Map<number, typeof schema.masterShows.$inferSelect>();
  const masterByTitle = new Map<string, typeof schema.masterShows.$inferSelect>();
  for (const ms of masterShowRows) {
    masterById.set(ms.id, ms);
    const key = normalizeTitleKey(ms.title);
    if (key && !masterByTitle.has(key)) {
      masterByTitle.set(key, ms);
    }
  }

  // Build historical stats for each master show across non-Planning productions.
  type HistoryRecord = {
    productionId: number;
    year: number | null;
    seasonName: string | null;
  };
  const historyByMasterId = new Map<number, HistoryRecord[]>();
  const historyByTitleKey = new Map<string, HistoryRecord[]>();

  for (const row of productionRows) {
    if (!isHistoricalStatus(row.prod.status)) continue;
    const year = extractProductionYear({
      openingNight: row.prod.openingNight,
      closingNight: row.prod.closingNight,
      sessionLabel: row.prod.sessionLabel,
      seasonName: row.seasonName,
    });
    const rec: HistoryRecord = {
      productionId: row.prod.id,
      year,
      seasonName: row.seasonName || row.prod.sessionLabel || null,
    };

    const matchedMaster =
      (row.prod.masterShowId ? masterById.get(row.prod.masterShowId) : undefined) ??
      masterByTitle.get(normalizeTitleKey(row.prod.title));

    if (matchedMaster) {
      const list = historyByMasterId.get(matchedMaster.id) || [];
      list.push(rec);
      historyByMasterId.set(matchedMaster.id, list);
    }

    const titleKey = normalizeTitleKey(row.prod.title);
    if (titleKey) {
      const list = historyByTitleKey.get(titleKey) || [];
      list.push(rec);
      historyByTitleKey.set(titleKey, list);
    }
  }

  const catalog: CatalogShow[] = masterShowRows.map((ms) => {
    const history = historyByMasterId.get(ms.id) || [];
    let lastYear: number | null = null;
    let lastSeason: string | null = null;

    for (const h of history) {
      if (h.year !== null && (lastYear === null || h.year > lastYear)) {
        lastYear = h.year;
        lastSeason = h.seasonName;
      } else if (lastYear === null && !lastSeason && h.seasonName) {
        lastSeason = h.seasonName;
      }
    }

    return {
      id: ms.id,
      title: ms.title,
      licensor: ms.licensor ?? null,
      minimumCast: ms.minimumCast ?? null,
      maximumCast: ms.maximumCast ?? null,
      vocalDifficulty: ms.vocalDifficulty ?? null,
      royaltyEstimate: ms.royaltyEstimate ?? null,
      brandStrength: ms.brandStrength ?? null,
      staffingTier: ms.staffingTier ?? null,
      contentTags: Array.isArray(ms.contentTags) ? ms.contentTags : [],
      timesProduced: history.length,
      lastProducedYear: lastYear,
      lastProducedSeason: lastSeason,
    };
  });

  const productions: PlannedProduction[] = productionRows.map((row) => {
    const { prod, venueName, seasonName } = row;
    const matchedMaster =
      (prod.masterShowId ? masterById.get(prod.masterShowId) : undefined) ??
      masterByTitle.get(normalizeTitleKey(prod.title));

    const historyPool = matchedMaster
      ? historyByMasterId.get(matchedMaster.id) || []
      : historyByTitleKey.get(normalizeTitleKey(prod.title)) || [];

    let lastProducedYearBeforeThis: number | null = null;
    for (const h of historyPool) {
      if (h.productionId === prod.id) continue;
      if (
        h.year !== null &&
        (lastProducedYearBeforeThis === null || h.year > lastProducedYearBeforeThis)
      ) {
        lastProducedYearBeforeThis = h.year;
      }
    }

    return {
      id: prod.id,
      title: prod.title,
      seasonId: prod.seasonId ?? null,
      seasonName: seasonName ?? null,
      masterShowId: prod.masterShowId ?? matchedMaster?.id ?? null,
      sessionLabel: prod.sessionLabel ?? null,
      term: normalizeSeasonTerm(prod.sessionLabel, prod.openingNight),
      track: normalizeSlotTrack(prod.type, prod.title),
      type: prod.type ?? null,
      status: prod.status || "Planning",
      venueId: prod.venueId ?? null,
      venueName: venueName ?? prod.location ?? null,
      openingNight: prod.openingNight ?? null,
      closingNight: prod.closingNight ?? null,
      // Distinct assigned people when a roster exists; otherwise the stored
      // historical figure for productions that were never imported with cast.
      historicalCastSize: resolveProductionCastSize(
        castCounts.get(prod.id) ?? 0,
        prod.historicalCastSize
      ),
      licensor: matchedMaster?.licensor ?? null,
      minimumCast: matchedMaster?.minimumCast ?? null,
      maximumCast: matchedMaster?.maximumCast ?? null,
      vocalDifficulty: matchedMaster?.vocalDifficulty ?? null,
      royaltyEstimate: matchedMaster?.royaltyEstimate ?? null,
      brandStrength: matchedMaster?.brandStrength ?? null,
      lastProducedYearBeforeThis,
    };
  });

  const seasons: SeasonOption[] = seasonRows.map((s) => ({
    id: s.id,
    name: s.name,
    status: s.status ?? null,
    startDate: s.startDate ?? null,
    endDate: s.endDate ?? null,
  }));

  return {
    seasons,
    catalog,
    productions,
    currentYear,
  };
}

export async function assignShowToSeasonSlotPg(
  tenant: string,
  input: {
    seasonId: number;
    masterShowId: number;
    term: SeasonTerm;
    track: SlotTrack;
  }
): Promise<PlannedProduction> {
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) {
    throw new Error("Organization not found.");
  }

  const db = getDb();

  const [[season], [masterShow]] = await Promise.all([
    db
      .select()
      .from(schema.seasons)
      .where(
        and(eq(schema.seasons.organizationId, org.id), eq(schema.seasons.id, input.seasonId))
      )
      .limit(1),
    db
      .select()
      .from(schema.masterShows)
      .where(
        and(
          eq(schema.masterShows.organizationId, org.id),
          eq(schema.masterShows.id, input.masterShowId)
        )
      )
      .limit(1),
  ]);

  if (!season) {
    throw new Error("Selected season not found.");
  }
  if (!masterShow) {
    throw new Error("Catalog show not found.");
  }

  const [inserted] = await db
    .insert(schema.productions)
    .values({
      organizationId: org.id,
      masterShowId: masterShow.id,
      seasonId: season.id,
      title: normalizeProductionTitle(masterShow.title),
      sessionLabel: normalizeSessionLabel(input.term) ?? input.term,
      type: input.track,
      status: "Planning",
    })
    .returning();

  // Compute lastProducedYearBeforeThis from existing non-planning productions.
  const priorProds = await db
    .select({
      id: schema.productions.id,
      status: schema.productions.status,
      openingNight: schema.productions.openingNight,
      closingNight: schema.productions.closingNight,
      sessionLabel: schema.productions.sessionLabel,
      seasonName: schema.seasons.name,
    })
    .from(schema.productions)
    .leftJoin(schema.seasons, eq(schema.productions.seasonId, schema.seasons.id))
    .where(
      and(
        eq(schema.productions.organizationId, org.id),
        eq(schema.productions.masterShowId, masterShow.id)
      )
    );

  let lastProducedYearBeforeThis: number | null = null;
  for (const p of priorProds) {
    if (p.id === inserted.id || !isHistoricalStatus(p.status)) continue;
    const year = extractProductionYear({
      openingNight: p.openingNight,
      closingNight: p.closingNight,
      sessionLabel: p.sessionLabel,
      seasonName: p.seasonName,
    });
    if (year !== null && (lastProducedYearBeforeThis === null || year > lastProducedYearBeforeThis)) {
      lastProducedYearBeforeThis = year;
    }
  }

  return {
    id: inserted.id,
    title: inserted.title,
    seasonId: inserted.seasonId ?? season.id,
    seasonName: season.name,
    masterShowId: masterShow.id,
    sessionLabel: inserted.sessionLabel ?? input.term,
    term: input.term,
    track: input.track,
    type: inserted.type ?? input.track,
    status: inserted.status || "Planning",
    venueId: inserted.venueId ?? null,
    venueName: inserted.location ?? null,
    openingNight: inserted.openingNight ?? null,
    closingNight: inserted.closingNight ?? null,
    historicalCastSize: inserted.historicalCastSize ?? null,
    licensor: masterShow.licensor ?? null,
    minimumCast: masterShow.minimumCast ?? null,
    maximumCast: masterShow.maximumCast ?? null,
    vocalDifficulty: masterShow.vocalDifficulty ?? null,
    royaltyEstimate: masterShow.royaltyEstimate ?? null,
    brandStrength: masterShow.brandStrength ?? null,
    lastProducedYearBeforeThis,
  };
}

export async function removePlannedShowPg(
  tenant: string,
  productionId: number
): Promise<{ deletedId: number }> {
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) {
    throw new Error("Organization not found.");
  }

  const db = getDb();
  const [existing] = await db
    .select({
      id: schema.productions.id,
      status: schema.productions.status,
    })
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, org.id),
        eq(schema.productions.id, productionId)
      )
    )
    .limit(1);

  if (!existing) {
    throw new Error("Planned production not found.");
  }

  if ((existing.status || "").trim().toLowerCase() !== "planning") {
    throw new Error("Only Planning draft productions can be removed from the Season Planner.");
  }

  await db
    .delete(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, org.id),
        eq(schema.productions.id, productionId)
      )
    );

  return { deletedId: productionId };
}

export async function createPlanningSeasonPg(
  tenant: string,
  input: {
    name: string;
    startDate?: string | null;
    endDate?: string | null;
  }
): Promise<SeasonOption> {
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) {
    throw new Error("Organization not found.");
  }

  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error("Season name is required.");
  }

  const db = getDb();
  const [inserted] = await db
    .insert(schema.seasons)
    .values({
      organizationId: org.id,
      name: cleanName,
      startDate: input.startDate?.trim() || null,
      endDate: input.endDate?.trim() || null,
      status: "Planning",
    })
    .returning();

  return {
    id: inserted.id,
    name: inserted.name,
    status: inserted.status ?? "Planning",
    startDate: inserted.startDate ?? null,
    endDate: inserted.endDate ?? null,
  };
}
