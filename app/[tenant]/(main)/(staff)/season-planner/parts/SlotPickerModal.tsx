"use client";

import React from "react";
import { X } from "lucide-react";
import {
  SEASON_TERMS,
  SLOT_TRACKS,
  type CatalogShow,
  type PlannedProduction,
  type SeasonTerm,
  type SlotTrack,
} from "@/app/lib/season-planner-helpers";

interface SlotPickerModalProps {
  assigningShow: CatalogShow;
  seasonProductions: PlannedProduction[];
  onClose: () => void;
  onSelectSlot: (term: SeasonTerm, track: SlotTrack) => void;
}

export default function SlotPickerModal({
  assigningShow,
  seasonProductions,
  onClose,
  onSelectSlot,
}: SlotPickerModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-emerald-400">
              Pick a Season Slot
            </p>
            <h3 className="text-sm font-bold text-white truncate">
              {assigningShow.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
            aria-label="Close slot picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {SEASON_TERMS.map((term) => (
            <div
              key={term}
              className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-2.5"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2 px-1">
                {term}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {SLOT_TRACKS.map((track) => {
                  const existing = seasonProductions.filter(
                    (p) => p.term === term && p.track === track
                  );
                  return (
                    <button
                      key={track}
                      type="button"
                      onClick={() => onSelectSlot(term, track)}
                      className="rounded-lg border border-zinc-800 hover:border-emerald-500/60 bg-zinc-900 hover:bg-emerald-500/10 px-3 py-2 text-left transition-colors"
                    >
                      <span className="block text-xs font-semibold text-white">
                        {track}
                      </span>
                      <span className="block text-[10px] text-zinc-400 truncate mt-0.5">
                        {existing.length > 0
                          ? `${existing.length} scheduled`
                          : "Open slot"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
