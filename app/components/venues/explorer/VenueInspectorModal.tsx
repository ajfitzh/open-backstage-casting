"use client";

import React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  AlertTriangle,
  Armchair,
  ChevronRight,
  Compass,
  DollarSign,
  DoorOpen,
  ExternalLink,
  MapPin,
  Ticket,
  Users,
  X,
} from "lucide-react";
import type { VenueExplorerItem, VenueHistoricalShow } from "@/app/lib/db/phase3-repo";
import VenueSeatingChart, { getSectionColor } from "@/app/components/tickets/VenueSeatingChart";
import { FIT_TIER_STYLES, HEALTH_STYLES, inferMarket, MARKET_STYLES } from "./helpers";

interface VenueInspectorModalProps {
  venue: VenueExplorerItem;
  activeSection: string | null;
  onActiveSectionChange: (sec: string | null) => void;
  estCost: number;
  onUpdateVenueCost: (venueId: number, value: number) => void;
  ticketPrice: number;
  performancesPerRun: number;
  fillPercent: number;
  onSelectShow: (show: VenueHistoricalShow, venue: VenueExplorerItem) => void;
  onOpenLeaseDrawer: (venueId: number) => void;
  onClose: () => void;
}

export function VenueInspectorModal({
  venue,
  activeSection,
  onActiveSectionChange,
  estCost,
  onUpdateVenueCost,
  ticketPrice,
  performancesPerRun,
  fillPercent,
  onSelectShow,
  onOpenLeaseDrawer,
  onClose,
}: VenueInspectorModalProps) {
  if (typeof document === "undefined") return null;

  const cap = venue.seatCount || venue.seatingCapacity || 0;
  const projTickets = Math.round(cap * (fillPercent / 100) * performancesPerRun);
  const projGross = projTickets * ticketPrice;
  const projNet = projGross - estCost;
  const idxMap = new Map(venue.sections.map((s, i) => [s.name, i]));

  return createPortal(
    <div
      className="fixed inset-0 z-[240] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${venue.name} venue inspector`}
    >
      <div
        className="w-full max-w-5xl max-h-[92dvh] bg-zinc-950 border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* MODAL HEADER */}
        <div className="px-6 py-4 bg-zinc-900/90 border-b border-white/10 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                  MARKET_STYLES[inferMarket(venue)].badge
                }`}
              >
                {inferMarket(venue)}
              </span>
              <span className="text-[11px] font-bold text-zinc-400">
                {(venue.seatCount || venue.seatingCapacity).toLocaleString()} Seats
              </span>
              {venue.showCount > 0 && (
                <span className="text-[11px] font-bold text-blue-300">
                  • {venue.showCount} CYT {venue.showCount === 1 ? "show" : "shows"} hosted
                </span>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white truncate">{venue.name}</h2>
            {venue.address && !/^tbd|verify/i.test(venue.address) && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  venue.address
                )}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-blue-300 mt-0.5 transition-colors"
              >
                <MapPin size={12} />
                <span>{venue.address}</span>
                <ExternalLink size={11} />
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors shrink-0"
            aria-label="Close venue inspector"
          >
            <X size={18} />
          </button>
        </div>

        {/* MODAL BODY */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 custom-scrollbar">
          {/* INTERACTIVE AUDITORIUM SEATING CHART */}
          <div className="bg-zinc-900/60 border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-widest text-zinc-400 flex items-center gap-2">
                <Armchair size={14} className="text-blue-400" />
                Interactive Auditorium Chart
              </h3>
              {venue.sections.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onActiveSectionChange(null)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-colors ${
                      activeSection === null
                        ? "bg-white text-zinc-950 border-white"
                        : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-white"
                    }`}
                  >
                    All Sections
                  </button>
                  {venue.sections.map((sec) => {
                    const col = getSectionColor(sec.name, idxMap);
                    const isSelected = activeSection === sec.name;
                    return (
                      <button
                        key={sec.name}
                        type="button"
                        onClick={() => onActiveSectionChange(isSelected ? null : sec.name)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                          isSelected
                            ? "bg-zinc-800 border-white/40 text-white"
                            : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-white"
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: col.fill }}
                        />
                        <span>{sec.name}</span>
                        <span className="text-zinc-500">({sec.count})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <VenueSeatingChart
              venueName={venue.name}
              seats={venue.seats}
              highlightSection={activeSection}
            />
          </div>

          {/* COST ESTIMATE & HISTORICAL PERFORMANCE GRID */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Editable Rental Cost & Projection */}
            <div className="bg-zinc-900/60 border border-white/10 rounded-2xl p-5 space-y-4">
              <h3 className="text-xs font-black uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
                <DollarSign size={13} /> Estimated Run Budget &amp; Revenue
              </h3>

              <div className="flex items-center justify-between gap-3">
                <label className="text-xs font-semibold text-zinc-300">
                  Est. Venue Rental / Production Run ($)
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={estCost}
                  onChange={(e) => onUpdateVenueCost(venue.id, Number(e.target.value))}
                  className="w-32 bg-zinc-950 border border-white/15 rounded-xl px-3 py-1.5 text-sm font-black text-amber-300 text-right outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/10 text-center">
                <div className="bg-zinc-950 rounded-xl p-2.5 border border-white/5">
                  <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                    Tickets ({fillPercent}%)
                  </div>
                  <div className="text-sm font-black text-white mt-0.5">
                    {projTickets.toLocaleString()}
                  </div>
                </div>
                <div className="bg-zinc-950 rounded-xl p-2.5 border border-white/5">
                  <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                    Gross (${ticketPrice})
                  </div>
                  <div className="text-sm font-black text-blue-300 mt-0.5">
                    ${projGross.toLocaleString()}
                  </div>
                </div>
                <div className="bg-zinc-950 rounded-xl p-2.5 border border-white/5">
                  <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                    Net After Venue
                  </div>
                  <div
                    className={`text-sm font-black mt-0.5 ${
                      projNet >= 0 ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {projNet >= 0 ? "+" : "-"}${Math.abs(projNet).toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            {/* Historical CYT Productions at this Venue */}
            <div className="bg-zinc-900/60 border border-white/10 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black uppercase tracking-widest text-blue-400 flex items-center gap-1.5">
                  <Ticket size={13} /> CYT History Here ({venue.showCount})
                </h3>
                {venue.totalTicketsSold > 0 && (
                  <span className="text-[11px] font-bold text-zinc-400">
                    {venue.totalTicketsSold.toLocaleString()} tickets sold
                  </span>
                )}
              </div>

              {venue.recentShows.length === 0 ? (
                <p className="text-xs text-zinc-500 italic py-4">
                  No past productions linked to this venue yet.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1 custom-scrollbar">
                  {venue.recentShows.map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => onSelectShow(sh, venue)}
                      className="w-full text-left flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-zinc-950 border border-white/5 hover:border-blue-500/40 hover:bg-zinc-900/80 transition-colors group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white group-hover:text-blue-300 truncate transition-colors">
                          {sh.title}
                        </div>
                        <div className="text-[10px] text-zinc-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span>
                            {[sh.seasonName, sh.sessionLabel || sh.status || "Archive"]
                              .filter(Boolean)
                              .join(" • ")}
                          </span>
                          {sh.ticketsSold > 0 && (
                            <span className="text-zinc-400 font-semibold">
                              • {sh.ticketsSold.toLocaleString()} tix
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {sh.occupancyRate !== null ? (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${
                              HEALTH_STYLES[sh.healthStatus]
                            }`}
                          >
                            {sh.occupancyRate}% fill
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              HEALTH_STYLES[sh.healthStatus]
                            }`}
                          >
                            {sh.healthStatus}
                          </span>
                        )}
                        <ChevronRight
                          size={13}
                          className="text-zinc-600 group-hover:text-blue-300 transition-colors"
                        />
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {venue.recentShows.length > 0 && (
                <p className="text-[10px] text-zinc-500">
                  Click any show for box office health, occupancy rate, and cast context.
                </p>
              )}
            </div>
          </div>

          {/* MARKET PROXIMITY & FAMILY COMMUTE ANALYTICS */}
          {venue.marketProximity?.hasCoordinates && (
            <div className="bg-zinc-900/60 border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-black uppercase tracking-widest text-blue-300 flex items-center gap-1.5">
                  <Compass size={13} /> Market Proximity &amp; Family Commute
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                    FIT_TIER_STYLES[venue.marketProximity.fitTier]
                  }`}
                >
                  {venue.marketProximity.fitTier} • Score {venue.marketProximity.fitScore}/100
                </span>
              </div>

              {venue.marketProximity.frictionWarning && (
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                  <span>{venue.marketProximity.frictionWarning}</span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-zinc-950 border border-white/5 rounded-xl p-3">
                  <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                    Avg Family Drive
                  </div>
                  <div className="text-base font-black text-white mt-0.5">
                    ~{venue.marketProximity.avgDriveMinutes} min
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {venue.marketProximity.avgRoadMiles} road mi avg
                  </div>
                </div>
                <div className="bg-zinc-950 border border-white/5 rounded-xl p-3">
                  <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                    From Market Center
                  </div>
                  <div className="text-base font-black text-blue-300 mt-0.5">
                    {venue.marketProximity.distanceFromCentroidMiles} mi
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {venue.marketProximity.matchedHouseholds.toLocaleString()} families
                  </div>
                </div>
                <div className="bg-zinc-950 border border-white/5 rounded-xl p-3">
                  <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                    Within 20 / 30 Min
                  </div>
                  <div className="text-base font-black text-emerald-300 mt-0.5">
                    {venue.marketProximity.pctWithin20Min}%{" "}
                    <span className="text-xs text-zinc-400">
                      / {venue.marketProximity.pctWithin30Min}%
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    Median ~{venue.marketProximity.medianDriveMinutes} min
                  </div>
                </div>
                <div className="bg-zinc-950 border border-white/5 rounded-xl p-3">
                  <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
                    Long Commute (35m+)
                  </div>
                  <div
                    className={`text-base font-black mt-0.5 ${
                      venue.marketProximity.pctOver35Min >= 25
                        ? "text-red-400"
                        : venue.marketProximity.pctOver35Min >= 12
                          ? "text-amber-300"
                          : "text-emerald-300"
                    }`}
                  >
                    {venue.marketProximity.pctOver35Min}%
                  </div>
                  <div className="text-[10px] text-zinc-500">of customer base</div>
                </div>
              </div>

              {venue.marketProximity.regionBreakdown.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="text-[10px] font-black uppercase tracking-wider text-zinc-500">
                    Commute Breakdown by Sub-Market
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {venue.marketProximity.regionBreakdown.slice(0, 6).map((reg) => {
                      const barPct = Math.min(100, Math.round((reg.avgDriveMinutes / 55) * 100));
                      const barColor =
                        reg.avgDriveMinutes >= 35
                          ? "bg-red-500"
                          : reg.avgDriveMinutes >= 25
                            ? "bg-amber-400"
                            : "bg-emerald-400";
                      return (
                        <div
                          key={reg.region}
                          className="bg-zinc-950 border border-white/5 rounded-xl px-3 py-2 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-zinc-200">
                              {reg.region}{" "}
                              <span className="text-zinc-500 font-normal">
                                ({reg.sharePct}% • {reg.householdCount})
                              </span>
                            </span>
                            <span
                              className={`font-black ${
                                reg.avgDriveMinutes >= 35
                                  ? "text-red-300"
                                  : reg.avgDriveMinutes >= 25
                                    ? "text-amber-300"
                                    : "text-emerald-300"
                              }`}
                            >
                              ~{reg.avgDriveMinutes} min
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* MODAL FOOTER */}
        <div className="px-6 py-3.5 bg-zinc-900/60 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-zinc-500 flex items-center gap-1.5">
            <Users size={12} /> Rental estimates save automatically in your browser.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenLeaseDrawer(venue.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-black uppercase tracking-wider transition-colors"
            >
              <DoorOpen size={13} /> Spaces, Rates &amp; Lease
            </button>
            <Link
              href="/box-office"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider transition-colors"
            >
              Open in Seat Map Builder
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-black uppercase tracking-wider text-white transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
