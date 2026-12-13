"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Armchair, Sparkles } from "lucide-react";
import type {
  VenueExplorerItem,
  VenueExplorerRentalRate,
  VenueExplorerSpace,
  VenueHistoricalShow,
} from "@/app/lib/db/phase3-repo";
import {
  evaluateLeaseNoticeAlerts,
  type VenueLeaseMetadata,
} from "@/app/lib/venue-lease-helpers";
import { saveVenueCostEstimatesAction } from "@/app/actions/committees";
import VenueSpacesLeaseDrawer from "@/app/components/venues/VenueSpacesLeaseDrawer";
import {
  COST_STORAGE_KEY,
  filterAndSortVenues,
  getVenueCostWithOverrides,
  groupVenuesWithVariants,
  inferMarket,
  type MarketKey,
  type SizeFilter,
  type SortMode,
  type VenueExplorerClientProps,
} from "./explorer/helpers";
import { LeaseAlertsBanner } from "./explorer/LeaseAlertsBanner";
import { MarketAnalyzerBar } from "./explorer/MarketAnalyzerBar";
import { VenueFiltersBar } from "./explorer/VenueFiltersBar";
import { VenueCard } from "./explorer/VenueCard";
import { VenueInspectorModal } from "./explorer/VenueInspectorModal";
import { ShowHealthModal } from "./explorer/ShowHealthModal";

