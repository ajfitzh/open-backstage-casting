"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  ChevronDown,
  ChevronUp,
  Music,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  DEMO_PLAY_THE_PLAY_SEQUENCE,
  evaluateShowPlayback,
  getShowTotalDurationMs,
  type ShowSegment,
  type ShowSequence,
} from "@/app/lib/show-playback";

interface ShowSequencerBarProps {
  sequence?: ShowSequence;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}

function segmentAccent(type: ShowSegment["type"]): string {
  switch (type) {
    case "dialogue":
      return "bg-sky-500/20 text-sky-200 border-sky-400/40";
    case "musical_dance":
      return "bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/40";
    case "crew_transition":
      return "bg-amber-500/20 text-amber-200 border-amber-400/40";
    case "curtain_call":
      return "bg-emerald-500/20 text-emerald-200 border-emerald-400/40";
  }
}

export default function ShowSequencerBar({
  sequence = DEMO_PLAY_THE_PLAY_SEQUENCE,
}: ShowSequencerBarProps) {
  const totalDurationMs = useMemo(
    () => getShowTotalDurationMs(sequence),
    [sequence]
  );
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showStagePreview, setShowStagePreview] = useState(true);
  const lastTickRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      lastTickRef.current = null;
      return;
    }

    let rafId = 0;
    const step = (now: number) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = now;
      }
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;

      setElapsedMs((prev) => {
        const next = prev + delta;
        if (next >= totalDurationMs) {
          setIsPlaying(false);
          return totalDurationMs;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDurationMs]);

  const frame = useMemo(
    () => evaluateShowPlayback(sequence, elapsedMs),
    [sequence, elapsedMs]
  );

  const handleTogglePlay = () => {
    if (!isPlaying && elapsedMs >= totalDurationMs) {
      setElapsedMs(0);
    }
    setIsPlaying((prev) => !prev);
  };

  const handleRestart = () => {
    setElapsedMs(0);
    setIsPlaying(true);
  };

  return (
    <section
      aria-label="Play the Play Show Sequencer"
      className="mb-3 rounded-2xl border border-zinc-800 bg-zinc-950/95 px-3 py-2.5 shadow-lg text-zinc-100"
    >
      {/* Controls row */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleTogglePlay}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition"
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{isPlaying ? "Pause Show" : "Play Show"}</span>
        </button>

        <button
          type="button"
          onClick={handleRestart}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition"
          title="Restart demo sequence from 0:00"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Restart</span>
        </button>

        <span className="font-mono text-xs tabular-nums text-zinc-300">
          {formatMs(frame.elapsedMs)} / {formatMs(frame.totalDurationMs)}
        </span>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${segmentAccent(
            frame.activeSegment.type
          )}`}
        >
          {frame.activeSegment.type === "dialogue" && <ScrollText className="h-3 w-3" />}
          {frame.activeSegment.type === "musical_dance" && <Music className="h-3 w-3" />}
          {frame.activeSegment.type === "crew_transition" && <Wrench className="h-3 w-3" />}
          {frame.activeSegment.type === "curtain_call" && <Sparkles className="h-3 w-3" />}
          <span>{frame.activeSegment.label}</span>
        </span>

        {frame.activeDanceMoveId && frame.activeBpm !== null && (
          <span className="rounded-md bg-fuchsia-950/70 border border-fuchsia-700/50 px-2 py-0.5 text-[10.5px] font-mono text-fuchsia-200">
            {frame.activeDanceMoveId} · {frame.activeBpm} BPM · beat {(frame.danceBeat ?? 0) + 1}/4
          </span>
        )}

        <button
          type="button"
          onClick={() => setShowStagePreview((prev) => !prev)}
          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800 transition"
        >
          <span>{showStagePreview ? "Hide Preview" : "Show Preview"}</span>
          {showStagePreview ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </div>

      {/* Scrubber */}
      <div className="mt-2">
        <input
          type="range"
          min={0}
          max={totalDurationMs}
          step={100}
          value={Math.round(frame.elapsedMs)}
          onChange={(e) => setElapsedMs(Number(e.target.value))}
          aria-label="Scrub show timeline"
          className="w-full accent-emerald-500 cursor-pointer"
        />
      </div>

      {/* Active dialogue line */}
      {frame.activeLine && (
        <div className="mt-1.5 rounded-lg border border-sky-800/50 bg-sky-950/40 px-2.5 py-1.5 text-xs">
          <span className="font-bold text-sky-300">{frame.activeLine.speaker}: </span>
          <span className="text-zinc-100">{frame.activeLine.text}</span>
        </div>
      )}

      {/* Live mini stage preview showing cast, stage_crew, and attached prop tokens */}
      {showStagePreview && (
        <div
          aria-label="Show sequence stage preview"
          className="relative mt-2 h-36 w-full overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/90"
        >
          {/* Wings */}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-[10%] border-r border-dashed border-zinc-700/70 bg-zinc-950/60" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-[10%] border-l border-dashed border-zinc-700/70 bg-zinc-950/60" />
          <span className="pointer-events-none absolute left-1 top-1 text-[9px] font-mono uppercase text-zinc-500">
            SL Wing
          </span>
          <span className="pointer-events-none absolute right-1 top-1 text-[9px] font-mono uppercase text-zinc-500">
            SR Wing
          </span>
          <span className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 text-[9px] font-mono uppercase text-zinc-500">
            Downstage / Audience
          </span>

          {/* Prop tokens */}
          {frame.props
            .filter((prop) => prop.visible)
            .map((prop) => (
              <div
                key={prop.id}
                style={{ left: `${prop.x}%`, top: `${prop.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded border border-amber-400/70 bg-amber-950/90 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 shadow"
                title={prop.label}
              >
                <Box className="h-2.5 w-2.5" />
                <span>{prop.kind}</span>
              </div>
            ))}

          {/* Cast & Crew markers */}
          {frame.actors.map((actor) => {
            const isCrew = actor.role === "stage_crew";
            return (
              <div
                key={actor.id}
                style={{ left: `${actor.x}%`, top: `${actor.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              >
                <div
                  style={{ backgroundColor: actor.color }}
                  className={`flex h-6 w-6 items-center justify-center rounded-full border-2 border-zinc-950 text-[9px] font-bold text-zinc-950 shadow ${
                    actor.pose === "bow" ? "scale-y-75" : ""
                  }`}
                  title={`${actor.name} (${actor.role}, ${actor.pose})`}
                >
                  {isCrew ? <Wrench className="h-3 w-3" /> : actor.name.slice(0, 1)}
                </div>
                <span className="mt-0.5 whitespace-nowrap rounded bg-zinc-950/80 px-1 text-[8.5px] font-medium text-zinc-200">
                  {actor.name}
                  {actor.pose === "bow" ? " (bow)" : ""}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
