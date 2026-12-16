"use client";

import React from "react";
import { Droppable } from "@hello-pangea/dnd";
import {
  AlertTriangle,
  Calendar,
  DollarSign,
  Loader2,
  MapPin,
  Mic2,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import {
  SEASON_TERMS,
  SLOT_TRACKS,
  makeSlotDroppableId,
  type PlannedProduction,
  type SeasonOption,
  type SeasonTerm,
  type SlotTrack,
} from "@/app/lib/season-planner-helpers";
import {
  formatCastRange,
  formatCurrency,
  hasValidScore,
  statusBadgeClasses,
} from "./plannerUtils";

interface SeasonBoardProps {
  selectedSeason: SeasonOption | null;
  seasonProductions: PlannedProduction[];
  repeatWarningIds: Set<number>;
  removingIds: Record<number, boolean>;
  isDesktopDnd: boolean;
  onOpenNewSeasonModal: () => void;
  onOpenSlotBrowser: (term: SeasonTerm, track: SlotTrack) => void;
  onRemovePlanned: (prod: PlannedProduction) => void;
}

export default function SeasonBoard({
  selectedSeason,
  seasonProductions,
  repeatWarningIds,
  removingIds,
  isDesktopDnd,
  onOpenNewSeasonModal,
  onOpenSlotBrowser,
  onRemovePlanned,
}: SeasonBoardProps) {
  if (selectedSeason === null) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 sm:p-10 text-center max-w-lg mx-auto mt-6 lg:mt-10">
        <Calendar className="w-8 h-8 text-zinc-500 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-white">
          No Planning Season Selected
        </h2>
        <p className="text-xs text-zinc-400 mt-1 mb-4">
          Create a new planning season to start scheduling shows from the master catalog.
        </p>
        <button
          type="button"
          onClick={onOpenNewSeasonModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Planning Season
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-4 min-w-0">
      {SEASON_TERMS.map((term) => (
        <div
          key={term}
          className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 flex flex-col overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-zinc-800/80 bg-zinc-900 flex items-center justify-between">
            <h2 className="text-sm font-bold tracking-wide text-white uppercase">
              {term}
            </h2>
            <span className="text-[11px] font-medium text-zinc-400">
              {seasonProductions.filter((p) => p.term === term).length} scheduled
            </span>
          </div>

          <div className="p-3 space-y-3 flex-1">
            {SLOT_TRACKS.map((track) => {
              const droppableId = makeSlotDroppableId(term, track);
              const slotShows = seasonProductions.filter(
                (p) => p.term === term && p.track === track
              );

              return (
                <div key={droppableId} className="space-y-1.5">
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        {track}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        {track === "Lite" ? "Ages 5–12" : "Ages 8–18"}
                      </span>
                    </div>
                    {slotShows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenSlotBrowser(term, track)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                      >
                        <Plus className="w-3 h-3" />
                        Add
                      </button>
                    )}
                  </div>

                  <Droppable
                    droppableId={droppableId}
                    isDropDisabled={!isDesktopDnd}
                  >
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={`min-h-[84px] rounded-xl border-2 border-dashed p-2 space-y-2 transition-colors ${
                          snapshot.isDraggingOver
                            ? "border-emerald-400 bg-emerald-500/10"
                            : "border-zinc-700 bg-zinc-950/60"
                        }`}
                      >
                        {slotShows.length === 0 &&
                          !snapshot.isDraggingOver && (
                            <button
                              type="button"
                              onClick={() => onOpenSlotBrowser(term, track)}
                              className="w-full min-h-[76px] rounded-lg flex flex-col items-center justify-center text-center px-3 py-2 text-zinc-400 hover:text-emerald-300 hover:bg-emerald-500/5 transition-colors group"
                            >
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 group-hover:text-emerald-300">
                                <Plus className="w-3.5 h-3.5 text-emerald-400" />
                                Tap to assign {track}
                              </span>
                              <span className="text-[10px] text-zinc-500 mt-0.5">
                                <span className="hidden lg:inline">
                                  Or drag a show here •{" "}
                                </span>
                                {term} slot
                              </span>
                            </button>
                          )}

                        {slotShows.map((prod) => {
                          const isPlanning =
                            (prod.status || "").toLowerCase() === "planning";
                          const isOptimistic = prod.id < 0;
                          const isRepeat = repeatWarningIds.has(prod.id);
                          const isRemoving = Boolean(removingIds[prod.id]);

                          return (
                            <div
                              key={prod.id}
                              className={`rounded-xl border p-3 bg-zinc-900 shadow-sm transition-opacity ${
                                isRepeat
                                  ? "border-amber-500/50"
                                  : "border-zinc-800"
                              } ${
                                isOptimistic || isRemoving ? "opacity-70" : ""
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h3 className="text-sm font-semibold text-white leading-snug">
                                    {prod.title}
                                  </h3>
                                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadgeClasses(
                                        prod.status
                                      )}`}
                                    >
                                      {isOptimistic
                                        ? "Saving..."
                                        : prod.status}
                                    </span>
                                    {isRepeat &&
                                      prod.lastProducedYearBeforeThis && (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                          <AlertTriangle className="w-2.5 h-2.5" />
                                          Last {prod.lastProducedYearBeforeThis}
                                        </span>
                                      )}
                                  </div>
                                </div>

                                {isPlanning && (
                                  <button
                                    type="button"
                                    disabled={isOptimistic || isRemoving}
                                    onClick={() => onRemovePlanned(prod)}
                                    title="Remove planning draft"
                                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-40 transition-colors shrink-0"
                                  >
                                    {isRemoving ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>

                              <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px] text-zinc-400">
                                <div className="flex items-center gap-1.5 truncate">
                                  <MapPin className="w-3 h-3 text-zinc-500 shrink-0" />
                                  <span className="truncate">
                                    {prod.venueName || "Venue TBD"}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 truncate">
                                  <Users className="w-3 h-3 text-zinc-500 shrink-0" />
                                  <span className="truncate">
                                    {formatCastRange(
                                      prod.minimumCast,
                                      prod.maximumCast,
                                      prod.historicalCastSize
                                    )}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <Mic2 className="w-3 h-3 text-zinc-500 shrink-0" />
                                  <span>
                                    {hasValidScore(prod.vocalDifficulty)
                                      ? `Vocal ${prod.vocalDifficulty}/5`
                                      : "Vocal Unrated"}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <DollarSign className="w-3 h-3 text-zinc-500 shrink-0" />
                                  <span>
                                    {formatCurrency(prod.royaltyEstimate)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
