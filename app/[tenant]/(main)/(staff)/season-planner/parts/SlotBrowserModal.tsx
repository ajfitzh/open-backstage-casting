"use client";

import React from "react";
import { Mic2, Search, Star, Users, X } from "lucide-react";
import type {
  CatalogFilterKey,
  CatalogShow,
  SeasonTerm,
  SlotTrack,
} from "@/app/lib/season-planner-helpers";
import {
  FILTER_PILLS,
  formatCastRange,
  formatCurrency,
  hasValidScore,
} from "./plannerUtils";

interface SlotBrowserModalProps {
  target: { term: SeasonTerm; track: SlotTrack };
  onClose: () => void;
  filteredCatalog: CatalogShow[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeFilter: CatalogFilterKey;
  onFilterChange: (f: CatalogFilterKey) => void;
  onSelectShow: (show: CatalogShow) => void;
}

export default function SlotBrowserModal({
  target,
  onClose,
  filteredCatalog,
  searchQuery,
  onSearchChange,
  activeFilter,
  onFilterChange,
  onSelectShow,
}: SlotBrowserModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88vh] rounded-t-2xl sm:rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-emerald-400">
              Assign to Slot
            </p>
            <h3 className="text-sm font-bold text-white truncate">
              {target.term} • {target.track}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
            aria-label="Close show browser"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 border-b border-zinc-800 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search show to assign..."
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 pl-9 pr-8 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/60"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {FILTER_PILLS.map((pill) => {
              const active = activeFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => onFilterChange(pill.key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                    active
                      ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                      : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {filteredCatalog.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
              No shows match your filter.
            </div>
          ) : (
            filteredCatalog.map((show) => (
              <button
                key={show.id}
                type="button"
                onClick={() => onSelectShow(show)}
                className="w-full text-left rounded-xl border border-zinc-800 hover:border-emerald-500/50 bg-zinc-950 hover:bg-zinc-900/90 p-3 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white leading-snug">
                      {show.title}
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
                      {show.licensor || "Licensor TBD"}
                    </p>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-600/20 text-emerald-300 border border-emerald-500/30">
                    Select
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3 h-3 text-zinc-500" />
                    {formatCastRange(show.minimumCast, show.maximumCast)}
                  </span>
                  {hasValidScore(show.vocalDifficulty) && (
                    <span className="inline-flex items-center gap-1">
                      <Mic2 className="w-3 h-3 text-zinc-500" />
                      Vocal {show.vocalDifficulty}/5
                    </span>
                  )}
                  {hasValidScore(show.brandStrength) && (
                    <span className="inline-flex items-center gap-1">
                      <Star className="w-3 h-3 text-amber-400/80" />
                      Brand {show.brandStrength}/5
                    </span>
                  )}
                  {show.royaltyEstimate !== null && (
                    <span>{formatCurrency(show.royaltyEstimate)}</span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
