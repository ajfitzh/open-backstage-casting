"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Lightbulb,
  ScrollText,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react";
import type { BlockingTeleprompterPanelProps } from "./blocking-types";
import { clamp, formatTimecodeMMSS } from "./blocking-math";

export default function BlockingTeleprompterPanel({
  beats,
  timeline,
  activeBeatIndex,
  beatProgress,
  playheadSec,
  movementMetrics,
  pacingMode,
  isPlaying,
  isHoldingCue,
  onJumpToBeat,
  onAdvanceManualCue,
  onClose,
}: BlockingTeleprompterPanelProps) {
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const [mobileCollapsed, setMobileCollapsed] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const programmaticScrollUntilRef = useRef(0);

  const scrollActiveCardIntoView = useCallback((targetIndex: number) => {
    const container = listRef.current;
    const el = cardRefs.current[targetIndex];
    if (!container || !el || container.clientHeight === 0) return;
    programmaticScrollUntilRef.current = performance.now() + 750;
    const targetTop =
      el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
  }, []);

  useEffect(() => {
    if (autoScrollPaused || mobileCollapsed) return;
    scrollActiveCardIntoView(activeBeatIndex);
  }, [activeBeatIndex, autoScrollPaused, mobileCollapsed, scrollActiveCardIntoView]);

  const handleManualScrollIntent = () => {
    if (performance.now() <= programmaticScrollUntilRef.current) return;
    if (!autoScrollPaused) {
      setAutoScrollPaused(true);
    }
  };

  const handleRecenter = () => {
    setAutoScrollPaused(false);
    scrollActiveCardIntoView(activeBeatIndex);
  };

  const clampedProgress = clamp(beatProgress, 0, 1);

  return (
    <aside
      aria-label="Live Read-Through Teleprompter"
      className="flex flex-col rounded-2xl bg-zinc-950/95 border border-zinc-800 shadow-xl overflow-hidden lg:h-full lg:max-h-[calc(100vh-11rem)]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-zinc-900/90 border-b border-zinc-800 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <ScrollText className="w-4 h-4 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-100 truncate">
                Read-Through
              </h2>
              {isHoldingCue && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/50 animate-pulse">
                  Holding on Cue
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-400 tabular-nums">
              <Clock className="w-2.5 h-2.5 text-zinc-500" />
              <span>
                {formatTimecodeMMSS(playheadSec)} /{" "}
                {formatTimecodeMMSS(timeline.totalDurationSec)}
              </span>
              <span className="text-zinc-600">·</span>
              <span>
                Beat {beats.length > 0 ? activeBeatIndex + 1 : 0} of {beats.length}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {autoScrollPaused && (
            <button
              type="button"
              onClick={handleRecenter}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-400/45 transition"
              title="Re-engage teleprompter auto-scroll on active beat"
            >
              <Crosshair className="w-3 h-3" />
              <span>Recenter</span>
            </button>
          )}

          {pacingMode === "manual" && onAdvanceManualCue && beats.length > 1 && (
            <button
              type="button"
              onClick={onAdvanceManualCue}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                isHoldingCue
                  ? "bg-amber-500 text-zinc-950 border-amber-300 shadow-sm"
                  : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700"
              }`}
              title="Advance to next cue (Space)"
            >
              <SkipForward className="w-3 h-3" />
              <span>GO</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileCollapsed((c) => !c)}
            className="lg:hidden p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
            aria-expanded={!mobileCollapsed}
            title={mobileCollapsed ? "Expand Teleprompter" : "Collapse Teleprompter"}
          >
            {mobileCollapsed ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
              title="Hide Read-Through Teleprompter"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Beat Cue Cards */}
      <div
        ref={listRef}
        onWheel={handleManualScrollIntent}
        onTouchMove={handleManualScrollIntent}
        onScroll={handleManualScrollIntent}
        className={`${
          mobileCollapsed ? "hidden lg:flex" : "flex"
        } relative flex-1 flex-col gap-2.5 p-3 overflow-y-auto max-h-[380px] lg:max-h-none scroll-smooth`}
      >
        {beats.length === 0 ? (
          <div className="py-10 text-center text-xs text-zinc-500">
            No beats in this scene yet.
          </div>
        ) : (
          beats.map((beat, idx) => {
            const timing = timeline.beats[idx];
            const isCompleted = idx < activeBeatIndex;
            const isActive = idx === activeBeatIndex;
            const isOnDeck = idx === activeBeatIndex + 1;

            const outgoingPaceWarnings = Object.values(
              movementMetrics.outgoingByBeat[idx] ?? {}
            ).filter((m) => m.paceTier === "brisk" || m.paceTier === "sprint");

            const fixtureOverrides = beat.fixtureOverrides ?? [];

            return (
              <button
                key={beat.id}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => onJumpToBeat(idx)}
                className={`relative w-full text-left rounded-xl border p-3 transition-all overflow-hidden focus:outline-none focus:ring-2 focus:ring-amber-400/70 ${
                  isActive
                    ? "bg-zinc-900 border-amber-400/75 ring-1 ring-amber-400/30 shadow-lg shadow-amber-950/30"
                    : isOnDeck
                    ? "bg-zinc-900/75 border-sky-500/40 hover:border-sky-400/65"
                    : isCompleted
                    ? "bg-zinc-950/60 border-zinc-800/70 opacity-50 hover:opacity-85"
                    : "bg-zinc-950/85 border-zinc-800 hover:border-zinc-700"
                }`}
              >
                {/* Top Metadata Row */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                        isActive
                          ? "bg-amber-500 text-zinc-950"
                          : isOnDeck
                          ? "bg-sky-500/20 text-sky-200 border border-sky-400/40"
                          : "bg-zinc-800 text-zinc-300"
                      }`}
                    >
                      B{idx + 1}
                    </span>
                    <span
                      className={`text-xs font-bold truncate ${
                        isActive ? "text-white" : "text-zinc-300"
                      }`}
                    >
                      {beat.label || `Beat ${idx + 1}`}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isActive && (
                      <span
                        className={`text-[9.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full ${
                          isHoldingCue
                            ? "bg-amber-500/25 text-amber-200 border border-amber-400/50"
                            : isPlaying
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                            : "bg-amber-500/15 text-amber-300 border border-amber-500/35"
                        }`}
                      >
                        {isHoldingCue ? "Holding" : isPlaying ? "Live" : "Active"}
                      </span>
                    )}
                    {isOnDeck && (
                      <span className="text-[9.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-200 border border-sky-400/40">
                        On Deck
                      </span>
                    )}
                    {timing && (
                      <>
                        <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                          {formatTimecodeMMSS(timing.startTimeSec)}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-950/90 border border-zinc-800 text-zinc-300 tabular-nums">
                          {timing.isEstimated
                            ? `~${timing.durationSec.toFixed(1)}s est`
                            : `${timing.durationSec.toFixed(1)}s`}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Large Readable Cue Line */}
                {beat.cueLine?.trim() ? (
                  <p
                    className={`leading-snug tracking-tight ${
                      isActive
                        ? "text-base sm:text-[17px] font-semibold text-white"
                        : isOnDeck
                        ? "text-sm font-semibold text-zinc-100"
                        : "text-sm font-medium text-zinc-300"
                    }`}
                  >
                    &ldquo;{beat.cueLine.trim()}&rdquo;
                  </p>
                ) : (
                  <p className="text-xs italic text-zinc-500">
                    No cue line entered for this beat.
                  </p>
                )}

                {/* Secondary Blocking Notes */}
                {beat.notes?.trim() && (
                  <p
                    className={`mt-1.5 text-xs leading-relaxed ${
                      isActive ? "text-zinc-300" : "text-zinc-400"
                    }`}
                  >
                    {beat.notes.trim()}
                  </p>
                )}

                {/* Inline Lighting Override & Pace Warning Badges */}
                {(beat.lightingCue?.trim() ||
                  fixtureOverrides.length > 0 ||
                  outgoingPaceWarnings.length > 0) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {beat.lightingCue?.trim() && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        <Lightbulb className="w-2.5 h-2.5" />
                        <span>{beat.lightingCue.trim()}</span>
                      </span>
                    )}

                    {fixtureOverrides.map((ov) => (
                      <span
                        key={`${beat.id}-fx-${ov.fixtureId}`}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-violet-500/15 text-violet-200 border border-violet-400/35"
                      >
                        <Sparkles className="w-2.5 h-2.5 text-violet-300" />
                        <span>
                          {ov.fixtureId}
                          {ov.effect && ov.effect.type !== "steady"
                            ? ` · ${ov.effect.type}`
                            : ` · ${Math.round(ov.intensity * 100)}%`}
                        </span>
                      </span>
                    ))}

                    {outgoingPaceWarnings.map((metric) => {
                      const isSprint = metric.paceTier === "sprint";
                      return (
                        <span
                          key={`${beat.id}-pace-${metric.personId}`}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${
                            isSprint
                              ? "bg-red-500/20 text-red-200 border-red-500/50"
                              : "bg-amber-500/20 text-amber-200 border-amber-500/40"
                          }`}
                          title={metric.warning ?? undefined}
                        >
                          <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                          <span>
                            {metric.actorName}: {metric.speedFtPerSec.toFixed(1)} ft/s
                          </span>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Thin Active Progress Bar along Bottom Edge */}
                {isActive && (
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-zinc-800">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        isHoldingCue ? "bg-amber-400 animate-pulse" : "bg-amber-400"
                      }`}
                      style={{
                        width: `${Math.round(clampedProgress * 100)}%`,
                      }}
                    />
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Footer Shortcut Hint */}
      <div
        className={`${
          mobileCollapsed ? "hidden lg:flex" : "flex"
        } items-center justify-between gap-2 px-3 py-1.5 bg-zinc-900/70 border-t border-zinc-800 text-[10px] text-zinc-500 shrink-0`}
      >
        <span>
          <kbd className="px-1 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
            Space
          </kbd>{" "}
          {pacingMode === "manual" ? "GO / Next Cue" : "Play/Pause"}
        </span>
        <span>
          <kbd className="px-1 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
            ←/→
          </kbd>{" "}
          Beats ·{" "}
          <kbd className="px-1 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
            R
          </kbd>{" "}
          Reset
        </span>
      </div>
    </aside>
  );
}
