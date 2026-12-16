"use client";

import React from "react";
import { Columns, X } from "lucide-react";
import type { AuditionDeckPerformer } from "@/app/lib/db/audition-panel-repo";
import InlineVideoPlayer from "./InlineVideoPlayer";

export interface CallbackCompareModalProps {
  compareActors: AuditionDeckPerformer[];
  onClearSelection: () => void;
  onClose: () => void;
}

export function CallbackCompareModal({
  compareActors,
  onClearSelection,
  onClose,
}: CallbackCompareModalProps) {
  if (compareActors.length < 2) return null;

  return (
    <div
      className="fixed inset-0 z-[250] bg-black/90 backdrop-blur-md flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92dvh] bg-zinc-950 border border-white/10 rounded-2xl overflow-hidden flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 bg-zinc-900/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Columns size={16} className="text-blue-400" />
            <h3 className="text-sm md:text-base font-black uppercase text-white">
              Side-by-Side Callback Comparison ({compareActors.length} Actors)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClearSelection}
              className="text-[10px] font-bold uppercase text-zinc-400 hover:text-white px-2.5 py-1 rounded bg-zinc-800"
            >
              Clear Selection
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-white"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4 md:p-5 custom-scrollbar">
          <div
            className={`grid gap-4 ${
              compareActors.length === 2
                ? "grid-cols-1 md:grid-cols-2"
                : compareActors.length === 3
                ? "grid-cols-1 md:grid-cols-3"
                : "grid-cols-1 md:grid-cols-2 xl:grid-cols-4"
            }`}
          >
            {compareActors.map((actor) => (
              <div
                key={actor.id}
                className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3 flex flex-col"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={actor.avatar || ""}
                    alt={actor.name}
                    className="w-16 h-16 rounded-xl object-cover object-top border border-white/10"
                  />
                  <div className="min-w-0">
                    <h4 className="font-black text-sm uppercase text-white truncate">
                      {actor.name}
                    </h4>
                    <p className="text-[11px] text-zinc-400">
                      Age {actor.age} • {actor.height}
                    </p>
                    <p className="text-[11px] text-purple-300 font-bold truncate">
                      {actor.vocalRange || actor.voiceType || "Range N/A"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-black/40 border border-white/5">
                    <p className="text-[9px] font-bold uppercase text-zinc-500">Initial Avg</p>
                    <p className="text-base font-black text-white">
                      {actor.auditionConsensus.overallAverage > 0
                        ? actor.auditionConsensus.overallAverage.toFixed(1)
                        : "—"}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-purple-500/15 border border-purple-500/30">
                    <p className="text-[9px] font-bold uppercase text-purple-300">Callback Avg</p>
                    <p className="text-base font-black text-purple-200">
                      {actor.callbackConsensus.overallAverage > 0
                        ? actor.callbackConsensus.overallAverage.toFixed(1)
                        : "—"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1 text-center text-[10px]">
                  {[
                    { l: "V", v: actor.callbackConsensus.avgVocal || actor.auditionConsensus.avgVocal },
                    { l: "A", v: actor.callbackConsensus.avgActing || actor.auditionConsensus.avgActing },
                    { l: "D", v: actor.callbackConsensus.avgDance || actor.auditionConsensus.avgDance },
                    { l: "P", v: actor.callbackConsensus.avgPresence || actor.auditionConsensus.avgPresence },
                  ].map((s) => (
                    <div key={s.l} className="bg-black/30 rounded py-1">
                      <span className="text-zinc-500 font-bold">{s.l}:</span>{" "}
                      <span className="text-white font-black">{s.v ? s.v.toFixed(1) : "-"}</span>
                    </div>
                  ))}
                </div>

                <InlineVideoPlayer
                  auditionVideoUrl={actor.auditionVideoUrl}
                  danceVideoUrl={actor.danceVideoUrl}
                  callbackVideoUrl={actor.callbackVideoUrl}
                  posterUrl={actor.avatar}
                  defaultTab={actor.callbackVideoUrl ? "callback" : "audition"}
                  compact
                />

                <div className="text-[11px] space-y-1">
                  <p className="text-[9px] font-black uppercase text-zinc-500">
                    Conflicts ({actor.conflictsList.length})
                  </p>
                  {actor.conflictsList.length === 0 ? (
                    <p className="text-emerald-400 text-[11px]">No conflicts</p>
                  ) : (
                    <p className="text-red-300 text-[11px] line-clamp-3">
                      {actor.conflictsList.join("; ")}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
