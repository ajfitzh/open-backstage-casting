"use client";

import React from "react";
import { AlertTriangle, DollarSign, Users } from "lucide-react";
import type { SeasonSummary } from "@/app/lib/season-planner-helpers";
import { formatCurrency } from "./plannerUtils";

interface SeasonSummaryCardsProps {
  summary: SeasonSummary;
}

export default function SeasonSummaryCards({ summary }: SeasonSummaryCardsProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 lg:gap-3">
      <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2.5 lg:px-4 lg:py-3 flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
            Est. Total Royalties
          </p>
          <p className="text-base lg:text-lg font-bold text-white mt-0.5">
            {formatCurrency(summary.totalRoyalties)}
          </p>
        </div>
        <div className="h-8 w-8 lg:h-9 lg:w-9 rounded-lg bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-amber-400">
          <DollarSign className="w-4 h-4" />
        </div>
      </div>

      <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2.5 lg:px-4 lg:py-3 flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
            Cast Capacity Range
          </p>
          <p className="text-base lg:text-lg font-bold text-white mt-0.5">
            {summary.maxCastTotal > 0
              ? `${summary.minCastTotal}–${summary.maxCastTotal} spots`
              : "No cast data yet"}
            <span className="ml-2 text-xs font-normal text-zinc-400">
              ({summary.showCount} {summary.showCount === 1 ? "show" : "shows"})
            </span>
          </p>
        </div>
        <div className="h-8 w-8 lg:h-9 lg:w-9 rounded-lg bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-sky-400">
          <Users className="w-4 h-4" />
        </div>
      </div>

      <div
        className={`rounded-xl border px-3.5 py-2.5 lg:px-4 lg:py-3 flex items-center justify-between ${
          summary.repeatWarnings.length > 0
            ? "bg-amber-950/35 border-amber-500/40"
            : "bg-zinc-900/90 border-zinc-800"
        }`}
      >
        <div className="min-w-0 pr-2">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
            Repeat-Show Check (4 Yr)
          </p>
          {summary.repeatWarnings.length > 0 ? (
            <p
              className="text-xs font-medium text-amber-300 mt-1 truncate"
              title={summary.repeatWarnings
                .map((w) => `${w.title} (Last ${w.lastProducedYear})`)
                .join(", ")}
            >
              {summary.repeatWarnings.length} recent{" "}
              {summary.repeatWarnings.length === 1 ? "repeat" : "repeats"}:{" "}
              {summary.repeatWarnings
                .map((w) => `${w.title} (${w.lastProducedYear})`)
                .join(", ")}
            </p>
          ) : (
            <p className="text-sm font-semibold text-emerald-400 mt-0.5">
              No recent repeats
            </p>
          )}
        </div>
        <div
          className={`h-8 w-8 lg:h-9 lg:w-9 shrink-0 rounded-lg flex items-center justify-center border ${
            summary.repeatWarnings.length > 0
              ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
              : "bg-emerald-500/15 border-emerald-500/25 text-emerald-400"
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
}
