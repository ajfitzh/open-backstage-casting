"use client";

import React from "react";
import { RotateCw, Trash2, X } from "lucide-react";
import type {
  BlockingCastMember,
  BlockingSetPiece,
  StagePercentPosition,
} from "../blocking-types";
import {
  PIECE_COLORS,
  clamp,
  getActorColor,
  getInitials,
} from "../blocking-math";

export interface BlockingInlineInspectorBarProps {
  canEdit: boolean;
  selectedPiece: BlockingSetPiece | null;
  selectedActor: BlockingCastMember | null;
  selectedActorId: string | null;
  highlightedSet: Set<string>;
  effectiveMicAssignments: Record<string, number>;
  activePositions: Record<string, StagePercentPosition>;
  hasScriptLines: boolean;
  updateSelectedPiece: (patch: Partial<BlockingSetPiece>) => void;
  deleteSelectedPiece: () => void;
  removeActorFromBeat: (personId: string) => void;
}

export function BlockingInlineInspectorBar({
  canEdit,
  selectedPiece,
  selectedActor,
  selectedActorId,
  highlightedSet,
  effectiveMicAssignments,
  activePositions,
  hasScriptLines,
  updateSelectedPiece,
  deleteSelectedPiece,
  removeActorFromBeat,
}: BlockingInlineInspectorBarProps) {
  return (
    <>
      {canEdit && selectedPiece && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-blue-500/40 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400">
              Set Piece
            </span>
            <input
              type="text"
              value={selectedPiece.label}
              onChange={(e) => updateSelectedPiece({ label: e.target.value })}
              className="bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1 text-xs text-white w-36 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="Piece label"
            />
            <button
              type="button"
              onClick={() =>
                updateSelectedPiece({
                  rotation: ((selectedPiece.rotation || 0) + 15) % 360,
                })
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
              title="Rotate +15°"
            >
              <RotateCw className="w-3 h-3" /> +15°
            </button>
            <div className="flex items-center gap-1">
              <span className="text-zinc-500">W</span>
              <input
                type="number"
                min={3}
                max={50}
                value={Math.round(selectedPiece.w)}
                onChange={(e) =>
                  updateSelectedPiece({
                    w: clamp(Number(e.target.value) || 8, 3, 50),
                  })
                }
                className="w-12 bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-xs text-white"
              />
              <span className="text-zinc-500">H</span>
              <input
                type="number"
                min={3}
                max={40}
                value={Math.round(selectedPiece.h)}
                onChange={(e) =>
                  updateSelectedPiece({
                    h: clamp(Number(e.target.value) || 8, 3, 40),
                  })
                }
                className="w-12 bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-xs text-white"
              />
            </div>
            <div className="flex items-center gap-1">
              {PIECE_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => updateSelectedPiece({ color: hex })}
                  className={`w-4 h-4 rounded-full border ${
                    selectedPiece.color === hex
                      ? "border-white scale-110"
                      : "border-zinc-700"
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Set color ${hex}`}
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={deleteSelectedPiece}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 font-semibold"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      )}

      {selectedActor && selectedActorId && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs">
          <div className="flex items-center gap-2">
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
              style={{
                backgroundColor:
                  !canEdit && highlightedSet.has(selectedActorId)
                    ? "#f59e0b"
                    : getActorColor(selectedActor.personId),
              }}
            >
              {getInitials(selectedActor.name)}
            </span>
            <div>
              <span className="font-bold text-white">{selectedActor.name}</span>
              <span className="text-zinc-400 ml-2">{selectedActor.roleName}</span>
              {effectiveMicAssignments[selectedActorId] && (
                <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                  Mic Ch {effectiveMicAssignments[selectedActorId]}
                </span>
              )}
            </div>
          </div>

          {canEdit && activePositions[selectedActorId] && (
            <button
              type="button"
              onClick={() => removeActorFromBeat(selectedActorId)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-red-500/20 text-zinc-300 hover:text-red-300 transition"
            >
              <X className="w-3.5 h-3.5" />{" "}
              {hasScriptLines ? "Remove on This Line" : "Remove from Beat"}
            </button>
          )}
        </div>
      )}
    </>
  );
}
