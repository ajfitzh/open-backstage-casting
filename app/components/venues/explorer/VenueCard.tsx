"use client";

import React from "react";
import {
  Building2,
  Car,
  DollarSign,
  DoorOpen,
  FileCheck2,
  MapPin,
  Theater,
} from "lucide-react";
import type { VenueExplorerItem } from "@/app/lib/db/phase3-repo";
import type { VenueLeaseMetadata } from "@/app/lib/venue-lease-helpers";
import VenueSeatingChart from "@/app/components/tickets/VenueSeatingChart";
import {
  FIT_TIER_STYLES,
  inferMarket,
  isHqVenue,
  MARKET_STYLES,
  type GroupedVenueEntry,
} from "./helpers";

interface VenueCardProps {
  entry: GroupedVenueEntry;
  selectedVariantId?: number;
  estCost: number;
  ticketPrice: number;
  performancesPerRun: number;
  fillPercent: number;
  venueLease?: VenueLeaseMetadata;
  onSelectVariant: (primaryId: number, variantId: number) => void;
  onSelectVenue: (venue: VenueExplorerItem) => void;
  onOpenLeaseDrawer: (venueId: number) => void;
}

export function VenueCard({
  entry,
  selectedVariantId,
  estCost,
  ticketPrice,
  performancesPerRun,
  fillPercent,
  venueLease,
  onSelectVariant,
  onSelectVenue,
  onOpenLeaseDrawer,
}: VenueCardProps) {
  const { primary, variants } = entry;
  const activeVariantId = selectedVariantId ?? primary.id;
  const venue = variants.find((v) => v.venue.id === activeVariantId)?.venue ?? primary;
  const isHq = isHqVenue(primary.name);
  const market = inferMarket(venue);
  const mktStyle = MARKET_STYLES[market];
  const effectiveCap = venue.seatCount || venue.seatingCapacity || 0;
  const projectedTickets = Math.round(
    effectiveCap * (fillPercent / 100) * performancesPerRun
  );
  const projectedGross = projectedTickets * ticketPrice;
  const projectedNet = projectedGross - estCost;

  return (
    <div
      onClick={() => onSelectVenue(venue)}
      className="group bg-zinc-900/80 border border-white/10 hover:border-blue-500/40 rounded-3xl overflow-hidden flex flex-col transition-all duration-200 hover:shadow-2xl hover:shadow-blue-950/30 cursor-pointer"
    >
      {/* SEATING CHART PREVIEW */}
      <div className="relative bg-zinc-950 border-b border-white/5 px-3 pt-3 pb-2 min-h-[188px] flex items-center justify-center">
        {venue.seatCount > 0 ? (
          <VenueSeatingChart venueName={venue.name} seats={venue.seats} compact />
        ) : (
          <div className="flex flex-col items-center justify-center text-center py-6 px-4 gap-2">
            <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-600">
              <Building2 size={22} />
            </div>
            <span className="text-xs font-bold text-zinc-500">
              General Admission / No Seat Map Yet
            </span>
            {effectiveCap > 0 && (
              <span className="text-[10px] font-black uppercase tracking-widest text-zinc-600">
                Est. {effectiveCap.toLocaleString()} capacity
              </span>
            )}
          </div>
        )}

        {/* Top-left Market Badge */}
        <span
          className={`absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${mktStyle.badge}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${mktStyle.dot}`} />
          {market}
        </span>

        {/* Top-right Capacity Pill */}
        <span className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-black/75 border border-white/15 text-[10px] font-black text-white backdrop-blur-sm">
          {effectiveCap > 0 ? `${effectiveCap.toLocaleString()} seats` : "Capacity TBD"}
        </span>
      </div>

      {/* VENUE INFO BODY */}
      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-white group-hover:text-blue-300 transition-colors leading-snug">
                {primary.name}
              </h3>
              {isHq && (
                <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-black text-emerald-300">
                  HQ • Included in $3,125/mo Lease ($0/show)
                </span>
              )}
            </div>
            {primary.showCount > 0 && (
              <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-400/25 text-[10px] font-black text-blue-300">
                <Theater size={10} /> {primary.showCount}
              </span>
            )}
          </div>

          {variants.length > 1 && (
            <div className="flex flex-wrap gap-1 pt-1" onClick={(e) => e.stopPropagation()}>
              {variants.map((variant) => {
                const isSelected = variant.venue.id === venue.id;
                const vCap = variant.venue.seatCount || variant.venue.seatingCapacity || 0;
                return (
                  <button
                    key={variant.venue.id}
                    type="button"
                    onClick={() => onSelectVariant(primary.id, variant.venue.id)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-all ${
                      isSelected
                        ? "bg-blue-600/25 border-blue-400/50 text-blue-200"
                        : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {variant.label} ({vCap})
                  </button>
                );
              })}
            </div>
          )}

          {venue.address && !/^tbd|verify/i.test(venue.address) ? (
            <p className="text-[11px] text-zinc-400 flex items-center gap-1.5 truncate">
              <MapPin size={11} className="text-zinc-500 shrink-0" />
              <span className="truncate">{venue.address}</span>
            </p>
          ) : (
            <p className="text-[11px] text-zinc-600 italic">Address not recorded</p>
          )}

          {/* Market Proximity Badge */}
          {venue.marketProximity?.hasCoordinates && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black border ${
                  FIT_TIER_STYLES[venue.marketProximity.fitTier]
                }`}
              >
                <Car size={10} />~{venue.marketProximity.avgDriveMinutes}m avg •{" "}
                {venue.marketProximity.fitTier}
              </span>
              <span className="text-[10px] font-semibold text-zinc-500">
                {venue.marketProximity.pctWithin20Min}% &le;20m
              </span>
            </div>
          )}

          {/* Section pills if mapped */}
          {venue.sections.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {venue.sections.slice(0, 4).map((sec) => (
                <span
                  key={sec.name}
                  className="px-2 py-0.5 rounded bg-zinc-950 border border-white/5 text-[10px] font-semibold text-zinc-400"
                >
                  {sec.name} ({sec.count})
                </span>
              ))}
              {venue.sections.length > 4 && (
                <span className="px-2 py-0.5 rounded bg-zinc-950 text-[10px] font-semibold text-zinc-500">
                  +{venue.sections.length - 4} more
                </span>
              )}
            </div>
          )}
        </div>

        {/* ECONOMICS STRIP */}
        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/5">
          <div>
            <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
              Est. Rental
            </div>
            <div className="text-xs font-black text-amber-300 mt-0.5">
              ${estCost.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
              Proj. Gross
            </div>
            <div className="text-xs font-black text-zinc-200 mt-0.5">
              ${projectedGross.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-black uppercase tracking-wider text-zinc-500">
              Est. Net
            </div>
            <div
              className={`text-xs font-black mt-0.5 ${
                projectedNet >= 0 ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {projectedNet >= 0 ? "+" : "-"}${Math.abs(projectedNet).toLocaleString()}
            </div>
          </div>
        </div>

        {/* SPACES, RATES & LEASE STRIP */}
        <div
          className="flex items-center justify-between gap-2 pt-3 border-t border-white/5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-zinc-400">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-950 border border-white/5">
              <DoorOpen size={11} className="text-blue-400" />
              {venue.spaces.length} {venue.spaces.length === 1 ? "space" : "spaces"}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-950 border border-white/5">
              <DollarSign size={11} className="text-emerald-400" />
              {venue.rentalRates.length} {venue.rentalRates.length === 1 ? "rate" : "rates"}
            </span>
            {venueLease?.noticeDeadline && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-300">
                <FileCheck2 size={11} />
                Notice {venueLease.noticeDeadline}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenLeaseDrawer(venue.id)}
            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-black uppercase tracking-wider text-zinc-200 transition-colors shrink-0"
          >
            Spaces &amp; Lease
          </button>
        </div>
      </div>
    </div>
  );
}
