"use client";

import React from "react";
import { MapPin, Search, SlidersHorizontal } from "lucide-react";
import {
  MARKET_STYLES,
  type MarketKey,
  type SizeFilter,
  type SortMode,
} from "./helpers";

interface VenueFiltersBarProps {
  withChartsCount: number;
  sizeFilter: SizeFilter;
  onSizeFilterChange: (filter: SizeFilter) => void;
  search: string;
  onSearchChange: (value: string) => void;
  sortMode: SortMode;
  onSortModeChange: (mode: SortMode) => void;
  marketFilter: MarketKey | "All";
  onMarketFilterChange: (market: MarketKey | "All") => void;
  marketCounts: Record<MarketKey, number>;
  retiredCount: number;
  showRetired: boolean;
  onToggleShowRetired: () => void;
}

export function VenueFiltersBar({
  withChartsCount,
  sizeFilter,
  onSizeFilterChange,
  search,
  onSearchChange,
  sortMode,
  onSortModeChange,
  marketFilter,
  onMarketFilterChange,
  marketCounts,
  retiredCount,
  showRetired,
  onToggleShowRetired,
}: VenueFiltersBarProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Size / Chart Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "All Venues"],
              ["with_chart", `Seating Charts (${withChartsCount})`],
              ["mainstage", "Mainstage (400+)"],
              ["midsize", "Mid-Size (150–399)"],
              ["intimate", "Intimate / Lite (<150)"],
            ] as [SizeFilter, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onSizeFilterChange(key)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all border ${
                sizeFilter === key
                  ? "bg-white text-zinc-950 border-white shadow"
                  : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white hover:border-white/20"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search + Sort */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              aria-label="Search venue or city"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search venue or city..."
              className="w-full bg-zinc-900 border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex items-center gap-1.5 bg-zinc-900 border border-white/10 rounded-xl px-2.5 py-1.5">
            <SlidersHorizontal size={12} className="text-zinc-500" />
            <select
              aria-label="Sort venues"
              value={sortMode}
              onChange={(e) => onSortModeChange(e.target.value as SortMode)}
              className="bg-transparent text-xs font-bold text-zinc-200 outline-none"
            >
              <option value="charts">Seating Charts First</option>
              <option value="market_fit">Closest to Families</option>
              <option value="shows">Most Shows Hosted</option>
              <option value="cap_desc">Capacity: High → Low</option>
              <option value="cap_asc">Capacity: Low → High</option>
              <option value="cost_asc">Est. Cost: Low → High</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Sub-Market Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mr-1 flex items-center gap-1">
          <MapPin size={11} /> Market:
        </span>
        {(["All", "Fredericksburg", "Spotsylvania", "Stafford", "King George", "Other"] as const).map(
          (mkt) => {
            const isSelected = marketFilter === mkt;
            const style = mkt === "All" ? null : MARKET_STYLES[mkt];
            return (
              <button
                key={mkt}
                type="button"
                onClick={() => onMarketFilterChange(mkt)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                  isSelected
                    ? "bg-blue-500/20 border-blue-400/50 text-white"
                    : "bg-zinc-900/60 border-white/5 text-zinc-400 hover:text-zinc-200 hover:border-white/15"
                }`}
              >
                {style && <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />}
                <span>{mkt}</span>
                {mkt !== "All" && (
                  <span className="text-[10px] text-zinc-500">{marketCounts[mkt]}</span>
                )}
              </button>
            );
          }
        )}
        {retiredCount > 0 && (
          <button
            type="button"
            onClick={onToggleShowRetired}
            className={`ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
              showRetired
                ? "bg-amber-500/15 border-amber-400/40 text-amber-300"
                : "bg-zinc-900/60 border-white/5 text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {showRetired ? "Hiding" : "Show"} Retired Venues ({retiredCount})
          </button>
        )}
      </div>
    </div>
  );
}
