"use client";

import React, { useState } from "react";
import {
  CheckSquare,
  ExternalLink,
  FlipHorizontal2,
  Music2,
  Pause,
  Play,
  Sparkles,
  Square,
  Users,
  Video,
} from "lucide-react";
import {
  CHOREO_MOVE_LIBRARY,
  MAX_CHOREO_BPM,
  MIN_CHOREO_BPM,
  clampChoreoBpm,
  type ChoreoDirection,
  type ChoreoMoveId,
  type ChoreoRippleOffset,
} from "@/app/lib/choreo-motion-helpers";
import type { BlockingBeat, StageActorMarker } from "./blocking-types";

interface BlockingChoreoPanelProps {
  currentBeat: BlockingBeat;
  stageActors: StageActorMarker[];
  canEdit: boolean;
  choreoIsPlaying: boolean;
  activeCount: 1 | 2 | 3 | 4;
  selectedActorIds: string[];
  onToggleChoreoPlay: () => void;
  onChangeBeatBpm: (bpm: number) => void;
  onChangeBeatCountNotes: (notes: string) => void;
  onChangeBeatReferenceVideoUrl: (url: string) => void;
  onToggleSelectActorId: (personId: string) => void;
  onSelectAllActors: () => void;
  onClearSelectedActors: () => void;
  onApplyBulkChoreo: (options: {
    move: ChoreoMoveId;
    direction: ChoreoDirection;
    rippleStep: ChoreoRippleOffset;
  }) => void;
  defaultExpanded?: boolean;
}

