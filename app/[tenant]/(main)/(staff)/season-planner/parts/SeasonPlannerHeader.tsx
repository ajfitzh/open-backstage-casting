"use client";

import React from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Plus,
  AlertTriangle,
  X,
} from "lucide-react";
import type { SeasonOption, SeasonSummary } from "@/app/lib/season-planner-helpers";
import { formatCurrency } from "./plannerUtils";
import SeasonSummaryCards from "./SeasonSummaryCards";

interface SeasonPlannerHeaderProps {
  seasons: SeasonOption[];
  selectedSeasonId: number | null;
  onSelectSeasonId: (id: number | null) => void;
  onOpenNewSeasonModal: () => void;
  summary: SeasonSummary;
  summaryExpandedMobile: boolean;
  onToggleSummaryMobile: () => void;
  errorBanner: string | null;
  onDismissError: () => void;
  statusNotice: string | null;
  onDismissNotice: () => void;
}

export default function SeasonPlannerHeader({
  seasons,
  selectedSeasonId,
  onSelectSeasonId,
  onOpenNewSeasonModal,
  summary,
  summaryExpandedMobile,
  onToggleSummaryMobile,
  errorBanner,
  onDismissError,
  statusNotice,
  onDismissNotice,
}: SeasonPlannerHeaderProps) {
  return (
    <header className="border-b border-zinc-800/90 bg-zinc-950/95 lg:backdrop-blur lg:sticky lg:top-0 lg:z-20 px-4 sm:px-5 py-3.5 lg:py-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 lg:h-10 lg:w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <LayoutGrid className="w-4 h-4 lg:w-5 lg:h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base lg:text-lg font-bold tracking-tight text-white truncate">
              Season Planner
            </h1>
            <p className="text-xs text-zinc-400 hidden sm:block">
              Tap any slot or drag shows from the master catalog into Fall, Winter, Spring, and Summer.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex-1 sm:flex-initial flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 min-w-0">
            <Calendar className="w-4 h-4 text-zinc-400 shrink-0" />
            <label htmlFor="season-selector" className="sr-only">
              Select Season
            </label>
            <select
              id="season-selector"
              value={selectedSeasonId ?? ""}
              onChange={(e) =>
                onSelectSeasonId(
                  e.target.value ? Number(e.target.value) : null
                )
              }
              className="w-full bg-transparent text-sm font-medium text-zinc-100 focus:outline-none pr-1 truncate"
            >
              {seasons.length === 0 ? (
                <option value="" className="bg-zinc-900 text-zinc-400">
                  No seasons yet
                </option>
              ) : (
                seasons.map((season) => (
                  <option
                    key={season.id}
                    value={season.id}
                    className="bg-zinc-900 text-zinc-100"
                  >
                    {season.name}
                    {season.status ? ` (${season.status})` : ""}
                  </option>
                ))
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={onOpenNewSeasonModal}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shadow-sm shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>
      </div>

      {/* Mobile Collapsible Season Summary Row (< lg) */}
      <div className="mt-3 lg:hidden">
        <button
          type="button"
          onClick={onToggleSummaryMobile}
          className="w-full rounded-xl bg-zinc-900/90 border border-zinc-800 px-3 py-2 flex items-center justify-between gap-2 text-left"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-w-0">
            <span className="font-semibold text-white">
              {formatCurrency(summary.totalRoyalties)}
            </span>
            <span className="text-zinc-500">•</span>
            <span className="text-zinc-300">
              {summary.maxCastTotal > 0
                ? `${summary.minCastTotal}–${summary.maxCastTotal} cast`
                : `${summary.showCount} ${summary.showCount === 1 ? "show" : "shows"}`}
            </span>
            {summary.repeatWarnings.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                <AlertTriangle className="w-3 h-3" />
                {summary.repeatWarnings.length} repeat
                {summary.repeatWarnings.length === 1 ? "" : "s"}
              </span>
            ) : (
              <span className="text-emerald-400 font-medium">0 repeats</span>
            )}
          </div>
          <span className="text-zinc-400 shrink-0">
            {summaryExpandedMobile ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {summaryExpandedMobile && (
          <div className="mt-2.5">
            <SeasonSummaryCards summary={summary} />
          </div>
        )}
      </div>

      {/* Desktop Live Season Summary Strip (lg:) */}
      <div className="hidden lg:block mt-4">
        <SeasonSummaryCards summary={summary} />
      </div>

      {(errorBanner || statusNotice) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {errorBanner && (
            <div className="flex-1 flex items-center justify-between gap-2 rounded-lg bg-red-950/60 border border-red-500/40 px-3 py-2 text-xs text-red-200">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="text-red-300 hover:text-white"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {statusNotice && !errorBanner && (
            <div className="flex-1 flex items-center justify-between gap-2 rounded-lg bg-emerald-950/50 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">
              <span>{statusNotice}</span>
              <button
                type="button"
                onClick={onDismissNotice}
                className="text-emerald-300 hover:text-white"
                aria-label="Dismiss notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
