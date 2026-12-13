import type {
  ShowHealthGrade,
  VenueExplorerItem,
} from "@/app/lib/db/phase3-repo";
import type {
  HouseholdZipCount,
  MarketCentroidSummary,
  MarketFitTier,
} from "@/app/lib/venue-market-distance";
import type { VenueLeaseMetadata } from "@/app/lib/venue-lease-helpers";

export interface VenueExplorerClientProps {
  tenant: string;
  venues: VenueExplorerItem[];
  marketSummary?: MarketCentroidSummary;
  householdZipCounts?: HouseholdZipCount[];
  initialCostEstimates?: Record<number, number>;
  initialVenueLeases?: Record<number, VenueLeaseMetadata>;
}

export type MarketKey =
  | "Fredericksburg"
  | "Spotsylvania"
  | "Stafford"
  | "King George"
  | "Other";

export type SizeFilter = "all" | "with_chart" | "mainstage" | "midsize" | "intimate";
export type SortMode = "charts" | "market_fit" | "shows" | "cap_desc" | "cap_asc" | "cost_asc" | "name";

export interface GroupedVenueEntry {
  primary: VenueExplorerItem;
  variants: { label: string; venue: VenueExplorerItem }[];
}

export const COST_STORAGE_KEY = "ob_venue_cost_estimates_v1";

export const FIT_TIER_STYLES: Record<MarketFitTier, string> = {
  "Core Market": "bg-emerald-500/15 border-emerald-400/35 text-emerald-300",
  "Good Access": "bg-blue-500/15 border-blue-400/35 text-blue-300",
  "Split Market": "bg-amber-500/15 border-amber-400/35 text-amber-300",
  "High Friction": "bg-red-500/15 border-red-400/35 text-red-300",
};

export const HEALTH_STYLES: Record<ShowHealthGrade, string> = {
  Strong: "bg-emerald-500/15 border-emerald-400/35 text-emerald-300",
  Healthy: "bg-blue-500/15 border-blue-400/35 text-blue-300",
  Soft: "bg-amber-500/15 border-amber-400/35 text-amber-300",
  Upcoming: "bg-purple-500/15 border-purple-400/35 text-purple-300",
  "No Data": "bg-zinc-800 border-white/10 text-zinc-400",
};

export const MARKET_STYLES: Record<MarketKey, { badge: string; dot: string }> = {
  Fredericksburg: {
    badge: "bg-blue-500/15 border-blue-400/30 text-blue-300",
    dot: "bg-blue-400",
  },
  Spotsylvania: {
    badge: "bg-emerald-500/15 border-emerald-400/30 text-emerald-300",
    dot: "bg-emerald-400",
  },
  Stafford: {
    badge: "bg-purple-500/15 border-purple-400/30 text-purple-300",
    dot: "bg-purple-400",
  },
  "King George": {
    badge: "bg-amber-500/15 border-amber-400/30 text-amber-300",
    dot: "bg-amber-400",
  },
  Other: {
    badge: "bg-zinc-800 border-white/10 text-zinc-400",
    dot: "bg-zinc-500",
  },
};

export function formatDateRange(start: string | null, end: string | null): string | null {
  if (!start && !end) return null;
  const fmt = (raw: string) => {
    const parsed = new Date(`${raw.slice(0, 10)}T12:00:00`);
    if (Number.isNaN(parsed.getTime())) return raw;
    return parsed.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };
  if (start && end && start !== end) return `${fmt(start)} – ${fmt(end)}`;
  return fmt(start || end || "");
}

export function inferMarket(venue: VenueExplorerItem): MarketKey {
  const hay = `${venue.name} ${venue.address || ""}`.toLowerCase();
  if (hay.includes("king george") || hay.includes("22485")) return "King George";
  if (hay.includes("spotsylvania") || hay.includes("22551") || hay.includes("22553"))
    return "Spotsylvania";
  if (
    hay.includes("north stafford") ||
    hay.includes("stafford, va") ||
    hay.includes("22554") ||
    hay.includes("garrisonville") ||
    hay.includes("hartwood") ||
    hay.includes("rockhill") ||
    hay.includes("south stafford")
  )
    return "Stafford";
  if (
    hay.includes("fredericksburg") ||
    hay.includes("22401") ||
    hay.includes("22407") ||
    hay.includes("22408") ||
    hay.includes("chancellor") ||
    hay.includes("river club") ||
    hay.includes("kingdom baptist") ||
    hay.includes("hope presbyterian") ||
    hay.includes("cyt")
  )
    return "Fredericksburg";
  return "Other";
}

export function isHqVenue(name: string): boolean {
  return name.toLowerCase().includes("kingdom baptist");
}

export function isRetiredVenue(name: string): boolean {
  const n = name.trim().toLowerCase();
  return (
    n.includes("old--do not use") ||
    n === "location tbd" ||
    n.includes("cyt warehouse") ||
    n.includes("cyt studio") ||
    n.startsWith("cyt theater") ||
    n === "cyt online"
  );
}

/** Detect layout permutations (e.g. "Spotsylvania High School-(No orchestra)") and extract base venue name + variant label. */
export function parseVenueVariant(name: string): { baseName: string; variantLabel: string | null } {
  const m = name.match(/^(.+?)\s*[-–]?\s*\(([^)]+)\)\s*$/);
  if (!m) return { baseName: name.trim(), variantLabel: null };
  const base = m[1].replace(/[-–]+$/, "").trim();
  const variant = m[2].trim();
  if (/old--do not use/i.test(variant)) return { baseName: name.trim(), variantLabel: null };
  return { baseName: base, variantLabel: variant };
}