export default function VenueExplorerClient({
  tenant,
  venues: initialVenues,
  marketSummary,
  householdZipCounts = [],
  initialCostEstimates = {},
  initialVenueLeases = {},
}: VenueExplorerClientProps) {
  const [venues, setVenues] = useState<VenueExplorerItem[]>(initialVenues);
  const [venueLeases, setVenueLeases] =
    useState<Record<number, VenueLeaseMetadata>>(initialVenueLeases);
  const [leaseDrawer, setLeaseDrawer] = useState<{
    venueId: number;
    tab: "spaces" | "rates" | "lease";
  } | null>(null);
  const [search, setSearch] = useState("");
  const [sizeFilter, setSizeFilter] = useState<SizeFilter>("all");
  const [marketFilter, setMarketFilter] = useState<MarketKey | "All">("All");
  const [sortMode, setSortMode] = useState<SortMode>("charts");
  const [showRetired, setShowRetired] = useState(false);
  const [selectedVariantByBase, setSelectedVariantByBase] = useState<Record<number, number>>({});
  const [prospectiveZip, setProspectiveZip] = useState("");

  // Season scheduling revenue simulator controls
  const [ticketPrice, setTicketPrice] = useState(15);
  const [performancesPerRun, setPerformancesPerRun] = useState(6);
  const [fillPercent, setFillPercent] = useState(75);

  // Per-venue customizable cost estimates persisted to Neon + localStorage cache
  const [customCosts, setCustomCosts] = useState<Record<number, number>>(() => {
    if (Object.keys(initialCostEstimates).length > 0) return initialCostEstimates;
    if (typeof window === "undefined") return {};
    try {
      const saved = localStorage.getItem(`${COST_STORAGE_KEY}_${tenant}`);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const costSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectedVenue, setSelectedVenue] = useState<VenueExplorerItem | null>(null);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [selectedShow, setSelectedShow] = useState<{
    show: VenueHistoricalShow;
    venue: VenueExplorerItem;
  } | null>(null);

  const leaseAlerts = useMemo(
    () => evaluateLeaseNoticeAlerts(venues, venueLeases),
    [venues, venueLeases]
  );

  const drawerVenue = useMemo(
    () => (leaseDrawer ? venues.find((v) => v.id === leaseDrawer.venueId) || null : null),
    [leaseDrawer, venues]
  );

  const handleVenueSpacesChange = (venueId: number, spaces: VenueExplorerSpace[]) => {
    setVenues((prev) => prev.map((v) => (v.id === venueId ? { ...v, spaces } : v)));
    setSelectedVenue((prev) => (prev && prev.id === venueId ? { ...prev, spaces } : prev));
  };

  const handleVenueRatesChange = (venueId: number, rentalRates: VenueExplorerRentalRate[]) => {
    setVenues((prev) => prev.map((v) => (v.id === venueId ? { ...v, rentalRates } : v)));
    setSelectedVenue((prev) => (prev && prev.id === venueId ? { ...prev, rentalRates } : prev));
  };

  const handleVenueLeaseChange = (venueId: number, lease: VenueLeaseMetadata) => {
    setVenueLeases((prev) => ({ ...prev, [venueId]: lease }));
  };

  const updateVenueCost = (venueId: number, value: number) => {
    const clean = Math.max(0, Math.round(value || 0));
    setCustomCosts((prev) => {
      const next = { ...prev, [venueId]: clean };
      try {
        localStorage.setItem(`${COST_STORAGE_KEY}_${tenant}`, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (costSaveTimerRef.current) clearTimeout(costSaveTimerRef.current);
      costSaveTimerRef.current = setTimeout(() => {
        void saveVenueCostEstimatesAction(tenant, next);
      }, 600);
      return next;
    });
  };

  const { groupedVenues, retiredCount } = useMemo(
    () => groupVenuesWithVariants(venues),
    [venues]
  );

  const visibleVenues = useMemo(
    () =>
      filterAndSortVenues(groupedVenues, {
        search,
        showRetired,
        sizeFilter,
        marketFilter,
        sortMode,
        customCosts,
      }),
    [groupedVenues, search, showRetired, sizeFilter, marketFilter, sortMode, customCosts]
  );

  const stats = useMemo(() => {
    const withCharts = venues.filter((v) => v.seatCount > 0);
    const totalMappedSeats = withCharts.reduce((acc, v) => acc + v.seatCount, 0);
    return {
      totalVenues: venues.length,
      withCharts: withCharts.length,
      totalMappedSeats,
    };
  }, [venues]);

  const marketCounts = useMemo(() => {
    const counts: Record<MarketKey, number> = {
      Fredericksburg: 0,
      Spotsylvania: 0,
      Stafford: 0,
      "King George": 0,
      Other: 0,
    };
    for (const v of venues) {
      if (/\(old--do not use\)|^location tbd$/i.test(v.name.trim())) continue;
      counts[inferMarket(v)]++;
    }
    return counts;
  }, [venues]);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20">
      {/* HEADER */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-[10px] font-black uppercase tracking-widest text-blue-300 mb-2">
            <Sparkles size={12} /> Season Venue &amp; Seating Planner
          </div>
          <h1 className="text-3xl sm:text-4xl font-black uppercase italic tracking-tighter text-white">
            Venues &amp; Seating Charts
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1 max-w-2xl">
            Compare auditorium seating charts, capacities, sub-market proximity, and estimated rental
            economics while scheduling next year&apos;s season.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3.5 py-2 rounded-2xl bg-zinc-900 border border-white/10 text-xs">
            <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px] block">
              Mapped Charts
            </span>
            <span className="text-white font-black text-base">
              {stats.withCharts}{" "}
              <span className="text-xs text-zinc-400 font-semibold">
                ({stats.totalMappedSeats.toLocaleString()} seats)
              </span>
            </span>
          </div>
          <Link
            href="/box-office"
            className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider transition-colors shadow-lg"
          >
            <Armchair size={15} /> Edit Seat Maps
          </Link>
        </div>
      </div>

      <LeaseAlertsBanner
        leaseAlerts={leaseAlerts}
        onOpenLeaseDrawer={(venueId) => setLeaseDrawer({ venueId, tab: "lease" })}
      />

      <MarketAnalyzerBar
        ticketPrice={ticketPrice}
        onTicketPriceChange={setTicketPrice}
        performancesPerRun={performancesPerRun}
        onPerformancesPerRunChange={setPerformancesPerRun}
        fillPercent={fillPercent}
        onFillPercentChange={setFillPercent}
        prospectiveZip={prospectiveZip}
        onProspectiveZipChange={setProspectiveZip}
        householdZipCounts={householdZipCounts}
        marketSummary={marketSummary}
      />

      <VenueFiltersBar
        withChartsCount={stats.withCharts}
        sizeFilter={sizeFilter}
        onSizeFilterChange={setSizeFilter}
        search={search}
        onSearchChange={setSearch}
        sortMode={sortMode}
        onSortModeChange={setSortMode}
        marketFilter={marketFilter}
        onMarketFilterChange={setMarketFilter}
        marketCounts={marketCounts}
        retiredCount={retiredCount}
        showRetired={showRetired}
        onToggleShowRetired={() => setShowRetired((prev) => !prev)}
      />

      {/* VENUE CARDS GRID */}
      {visibleVenues.length === 0 ? (
        <div className="bg-zinc-900/50 border border-dashed border-white/10 rounded-3xl p-12 text-center text-sm text-zinc-500">
          No venues match those filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {visibleVenues.map((entry) => (
            <VenueCard
              key={entry.primary.id}
              entry={entry}
              selectedVariantId={selectedVariantByBase[entry.primary.id]}
              estCost={getVenueCostWithOverrides(entry.primary, customCosts)}
              ticketPrice={ticketPrice}
              performancesPerRun={performancesPerRun}
              fillPercent={fillPercent}
              venueLease={venueLeases[selectedVariantByBase[entry.primary.id] ?? entry.primary.id]}
              onSelectVariant={(primaryId, variantId) =>
                setSelectedVariantByBase((prev) => ({ ...prev, [primaryId]: variantId }))
              }
              onSelectVenue={(venue) => {
                setSelectedVenue(venue);
                setActiveSection(null);
              }}
              onOpenLeaseDrawer={(venueId) => setLeaseDrawer({ venueId, tab: "spaces" })}
            />
          ))}
        </div>
      )}

      {selectedVenue && (
        <VenueInspectorModal
          venue={selectedVenue}
          activeSection={activeSection}
          onActiveSectionChange={setActiveSection}
          estCost={getVenueCostWithOverrides(selectedVenue, customCosts)}
          onUpdateVenueCost={updateVenueCost}
          ticketPrice={ticketPrice}
          performancesPerRun={performancesPerRun}
          fillPercent={fillPercent}
          onSelectShow={(show, venue) => setSelectedShow({ show, venue })}
          onOpenLeaseDrawer={(venueId) => setLeaseDrawer({ venueId, tab: "spaces" })}
          onClose={() => setSelectedVenue(null)}
        />
      )}

      {selectedShow && (
        <ShowHealthModal
          show={selectedShow.show}
          venue={selectedShow.venue}
          onClose={() => setSelectedShow(null)}
          onNavigateToProduction={() => {
            setSelectedShow(null);
            setSelectedVenue(null);
          }}
        />
      )}

      {drawerVenue && leaseDrawer && (
        <VenueSpacesLeaseDrawer
          key={`${drawerVenue.id}-${leaseDrawer.tab}`}
          tenant={tenant}
          venue={drawerVenue}
          initialTab={leaseDrawer.tab}
          lease={venueLeases[drawerVenue.id] || {}}
          onClose={() => setLeaseDrawer(null)}
          onSpacesChange={handleVenueSpacesChange}
          onRatesChange={handleVenueRatesChange}
          onLeaseChange={handleVenueLeaseChange}
        />
      )}
    </div>
  );
}
