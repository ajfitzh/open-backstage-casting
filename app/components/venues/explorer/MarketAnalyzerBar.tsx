"use client";

import React, { useMemo } from "react";
import { AlertTriangle, Car, Compass, DollarSign, X } from "lucide-react";
import {
  evaluateProspectiveZip,
  PROSPECTIVE_VENUE_PRESETS,
  type HouseholdZipCount,
  type MarketCentroidSummary,
} from "@/app/lib/venue-market-distance";
import { FIT_TIER_STYLES } from "./helpers";

interface MarketAnalyzerBarProps {
  ticketPrice: number;
  onTicketPriceChange: (val: number) => void;
  performancesPerRun: number;
  onPerformancesPerRunChange: (val: number) => void;
  fillPercent: number;
  onFillPercentChange: (val: number) => void;
  prospectiveZip: string;
  onProspectiveZipChange: (val: string) => void;
  householdZipCounts: HouseholdZipCount[];
  marketSummary?: MarketCentroidSummary;
}

export function MarketAnalyzerBar({
  ticketPrice,
  onTicketPriceChange,
  performancesPerRun,
  onPerformancesPerRunChange,
  fillPercent,
  onFillPercentChange,
  prospectiveZip,
  onProspectiveZipChange,
  householdZipCounts,
  marketSummary,
}: MarketAnalyzerBarProps) {
  const prospectiveResult = useMemo(() => {
    const q = prospectiveZip.trim();
    if (!q || householdZipCounts.length === 0) return null;
    return evaluateProspectiveZip(q, householdZipCounts, marketSummary);
  }, [prospectiveZip, householdZipCounts, marketSummary]);

  return (
    <>
      {/* SEASON REVENUE & COST SIMULATOR */}
      <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 shrink-0">
            <DollarSign size={16} />
          </div>
          <div>
            <h2 className="text-xs font-black uppercase tracking-wider text-white">
              Run Economics Simulator
            </h2>
            <p className="text-[11px] text-zinc-400">
              Adjust ticket price, performances, and target fill to project gross &amp; net box office across every venue.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:gap-4 shrink-0">
          <label className="block">
            <span className="block text-[9px] font-black uppercase tracking-widest text-zinc-500 mb-1">
              Avg Ticket ($)
            </span>
            <input
              type="number"
              min={5}
              max={60}
              value={ticketPrice}
              onChange={(e) => onTicketPriceChange(Math.max(1, Number(e.target.value) || 10))}
              className="w-24 bg-zinc-950 border border-white/10 rounded-xl px-3 py-1.5 text-xs font-black text-white outline-none focus:border-blue-500"
            />
          </label>
          <label className="block">
            <span className="block text-[9px] font-black uppercase tracking-widest text-zinc-500 mb-1">
              Shows / Run
            </span>
            <input
              type="number"
              min={1}
              max={20}
              value={performancesPerRun}
              onChange={(e) =>
                onPerformancesPerRunChange(Math.max(1, Number(e.target.value) || 1))
              }
              className="w-24 bg-zinc-950 border border-white/10 rounded-xl px-3 py-1.5 text-xs font-black text-white outline-none focus:border-blue-500"
            />
          </label>
          <label className="block">
            <span className="block text-[9px] font-black uppercase tracking-widest text-zinc-500 mb-1">
              Target Fill ({fillPercent}%)
            </span>
            <input
              type="range"
              min={30}
              max={100}
              step={5}
              value={fillPercent}
              onChange={(e) => onFillPercentChange(Number(e.target.value))}
              className="w-28 accent-emerald-400 mt-1.5"
            />
          </label>
        </div>
      </div>

      {/* MARKET DISTANCE & PROSPECTIVE VENUE TESTER */}
      {householdZipCounts.length > 0 && marketSummary && marketSummary.matchedHouseholds > 0 && (
        <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-400 shrink-0">
                <Compass size={16} />
              </div>
              <div>
                <h2 className="text-xs font-black uppercase tracking-wider text-white flex flex-wrap items-center gap-2">
                  <span>Distance-From-Market Analyzer</span>
                  <span className="px-2 py-0.5 rounded-full bg-zinc-800 border border-white/10 text-[10px] font-bold text-zinc-300 normal-case tracking-normal">
                    {marketSummary.matchedHouseholds.toLocaleString()} mapped households
                  </span>
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Test any prospective rental ZIP or town (e.g. Culpeper 22701) to see commute impact across Stafford, Fredericksburg, Spotsylvania &amp; King George families.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative w-52">
                <Car size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={prospectiveZip}
                  onChange={(e) => onProspectiveZipChange(e.target.value)}
                  placeholder="Test ZIP or town (22701)..."
                  className="w-full bg-zinc-950 border border-white/10 rounded-xl pl-8 pr-7 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-blue-500"
                />
                {prospectiveZip && (
                  <button
                    type="button"
                    onClick={() => onProspectiveZipChange("")}
                    aria-label="Clear prospective ZIP"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {PROSPECTIVE_VENUE_PRESETS.map((preset) => (
                  <button
                    key={preset.zip}
                    type="button"
                    onClick={() => onProspectiveZipChange(preset.zip)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors ${
                      prospectiveZip.trim() === preset.zip
                        ? "bg-blue-600/25 border-blue-400/50 text-blue-200"
                        : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {prospectiveResult && prospectiveResult.hasCoordinates && (
            <div className="pt-3 border-t border-white/10 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black text-white">
                    {prospectiveResult.matchedLabel}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                      FIT_TIER_STYLES[prospectiveResult.fitTier]
                    }`}
                  >
                    {prospectiveResult.fitTier} ({prospectiveResult.fitScore}/100)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
                  <span>
                    Avg Drive:{" "}
                    <strong className="text-white">
                      ~{prospectiveResult.avgDriveMinutes} min
                    </strong>{" "}
                    ({prospectiveResult.avgRoadMiles} mi)
                  </span>
                  <span>
                    Within 20m:{" "}
                    <strong className="text-emerald-300">
                      {prospectiveResult.pctWithin20Min}%
                    </strong>
                  </span>
                  <span>
                    35+ min:{" "}
                    <strong
                      className={
                        prospectiveResult.pctOver35Min >= 25
                          ? "text-red-300"
                          : "text-zinc-200"
                      }
                    >
                      {prospectiveResult.pctOver35Min}%
                    </strong>
                  </span>
                </div>
                {prospectiveResult.frictionWarning && (
                  <p className="text-[11px] text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle size={12} className="shrink-0" />
                    <span>{prospectiveResult.frictionWarning}</span>
                  </p>
                )}
              </div>

              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {prospectiveResult.regionBreakdown.slice(0, 4).map((reg) => (
                  <div
                    key={reg.region}
                    className="bg-zinc-950 border border-white/5 rounded-xl px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="font-bold text-zinc-300 truncate">{reg.region}</span>
                      <span className="text-zinc-500">{reg.sharePct}%</span>
                    </div>
                    <div
                      className={`text-xs font-black mt-0.5 ${
                        reg.avgDriveMinutes >= 35
                          ? "text-red-300"
                          : reg.avgDriveMinutes >= 25
                            ? "text-amber-300"
                            : "text-emerald-300"
                      }`}
                    >
                      ~{reg.avgDriveMinutes} min
                    </div>
                    <div className="text-[10px] text-zinc-500">{reg.avgRoadMiles} mi avg</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {prospectiveZip.trim() && prospectiveResult && !prospectiveResult.hasCoordinates && (
            <p className="text-[11px] text-zinc-500 pt-2 border-t border-white/5">
              ZIP or town &ldquo;{prospectiveZip}&rdquo; wasn&apos;t found in the Virginia market grid. Try a 5-digit VA ZIP like 22407, 22551, 22554, 22485, or 22701.
            </p>
          )}
        </div>
      )}
    </>
  );
}
