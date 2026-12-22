"use client";

import React, { useMemo } from "react";
import {
  Clock,
  Music,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  SkipForward,
} from "lucide-react";
import {
  type MusicXmlSyncState,
  formatMeasureBeatBadge,
  secondsToMeasureBeat,
} from "@/app/lib/musicxml-sync";
import type {
  BlockingBeat,
  PlaybackPacingMode,
  PlaybackSpeed,
  SceneTimeline,
} from "../blocking-types";
import {
  clamp,
  type evaluateSceneMovementMetrics,
  formatTimecodeMMSS,
  sampleTimelineAtTime,
} from "../blocking-math";

type SceneMovementSummary = ReturnType<typeof evaluateSceneMovementMetrics>;

export interface BlockingTransportBarProps {
  beats: BlockingBeat[];
  pacingMode: PlaybackPacingMode;
  advanceManualCue: () => void;
  togglePlayPause: () => void;
  sceneTimeline: SceneTimeline;
  isHoldingCue: boolean;
  isPlaying: boolean;
  resetPlayhead: () => void;
  handleChangePacingMode: (mode: PlaybackPacingMode) => void;
  playbackSpeed: PlaybackSpeed;
  setPlaybackSpeed: (speed: PlaybackSpeed) => void;
  readThroughOpen: boolean;
  setReadThroughOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isContinuousTimelineActive: boolean;
  timelineSample: ReturnType<typeof sampleTimelineAtTime>;
  safeBeatIndex: number;
  clampedPlayheadSec: number;
  setIsPlaying: (playing: boolean) => void;
  stopAudio: () => void;
  setIsHoldingCue: (holding: boolean) => void;
  manualStopAtSecRef: React.MutableRefObject<number | null>;
  setIsScrubbingTimeline: (scrubbing: boolean) => void;
  playheadRef: React.MutableRefObject<number>;
  setPlayheadSec: (sec: number) => void;
  selectBeatAndSyncScript: (index: number) => void;
  sceneMovement: SceneMovementSummary;
  jumpToBeat: (index: number) => void;
  musicXmlSync?: MusicXmlSyncState;
  bubblesEnabled?: boolean;
  onToggleBubbles?: () => void;
  readAloudEnabled?: boolean;
  onToggleReadAloud?: () => void;
}

