"use client";

import React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Activity, Calendar, ExternalLink, TrendingUp, X } from "lucide-react";
import type { VenueExplorerItem, VenueHistoricalShow } from "@/app/lib/db/phase3-repo";
import { formatDateRange, HEALTH_STYLES } from "./helpers";

interface ShowHealthModalProps {
  show: VenueHistoricalShow;
  venue: VenueExplorerItem;
  onClose: () => void;
  onNavigateToProduction: () => void;
}

export function ShowHealthModal({
  show,
  venue,
  onClose,
  onNavigateToProduction,
}: ShowHealthModalProps) {
  if (typeof document === "undefined") return null;

  const dateRange = formatDateRange(show.openingNight, show.closingNight);

  return createPortal(
    <div
      className="fixed inset-0 z-[260] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${show.title} show health`}
    >
      <div
        className="w-full max-w-xl bg-zinc-950 border border-white/15 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-zinc-900/90 border-b border-white/10 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                  HEALTH_STYLES[show.healthStatus]
                }`}
              >
                <Activity size={10} /> {show.healthStatus} Health
              </span>
              {show.type && (
                <span className="px-2 py-0.5 rounded-full bg-zinc-800 border border-white/10 text-[10px] font-bold text-zinc-300">
                  {show.type}
                </span>
              )}
              {show.status && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  {show.status}
                </span>
              )}
            </div>
            <h3 className="text-xl font-black text-white truncate">{show.title}</h3>
            <p className="text-xs text-zinc-400 flex flex-wrap items-center gap-2">
              <span>{venue.name}</span>
              {(show.seasonName || show.sessionLabel) && (
                <span>
                  • {[show.seasonName, show.sessionLabel].filter(Boolean).join(" — ")}
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors shrink-0"
            aria-label="Close show health modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {dateRange && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/5 text-xs text-zinc-300">
              <Calendar size={13} className="text-blue-400" />
              <span>
                Run Dates: <strong className="text-white">{dateRange}</strong>
              </span>
            </div>
          )}

          {/* Core KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5">
              <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                Est. Tickets Sold
              </div>
              <div className="text-lg font-black text-white mt-1">
                {show.ticketsSold > 0 ? show.ticketsSold.toLocaleString() : "—"}
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">
                {show.performanceCount > 0
                  ? `${show.performanceCount} performances`
                  : "No perfs logged"}
              </div>
            </div>

            <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5">
              <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                Occupancy Rate
              </div>
              <div
                className={`text-lg font-black mt-1 ${
                  show.occupancyRate === null
                    ? "text-zinc-500"
                    : show.occupancyRate >= 72
                      ? "text-emerald-400"
                      : show.occupancyRate >= 50
                        ? "text-blue-300"
                        : "text-amber-300"
                }`}
              >
                {show.occupancyRate !== null ? `${show.occupancyRate}%` : "—"}
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">
                {show.totalInventory > 0
                  ? `of ${show.totalInventory.toLocaleString()} seats`
                  : "Capacity N/A"}
              </div>
            </div>

            <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5">
              <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                Est. Box Office
              </div>
              <div className="text-lg font-black text-emerald-300 mt-1">
                {show.estimatedGross !== null
                  ? `$${show.estimatedGross.toLocaleString()}`
                  : "—"}
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">
                {show.ticketPriceStandard
                  ? `@ $${show.ticketPriceStandard}/tix`
                  : "Est. @ $15 avg"}
              </div>
            </div>

            <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5">
              <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                Cast Size
              </div>
              <div className="text-lg font-black text-blue-300 mt-1">
                {show.castSize !== null ? show.castSize.toLocaleString() : "—"}
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">
                {show.avgTicketsPerShow !== null
                  ? `~${show.avgTicketsPerShow}/show avg`
                  : "Performer roster"}
              </div>
            </div>
          </div>

          {/* Visual Occupancy Bar */}
          {show.occupancyRate !== null && (
            <div className="bg-zinc-900/50 border border-white/10 rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-zinc-300 flex items-center gap-1.5">
                  <TrendingUp size={13} className="text-emerald-400" /> House Fill vs. Run Inventory
                </span>
                <span className="font-black text-white">
                  {show.ticketsSold.toLocaleString()} / {show.totalInventory.toLocaleString()} (
                  {show.occupancyRate}%)
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-zinc-950 border border-white/5 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    show.occupancyRate >= 72
                      ? "bg-emerald-400"
                      : show.occupancyRate >= 50
                        ? "bg-blue-400"
                        : "bg-amber-400"
                  }`}
                  style={{ width: `${Math.min(100, show.occupancyRate)}%` }}
                />
              </div>
            </div>
          )}

          {show.ticketsSold === 0 && (
            <p className="text-xs text-zinc-400 bg-zinc-900/50 border border-white/5 rounded-xl p-3.5">
              Historical ticket sales haven&apos;t been imported for this production yet. Cast size and season metadata are still shown above.
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-zinc-900/60 border-t border-white/10 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-black uppercase tracking-wider text-white transition-colors"
          >
            Back to Venue
          </button>
          <Link
            href={`/production/${show.id}/cast`}
            onClick={onNavigateToProduction}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider transition-colors"
          >
            Open Production &amp; Cast <ExternalLink size={12} />
          </Link>
        </div>
      </div>
    </div>,
    document.body
  );
}