export default function BlockingChoreoPanel({
  currentBeat,
  stageActors,
  canEdit,
  choreoIsPlaying,
  activeCount,
  selectedActorIds,
  onToggleChoreoPlay,
  onChangeBeatBpm,
  onChangeBeatCountNotes,
  onChangeBeatReferenceVideoUrl,
  onToggleSelectActorId,
  onSelectAllActors,
  onClearSelectedActors,
  onApplyBulkChoreo,
  defaultExpanded = false,
}: BlockingChoreoPanelProps) {
  const [selectedMove, setSelectedMove] = useState<ChoreoMoveId>("step_touch");
  const [direction, setDirection] = useState<ChoreoDirection>("right");
  const [rippleStep, setRippleStep] = useState<ChoreoRippleOffset>(0);
  const [expanded, setExpanded] = useState(defaultExpanded);

  const bpm = clampChoreoBpm(currentBeat.bpm);
  const selectedSet = new Set(selectedActorIds);

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2.5 text-zinc-100 space-y-2.5">
      {/* Compact Top Row: BPM Playback Bar + 1-2-3-4 Counter + Expand Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-300">
            <Music2 className="h-3.5 w-3.5" />
            Ensemble Choreo (D4)
          </span>

          <button
            type="button"
            onClick={onToggleChoreoPlay}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              choreoIsPlaying
                ? "bg-purple-600 text-white hover:bg-purple-500"
                : "border border-zinc-700 bg-zinc-950 text-zinc-200 hover:border-purple-500"
            }`}
          >
            {choreoIsPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" /> Pause BPM
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" /> Play BPM
              </>
            )}
          </button>

          {/* Live 1 - 2 - 3 - 4 Count Indicator */}
          <div
            className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1"
            aria-label="Live 4-count beat counter"
          >
            {([1, 2, 3, 4] as const).map((n) => (
              <span
                key={n}
                className={`flex h-5 w-5 items-center justify-center rounded text-[11px] font-mono font-bold transition ${
                  choreoIsPlaying && activeCount === n
                    ? n === 1
                      ? "bg-amber-500 text-zinc-950 shadow"
                      : "bg-purple-500 text-white shadow"
                    : "text-zinc-500"
                }`}
              >
                {n}
              </span>
            ))}
          </div>

          {/* BPM Slider + Numeric Input (60-180) */}
          <div className="flex items-center gap-1.5 text-xs text-zinc-300">
            <input
              type="range"
              min={MIN_CHOREO_BPM}
              max={MAX_CHOREO_BPM}
              value={bpm}
              disabled={!canEdit}
              onChange={(e) => onChangeBeatBpm(Number(e.target.value))}
              className="w-24 accent-purple-500"
              aria-label="Choreography BPM slider"
            />
            <input
              type="number"
              min={MIN_CHOREO_BPM}
              max={MAX_CHOREO_BPM}
              value={bpm}
              disabled={!canEdit}
              onChange={(e) => onChangeBeatBpm(Number(e.target.value))}
              className="w-14 rounded-md border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-xs text-white"
              aria-label="Choreography BPM"
            />
            <span className="text-[11px] text-zinc-500">BPM</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:border-purple-500"
        >
          <Sparkles className="h-3.5 w-3.5 text-purple-400" />
          {expanded ? "Hide Choreo Tools" : `Moves, Ripple & Notes (${selectedActorIds.length} sel)`}
        </button>
      </div>

      {/* Expandable Group Assignment + Count Notes & Reference Video Panel */}
      {expanded && (
        <div className="grid grid-cols-1 gap-3 border-t border-zinc-800 pt-2.5 lg:grid-cols-12">
          {/* Left: Ensemble Multi-Select & Bulk Move Assignment */}
          <div className="space-y-2.5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <Users className="h-3.5 w-3.5 text-purple-400" />
                Select Ensemble Actors ({selectedActorIds.length} / {stageActors.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onSelectAllActors}
                  className="rounded border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-300 hover:border-purple-500"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={onClearSelectedActors}
                  className="rounded border border-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400 hover:text-zinc-200"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Actor Multi-Select Chips */}
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {stageActors.length === 0 ? (
                <span className="text-xs text-zinc-500">
                  Place actors on this beat to assign ensemble choreography.
                </span>
              ) : (
                stageActors.map((actor) => {
                  const isSel = selectedSet.has(actor.personId);
                  return (
                    <button
                      key={actor.personId}
                      type="button"
                      onClick={() => onToggleSelectActorId(actor.personId)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                        isSel
                          ? "border-purple-400 bg-purple-600/30 text-purple-100"
                          : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600"
                      }`}
                    >
                      {isSel ? (
                        <CheckSquare className="h-3 w-3 text-purple-300" />
                      ) : (
                        <Square className="h-3 w-3 text-zinc-600" />
                      )}
                      <span>{actor.shortLabel}</span>
                      {actor.choreoMove && actor.choreoMove !== "idle" && (
                        <span className="rounded bg-zinc-800 px-1 text-[9px] text-purple-300">
                          {actor.choreoMove.replace("_", " ")}
                          {actor.choreoDirection === "left" ? " L" : " R"}
                          {actor.choreoRippleOffset ? ` +${actor.choreoRippleOffset}` : ""}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {/* Move Preset, Mirror Direction, Ripple Stagger, Bulk Apply */}
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <select
                  value={selectedMove}
                  onChange={(e) => setSelectedMove(e.target.value as ChoreoMoveId)}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                >
                  {CHOREO_MOVE_LIBRARY.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setDirection((d) => (d === "right" ? "left" : "right"))}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-purple-500"
                  title="Mirror Left / Right"
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5 text-purple-400" />
                  {direction === "right" ? "Right Lead" : "Left Mirror"}
                </button>

                <select
                  value={rippleStep}
                  onChange={(e) => setRippleStep(Number(e.target.value) as ChoreoRippleOffset)}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
                  title="Canon / Ripple Stagger"
                >
                  <option value={0}>Ripple: 0 (Unison)</option>
                  <option value={1}>Ripple: 1-count Canon</option>
                  <option value={2}>Ripple: 2-count Canon</option>
                </select>

                <button
                  type="button"
                  disabled={selectedActorIds.length === 0}
                  onClick={() =>
                    onApplyBulkChoreo({
                      move: selectedMove,
                      direction,
                      rippleStep,
                    })
                  }
                  className="rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-35"
                >
                  Apply to Selected ({selectedActorIds.length})
                </button>
              </div>
            )}
          </div>

          {/* Right: Compact Count Notes & Reference Video URL */}
          <div className="space-y-2 lg:col-span-5">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Count Notes (Beat)
              </span>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={currentBeat.countNotes || ""}
                onChange={(e) => onChangeBeatCountNotes(e.target.value)}
                placeholder="e.g. 1-4 Step-Touch R, 5-8 Jazz Square w/ 1-count ripple downstage..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-100 placeholder-zinc-600 focus:border-purple-500 focus:outline-none"
              />
            </label>

            <div className="flex items-center gap-1.5">
              <Video className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <input
                type="url"
                disabled={!canEdit}
                value={currentBeat.referenceVideoUrl || ""}
                onChange={(e) => onChangeBeatReferenceVideoUrl(e.target.value)}
                placeholder="Reference rehearsal video URL (YouTube / Drive / Spaces)..."
                className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-100 placeholder-zinc-600 focus:border-purple-500 focus:outline-none"
              />
              {currentBeat.referenceVideoUrl?.trim() && (
                <a
                  href={currentBeat.referenceVideoUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-purple-300 hover:border-purple-400"
                >
                  Open
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