export function BlockingTransportBar({
  beats,
  pacingMode,
  advanceManualCue,
  togglePlayPause,
  sceneTimeline,
  isHoldingCue,
  isPlaying,
  resetPlayhead,
  handleChangePacingMode,
  playbackSpeed,
  setPlaybackSpeed,
  readThroughOpen,
  setReadThroughOpen,
  isContinuousTimelineActive,
  timelineSample,
  safeBeatIndex,
  clampedPlayheadSec,
  setIsPlaying,
  stopAudio,
  setIsHoldingCue,
  manualStopAtSecRef,
  setIsScrubbingTimeline,
  playheadRef,
  setPlayheadSec,
  selectBeatAndSyncScript,
  sceneMovement,
  jumpToBeat,
  musicXmlSync,
  bubblesEnabled = true,
  onToggleBubbles,
  readAloudEnabled = false,
  onToggleReadAloud,
}: BlockingTransportBarProps) {
  const liveMusicPos = useMemo(
    () => (musicXmlSync ? secondsToMeasureBeat(musicXmlSync, clampedPlayheadSec) : null),
    [musicXmlSync, clampedPlayheadSec]
  );

  const activeBeatIndex = isContinuousTimelineActive ? timelineSample.beatIndex : safeBeatIndex;
  const activeBeat = beats[activeBeatIndex] ?? beats[0];
  const hasActiveBeatChoreo = Boolean(
    activeBeat &&
      (typeof activeBeat.bpm === "number" ||
        Object.values(activeBeat.positions ?? {}).some((p) => Boolean(p.choreoMove)))
  );

  if (beats.length === 0) return null;

  return (
    <div className="sticky top-0 z-20 rounded-xl bg-zinc-900/95 backdrop-blur border border-zinc-800 px-3 py-2 space-y-2 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={resetPlayhead}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-zinc-300 hover:text-zinc-100 border border-zinc-800 text-xs font-semibold transition"
            title="Restart from Beat 1 (R)"
            aria-label="Restart"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Restart</span>
          </button>

          <button
            type="button"
            onClick={pacingMode === "manual" ? advanceManualCue : togglePlayPause}
            disabled={sceneTimeline.totalDurationSec <= 0}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition disabled:opacity-40 ${
              pacingMode === "manual" && isHoldingCue
                ? "bg-amber-500 text-zinc-950 border-amber-300 shadow-sm"
                : isPlaying
                  ? "bg-amber-500/20 text-amber-200 border-amber-500/45"
                  : "bg-zinc-950 hover:bg-zinc-800 text-zinc-100 border-zinc-700"
            }`}
            title={
              pacingMode === "manual"
                ? "Advance to next cue (Space)"
                : isPlaying
                  ? "Pause (Space)"
                  : "Play (Space)"
            }
          >
            {pacingMode === "manual" ? (
              <>
                <SkipForward className="w-3.5 h-3.5" />
                <span>
                  {isHoldingCue ? "GO Cue" : isPlaying ? "Next Cue" : "GO Cue"}
                </span>
              </>
            ) : isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play</span>
              </>
            )}
          </button>

          {hasActiveBeatChoreo && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-500/15 text-purple-200 border border-purple-500/35 text-[10px] font-mono font-bold"
              title="Active beat choreography tempo"
            >
              <Music className="w-3 h-3 text-purple-300" />
              <span>{activeBeat?.bpm ?? 112} BPM</span>
            </span>
          )}

          {/* Pacing Mode Toggle: Auto | Manual Cue */}
          <div
            role="group"
            aria-label="Pacing Mode"
            className="inline-flex items-center p-0.5 rounded-lg bg-zinc-950 border border-zinc-800"
          >
            <button
              type="button"
              onClick={() => handleChangePacingMode("auto")}
              aria-pressed={pacingMode === "auto"}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition ${
                pacingMode === "auto"
                  ? "bg-amber-500 text-zinc-950"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Auto: play continuously across beats using durations & WPM estimates"
            >
              Auto
            </button>
            <button
              type="button"
              onClick={() => handleChangePacingMode("manual")}
              aria-pressed={pacingMode === "manual"}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition ${
                pacingMode === "manual"
                  ? "bg-amber-500 text-zinc-950"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
              title="Manual Cue: play each beat transition and hold at the boundary until you press Space"
            >
              Manual Cue
            </button>
          </div>

          {/* Playback Speed Selector: 0.5x | 1x | 2x */}
          <div
            role="group"
            aria-label="Playback Speed"
            className="inline-flex items-center p-0.5 rounded-lg bg-zinc-950 border border-zinc-800"
          >
            {([0.5, 1, 2] as const).map((speed) => (
              <button
                key={speed}
                type="button"
                onClick={() => setPlaybackSpeed(speed)}
                aria-pressed={playbackSpeed === speed}
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold transition ${
                  playbackSpeed === speed
                    ? "bg-amber-500 text-zinc-950"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
                title={`Playback speed ${speed}x`}
              >
                {speed}x
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setReadThroughOpen((open) => !open)}
            aria-pressed={readThroughOpen}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
              readThroughOpen
                ? "bg-amber-500/20 text-amber-200 border-amber-400/50"
                : "bg-zinc-950 hover:bg-zinc-800 text-zinc-300 border-zinc-800"
            }`}
            title="Toggle Live Read-Through Script Teleprompter"
          >
            <ScrollText className="w-3 h-3" />
            <span>Read-Through</span>
          </button>

          {onToggleBubbles && (
            <button
              type="button"
              onClick={onToggleBubbles}
              aria-pressed={bubblesEnabled}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                bubblesEnabled
                  ? "bg-emerald-500/15 text-emerald-200 border-emerald-500/40"
                  : "bg-zinc-950 hover:bg-zinc-800 text-zinc-400 border-zinc-800"
              }`}
              title="Toggle on-stage speech bubbles during dialogue playback"
            >
              <span>Bubbles: {bubblesEnabled ? "On" : "Off"}</span>
            </button>
          )}

          {onToggleReadAloud && (
            <button
              type="button"
              onClick={onToggleReadAloud}
              aria-pressed={readAloudEnabled}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                readAloudEnabled
                  ? "bg-blue-500/20 text-blue-200 border-blue-400/50"
                  : "bg-zinc-950 hover:bg-zinc-800 text-zinc-400 border-zinc-800"
              }`}
              title="Read dialogue lines aloud using browser text-to-speech"
            >
              <span>{readAloudEnabled ? "Read Aloud: On" : "Read Lines Aloud"}</span>
            </button>
          )}
        </div>

        {/* Live Scene Timer: Elapsed / Total · Beat X of N · Holding Pill */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-300 tabular-nums shrink-0">
          {liveMusicPos && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-200 border border-emerald-500/40"
              title={`Synced MusicXML position · ${liveMusicPos.timeSignature.beats}/${liveMusicPos.timeSignature.beatType} @ ${liveMusicPos.tempoBpm} BPM`}
            >
              <Music className="w-3 h-3 text-emerald-400" />
              <span>{formatMeasureBeatBadge(liveMusicPos)}</span>
              {liveMusicPos.activeRehearsalMark && (
                <span className="text-emerald-300">[{liveMusicPos.activeRehearsalMark}]</span>
              )}
            </span>
          )}
          {isHoldingCue && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-sans font-bold bg-amber-500/20 text-amber-200 border border-amber-400/50 animate-pulse">
              Holding on Cue
            </span>
          )}
          <span className="text-[10px] font-sans font-semibold text-zinc-400">
            Beat{" "}
            {(isContinuousTimelineActive ? timelineSample.beatIndex : safeBeatIndex) + 1} of{" "}
            {beats.length}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3 h-3 text-zinc-500" />
            <span>
              {formatTimecodeMMSS(clampedPlayheadSec)} /{" "}
              {formatTimecodeMMSS(sceneTimeline.totalDurationSec)}
            </span>
          </span>
        </div>
      </div>

      {/* Continuous Timeline Scrubber */}
      <input
        type="range"
        aria-label="Scene Timeline Scrubber"
        min={0}
        max={Math.max(0.1, sceneTimeline.totalDurationSec)}
        step={0.05}
        value={clampedPlayheadSec}
        onChange={(e) => {
          const nextSec = clamp(Number(e.target.value), 0, sceneTimeline.totalDurationSec);
          setIsPlaying(false);
          stopAudio();
          setIsHoldingCue(false);
          manualStopAtSecRef.current = null;
          setIsScrubbingTimeline(true);
          playheadRef.current = nextSec;
          setPlayheadSec(nextSec);
          const sampled = sampleTimelineAtTime(sceneTimeline, nextSec);
          selectBeatAndSyncScript(sampled.beatIndex);
        }}
        onPointerUp={() => setIsScrubbingTimeline(false)}
        className="w-full h-1.5 accent-amber-400 bg-zinc-800 rounded-lg cursor-pointer"
      />

      {/* Beat Pills with Duration & Fast-Cross Status Dots */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        {beats.map((b, idx) => {
          const timing = sceneTimeline.beats[idx];
          const isActive = isContinuousTimelineActive
            ? timelineSample.beatIndex === idx
            : safeBeatIndex === idx;
          const outgoingMetrics = Object.values(sceneMovement.outgoingByBeat[idx] ?? {});
          const hasSprint = outgoingMetrics.some((m) => m.paceTier === "sprint");
          const hasBrisk = !hasSprint && outgoingMetrics.some((m) => m.paceTier === "brisk");

          return (
            <button
              key={b.id}
              type="button"
              onClick={() => jumpToBeat(idx)}
              className={`inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded border transition shrink-0 ${
                isActive
                  ? "bg-amber-500/20 text-amber-200 border-amber-500/40 font-bold"
                  : hasSprint
                    ? "bg-red-500/10 text-red-300 border-red-500/35 hover:bg-red-500/20"
                    : hasBrisk
                      ? "bg-amber-500/10 text-amber-300/90 border-amber-500/25 hover:bg-amber-500/20"
                      : "bg-zinc-950/60 text-zinc-400 border-zinc-800 hover:text-zinc-200"
              }`}
              title={`${b.label || `Beat ${idx + 1}`} · ${
                timing ? `${timing.isEstimated ? "~" : ""}${timing.durationSec.toFixed(1)}s` : ""
              }${hasSprint ? " · Fast/impossible cross warning" : hasBrisk ? " · Brisk cross" : ""}`}
            >
              <span>B{idx + 1}</span>
              {timing && (
                <span className="text-[9px] opacity-75">
                  {timing.isEstimated ? "~" : ""}
                  {timing.durationSec.toFixed(1)}s
                </span>
              )}
              {hasSprint && <span className="w-1.5 h-1.5 rounded-full bg-red-400" />}
              {hasBrisk && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
