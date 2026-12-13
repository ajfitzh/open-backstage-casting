"use client";

import React from "react";
import { Search, X } from "lucide-react";
import type {
  BlockingCastMember,
  StagePercentPosition,
} from "../blocking-types";
import { MIC_CHANNELS, getActorColor, getInitials } from "../blocking-math";

interface CastMicTrayPanelProps {
  canEdit: boolean;
  castSearch: string;
  setCastSearch: (value: string) => void;
  filteredCast: BlockingCastMember[];
  activePositions: Record<string, StagePercentPosition>;
  highlightedSet: Set<string>;
  effectiveMicAssignments: Record<string, number>;
  setSelectedActorId: (id: string | null) => void;
  setSelectedPieceId: (id: string | null) => void;
  placeActorOnStage: (personId: string) => void;
  handleMicChange: (personId: string, rawVal: string) => void;
  removeActorFromBeat: (personId: string) => void;
}

export function CastMicTrayPanel({
  canEdit,
  castSearch,
  setCastSearch,
  filteredCast,
  activePositions,
  highlightedSet,
  effectiveMicAssignments,
  setSelectedActorId,
  setSelectedPieceId,
  placeActorOnStage,
  handleMicChange,
  removeActorFromBeat,
}: CastMicTrayPanelProps) {
  return (
    <div className="flex-1 flex flex-col min-h-0 p-3 gap-2.5">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={castSearch}
          onChange={(e) => setCastSearch(e.target.value)}
          placeholder="Filter cast or role..."
          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </div>

      {canEdit && (
        <p className="text-[11px] text-zinc-500">
          Tap an actor to place on stage, or assign their wireless mic channel
          (Ch 1–16).
        </p>
      )}

      <div className="flex-1 overflow-y-auto max-h-[360px] lg:max-h-[calc(100vh-16rem)] space-y-1.5 pr-1">
        {filteredCast.length === 0 ? (
          <div className="text-center py-8 text-xs text-zinc-500">
            No cast members found.
          </div>
        ) : (
          filteredCast.map((member) => {
            const pid = String(member.personId);
            const isOnStage = Boolean(activePositions[pid]);
            const isHighlighted = !canEdit && highlightedSet.has(pid);
            const micCh = effectiveMicAssignments[pid];

            return (
              <div
                key={pid}
                draggable={canEdit}
                onDragStart={(e) => {
                  if (!canEdit) return;
                  e.dataTransfer.setData("text/x-blocking-person-id", pid);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => {
                  if (!canEdit) {
                    if (isOnStage) setSelectedActorId(pid);
                    return;
                  }
                  if (isOnStage) {
                    setSelectedActorId(pid);
                    setSelectedPieceId(null);
                  } else {
                    placeActorOnStage(pid);
                  }
                }}
                className={`flex items-center justify-between gap-2 p-2 rounded-xl border transition ${
                  isHighlighted
                    ? "bg-amber-500/15 border-amber-500/40"
                    : isOnStage
                      ? "bg-zinc-900 border-blue-500/30"
                      : "bg-zinc-950/70 border-zinc-800/80 hover:border-zinc-700"
                } ${canEdit || isOnStage ? "cursor-pointer" : "opacity-60"}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                    style={{
                      backgroundColor: isHighlighted
                        ? "#f59e0b"
                        : getActorColor(member.personId),
                    }}
                  >
                    {getInitials(member.name)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-100 truncate">
                      {member.name}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {member.roleName}
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {canEdit && (
                    <select
                      aria-label={`Mic channel for ${member.name}`}
                      value={micCh ?? ""}
                      onChange={(e) => handleMicChange(pid, e.target.value)}
                      className={`bg-zinc-950 border rounded-md px-1.5 py-0.5 text-[10px] font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                        micCh
                          ? "border-emerald-500/50 text-emerald-300"
                          : "border-zinc-800 text-zinc-500"
                      }`}
                    >
                      <option value="">Mic</option>
                      {MIC_CHANNELS.map((ch) => (
                        <option key={ch} value={ch}>
                          Ch {ch}
                        </option>
                      ))}
                    </select>
                  )}

                  {isOnStage ? (
                    <>
                      <span
                        onClick={() => setSelectedActorId(pid)}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isHighlighted
                            ? "bg-amber-500/25 text-amber-200"
                            : "bg-emerald-500/15 text-emerald-300"
                        }`}
                      >
                        On
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => removeActorFromBeat(pid)}
                          className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-red-500/10"
                          title="Remove from beat"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </>
                  ) : canEdit ? (
                    <button
                      type="button"
                      onClick={() => placeActorOnStage(pid)}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                    >
                      + Place
                    </button>
                  ) : (
                    <span className="text-[10px] text-zinc-600">Off</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
