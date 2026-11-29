// app/lib/season-planner-helpers.ts
// Pure helper types and logic for the Season Planner (compatible with node --test).

export type SeasonTerm = "Fall" | "Winter" | "Spring" | "Summer";
export type SlotTrack = "Main Stage" | "Lite";

export const SEASON_TERMS: SeasonTerm[] = ["Fall", "Winter", "Spring", "Summer"];
export const SLOT_TRACKS: SlotTrack[] = ["Main Stage", "Lite"];

export type CatalogFilterKey =
  | "all"
  | "fits_90"
  | "lite_kids"
  | "never_produced"
  | "high_brand"
  | "vocal_easy";

export interface SeasonOption {
  id: number;
  name: string;
  status: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface CatalogShow {
  id: number;
  title: string;
  licensor: string | null;
  minimumCast: number | null;
  maximumCast: number | null;
  vocalDifficulty: number | null;
  royaltyEstimate: number | null;
  brandStrength: number | null;
  staffingTier: string | null;
  contentTags: string[];
  timesProduced: number;
  lastProducedYear: number | null;
  lastProducedSeason: string | null;
}

export interface PlannedProduction {
  id: number;
  title: string;
  seasonId: number | null;
  seasonName: string | null;
  masterShowId: number | null;
  sessionLabel: string | null;
  term: SeasonTerm;
  track: SlotTrack;
  type: string | null;
  status: string;
  venueId: number | null;
  venueName: string | null;
  openingNight: string | null;
  closingNight: string | null;
  historicalCastSize: number | null;
  licensor: string | null;
  minimumCast: number | null;
  maximumCast: number | null;
  vocalDifficulty: number | null;
  royaltyEstimate: number | null;
  brandStrength: number | null;
  lastProducedYearBeforeThis: number | null;
}

export interface RepeatShowWarning {
  productionId: number;
  title: string;
  lastProducedYear: number;
  yearsAgo: number;
}

export interface SeasonSummary {
  showCount: number;
  totalRoyalties: number;
  minCastTotal: number;
  maxCastTotal: number;
  repeatWarnings: RepeatShowWarning[];
}

export function normalizeTitleKey(title: string | null | undefined): string {
  return (title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function normalizeSeasonTerm(
  sessionLabel: string | null | undefined,
  openingNight?: string | null
): SeasonTerm {
  const label = (sessionLabel || "").toLowerCase();
  if (label.includes("fall") || label.includes("autumn")) return "Fall";
  if (label.includes("winter")) return "Winter";
  if (label.includes("spring")) return "Spring";
  if (label.includes("summer")) return "Summer";

  if (openingNight) {
    const match = openingNight.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (match) {
      const month = Number(match[2]);
      if (month >= 9 && month <= 11) return "Fall";
      if (month === 12 || month <= 2) return "Winter";
      if (month >= 3 && month <= 5) return "Spring";
      return "Summer";
    }
  }

  return "Fall";
}

export function normalizeSlotTrack(
  type: string | null | undefined,
  title?: string | null
): SlotTrack {
  const t = (type || "").toLowerCase();
  if (t.includes("lite") || t.includes("kids")) return "Lite";

  const showTitle = (title || "").toLowerCase();
  if (showTitle.includes("cyt lite") || /\bkids\b/.test(showTitle)) {
    return "Lite";
  }

  return "Main Stage";
}

export function extractYearFromText(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = value.match(/\b(19\d{2}|20\d{2})\b/);
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : null;
}

export function extractProductionYear(prod: {
  openingNight?: string | null;
  closingNight?: string | null;
  sessionLabel?: string | null;
  seasonName?: string | null;
}): number | null {
  return (
    extractYearFromText(prod.openingNight) ??
    extractYearFromText(prod.closingNight) ??
    extractYearFromText(prod.sessionLabel) ??
    extractYearFromText(prod.seasonName)
  );
}

export function extractSeasonReferenceYear(
  season: Pick<SeasonOption, "name" | "startDate" | "endDate"> | null | undefined,
  fallbackYear: number
): number {
  if (!season) return fallbackYear;
  return (
    extractYearFromText(season.startDate) ??
    extractYearFromText(season.name) ??
    extractYearFromText(season.endDate) ??
    fallbackYear
  );
}

export function computeSeasonSummary(
  productions: PlannedProduction[],
  referenceYear: number
): SeasonSummary {
  let totalRoyalties = 0;
  let minCastTotal = 0;
  let maxCastTotal = 0;
  const repeatWarnings: RepeatShowWarning[] = [];

  for (const prod of productions) {
    if (typeof prod.royaltyEstimate === "number" && Number.isFinite(prod.royaltyEstimate)) {
      totalRoyalties += prod.royaltyEstimate;
    }

    const minCast = prod.minimumCast ?? prod.historicalCastSize ?? 0;
    const maxCast = prod.maximumCast ?? prod.minimumCast ?? prod.historicalCastSize ?? 0;
    minCastTotal += minCast;
    maxCastTotal += maxCast;

    if (prod.lastProducedYearBeforeThis !== null) {
      const yearsAgo = referenceYear - prod.lastProducedYearBeforeThis;
      if (yearsAgo >= 0 && yearsAgo <= 4) {
        repeatWarnings.push({
          productionId: prod.id,
          title: prod.title,
          lastProducedYear: prod.lastProducedYearBeforeThis,
          yearsAgo,
        });
      }
    }
  }

  return {
    showCount: productions.length,
    totalRoyalties,
    minCastTotal,
    maxCastTotal,
    repeatWarnings,
  };
}

export function matchesCatalogFilter(show: CatalogShow, filter: CatalogFilterKey): boolean {
  switch (filter) {
    case "all":
      return true;
    case "fits_90":
      return (show.maximumCast ?? 0) >= 90;
    case "lite_kids": {
      const titleLower = show.title.toLowerCase();
      const tierLower = (show.staffingTier || "").toLowerCase();
      return (
        titleLower.includes("kids") ||
        titleLower.includes("lite") ||
        tierLower.includes("lite") ||
        tierLower.includes("kids") ||
        show.contentTags.some((tag) => /lite|kids/i.test(tag))
      );
    }
    case "never_produced":
      return show.timesProduced === 0;
    case "high_brand":
      return (show.brandStrength ?? 0) >= 4;
    case "vocal_easy":
      return (
        show.vocalDifficulty !== null &&
        show.vocalDifficulty > 0 &&
        show.vocalDifficulty <= 3
      );
    default:
      return true;
  }
}

export function makeSlotDroppableId(term: SeasonTerm, track: SlotTrack): string {
  return `slot:${term}:${track}`;
}

export function parseSlotDroppableId(
  droppableId: string
): { term: SeasonTerm; track: SlotTrack } | null {
  if (!droppableId.startsWith("slot:")) return null;
  const parts = droppableId.split(":");
  if (parts.length !== 3) return null;
  const term = parts[1] as SeasonTerm;
  const track = parts[2] as SlotTrack;
  if (!SEASON_TERMS.includes(term) || !SLOT_TRACKS.includes(track)) {
    return null;
  }
  return { term, track };
}

export function pickDefaultSeasonId(seasons: SeasonOption[]): number | null {
  if (seasons.length === 0) return null;
  const active = seasons.find((s) => (s.status || "").toLowerCase() === "active");
  if (active) return active.id;
  const planning = seasons.find((s) => (s.status || "").toLowerCase() === "planning");
  if (planning) return planning.id;
  return seasons[0].id;
}