export function defaultEstimatedCost(venue: VenueExplorerItem): number {
  const n = venue.name.toLowerCase();
  const cap = venue.seatCount || venue.seatingCapacity || 0;
  if (isHqVenue(n) || n.includes("online") || n.includes("tbd")) return 0;
  if (n.includes("cyt theater") || n.includes("cyt studio") || n.includes("cyt warehouse"))
    return 1200;
  if (n.includes("high school") || n.includes("middle school")) {
    return cap >= 800 ? 6000 : 4800;
  }
  if (n.includes("academy")) return 3800;
  if (n.includes("church") || n.includes("worship") || n.includes("fellowship")) {
    if (cap >= 600) return 3200;
    if (cap >= 300) return 2200;
    return 1200;
  }
  if (cap >= 600) return 5000;
  if (cap >= 250) return 2800;
  return 1500;
}

export function getVenueCostWithOverrides(
  venue: VenueExplorerItem,
  customCosts: Record<number, number>
): number {
  return customCosts[venue.id] !== undefined
    ? customCosts[venue.id]
    : defaultEstimatedCost(venue);
}

export function groupVenuesWithVariants(venues: VenueExplorerItem[]): {
  groupedVenues: GroupedVenueEntry[];
  retiredCount: number;
} {
  const byBase = new Map<string, GroupedVenueEntry>();
  let retired = 0;

  for (const v of venues) {
    if (isRetiredVenue(v.name)) retired++;
    const parsed = parseVenueVariant(v.name);
    if (!parsed.variantLabel) {
      const key = parsed.baseName.toLowerCase();
      if (!byBase.has(key)) {
        byBase.set(key, {
          primary: v,
          variants: [{ label: "Standard", venue: v }],
        });
      }
    }
  }

  const standalone: GroupedVenueEntry[] = [];
  for (const v of venues) {
    const parsed = parseVenueVariant(v.name);
    if (!parsed.variantLabel) continue;
    const key = parsed.baseName.toLowerCase();
    const parent = byBase.get(key);
    if (parent) {
      parent.variants.push({ label: parsed.variantLabel, venue: v });
    } else {
      standalone.push({ primary: v, variants: [{ label: "Standard", venue: v }] });
    }
  }

  return {
    groupedVenues: [...Array.from(byBase.values()), ...standalone],
    retiredCount: retired,
  };
}

export function filterAndSortVenues(
  groupedVenues: GroupedVenueEntry[],
  opts: {
    search: string;
    showRetired: boolean;
    sizeFilter: SizeFilter;
    marketFilter: MarketKey | "All";
    sortMode: SortMode;
    customCosts: Record<number, number>;
  }
): GroupedVenueEntry[] {
  const { search, showRetired, sizeFilter, marketFilter, sortMode, customCosts } = opts;
  const q = search.trim().toLowerCase();

  return groupedVenues
    .filter(({ primary: v }) => {
      if (!q && !showRetired && isRetiredVenue(v.name)) {
        return false;
      }
      if (q) {
        const hay = `${v.name} ${v.address || ""} ${inferMarket(v)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const cap = v.seatCount || v.seatingCapacity || 0;
      if (sizeFilter === "with_chart" && v.seatCount === 0) return false;
      if (sizeFilter === "mainstage" && cap < 400) return false;
      if (sizeFilter === "midsize" && (cap < 150 || cap >= 400)) return false;
      if (sizeFilter === "intimate" && (cap === 0 || cap >= 150)) return false;
      if (marketFilter !== "All" && inferMarket(v) !== marketFilter) return false;
      return true;
    })
    .sort((aEntry, bEntry) => {
      const a = aEntry.primary;
      const b = bEntry.primary;
      const capA = a.seatCount || a.seatingCapacity || 0;
      const capB = b.seatCount || b.seatingCapacity || 0;
      if (sortMode === "charts") {
        if ((b.seatCount > 0 ? 1 : 0) !== (a.seatCount > 0 ? 1 : 0)) {
          return b.seatCount > 0 ? 1 : -1;
        }
        if (b.showCount !== a.showCount) return b.showCount - a.showCount;
        return capB - capA;
      }
      if (sortMode === "market_fit") {
        const aHas = a.marketProximity?.hasCoordinates ? 1 : 0;
        const bHas = b.marketProximity?.hasCoordinates ? 1 : 0;
        if (bHas !== aHas) return bHas - aHas;
        if (aHas && bHas) {
          if (a.marketProximity.avgDriveMinutes !== b.marketProximity.avgDriveMinutes) {
            return a.marketProximity.avgDriveMinutes - b.marketProximity.avgDriveMinutes;
          }
        }
        return capB - capA;
      }
      if (sortMode === "shows") {
        if (b.showCount !== a.showCount) return b.showCount - a.showCount;
        return capB - capA;
      }
      if (sortMode === "cap_desc") return capB - capA;
      if (sortMode === "cap_asc") return capA - capB;
      if (sortMode === "cost_asc") {
        return (
          getVenueCostWithOverrides(a, customCosts) -
          getVenueCostWithOverrides(b, customCosts)
        );
      }
      return a.name.localeCompare(b.name);
    });
}
