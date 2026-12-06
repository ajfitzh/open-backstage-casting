"use client";

import React from "react";
import {
  AlertTriangle,
  Check,
  Headphones,
  Mic,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { ScriptCharacter } from "@/src/types/script";
import {
  COLDREAD_PACING_PRESETS,
  COLDREAD_SPEECH_RATE_PRESETS,
  type ColdReadAdvanceMode,
  type ColdReadQueueItem,
  type ColdReadScopeMode,
  type ColdReadSessionState,
} from "@/app/lib/script-coldread";

export interface ScriptColdReadToolbarProps {
  state: ColdReadSessionState;
  queueLength: number;
  currentItem: ColdReadQueueItem | null;
  currentSpeakerLabel: string | null;
  currentVoiceName: string | null;
  assignedVoiceCount: number;
  speechSupported: boolean;
  characters: readonly ScriptCharacter[];
  selectedCharacterId: string;
  onToggleEnabled: () => void;
  onCharacterChange: (characterId: string) => void;
  onPlayPause: () => void;
  onAdvanceTurn: () => void;
  onSkipPrevious: () => void;
  onSkipNext: () => void;
  onReplayCue: () => void;
  onRestart: () => void;
  onScopeModeChange: (mode: ColdReadScopeMode) => void;
  onAdvanceModeChange: (mode: ColdReadAdvanceMode) => void;
  onIncludeStageDirectionsChange: (include: boolean) => void;
  onSpeechRateChange: (rate: number) => void;
  onPacingMultiplierChange: (multiplier: number) => void;
}

function formatSeconds(ms: number): string {
  const sec = Math.max(0, ms) / 1000;
  return `${sec.toFixed(1)}s`;
}

export default function ScriptColdReadToolbar({
  state,
  queueLength,
  currentItem,
  currentSpeakerLabel,
  currentVoiceName,
  assignedVoiceCount,
  speechSupported,
  characters,
  selectedCharacterId,
  onToggleEnabled,
  onCharacterChange,
  onPlayPause,
  onAdvanceTurn,
  onSkipPrevious,
  onSkipNext,
  onReplayCue,
  onRestart,
  onScopeModeChange,
  onAdvanceModeChange,
  onIncludeStageDirectionsChange,
  onSpeechRateChange,
  onPacingMultiplierChange,
}: ScriptColdReadToolbarProps) {
  const isPlaying =
    state.status === "speaking_cue" || state.status === "waiting_for_actor";
  const isActorTurn = state.status === "waiting_for_actor";
  const isSpeakingCue = state.status === "speaking_cue";
  const isCompleted = state.status === "completed";

  const countdownPercent =
    isActorTurn && state.actorTotalMs > 0
      ? Math.max(
          0,
          Math.min(100, Math.round((state.actorRemainingMs / state.actorTotalMs) * 100))
        )
      : 0;

  const positionLabel =
    queueLength > 0 && state.currentQueueIndex >= 0
      ? `${Math.min(state.currentQueueIndex + 1, queueLength)} / ${queueLength}`
      : "0 / 0";

  return (
    <section
      data-testid="script-coldread-toolbar"
      aria-label="ColdRead TTS Scene Partner controls"
      className={`rounded-2xl border px-3.5 py-2.5 transition-colors space-y-2.5 ${
        state.enabled
          ? isActorTurn
            ? "bg-amber-950/25 border-amber-400/50"
            : "bg-cyan-950/20 border-cyan-500/35"
          : "bg-zinc-950/75 border-white/10"
      }`}
    >
      {/* Top row: mode toggle, character picker, transport controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="script-coldread-toggle"
            aria-pressed={state.enabled}
            onClick={onToggleEnabled}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
              state.enabled
                ? "bg-cyan-500 text-zinc-950 border-cyan-400 shadow-sm"
                : "bg-zinc-900 text-zinc-200 border-white/10 hover:border-white/25"
            }`}
            title="Toggle ColdRead TTS Scene Partner mode"
          >
            <Headphones size={13} />
            <span>
              {state.enabled ? "ColdRead Active" : "ColdRead / Scene Partner"}
            </span>
          </button>

          {state.enabled && characters.length > 0 && (
            <select
              aria-label="ColdRead actor character"
              data-testid="script-coldread-character-select"
              value={selectedCharacterId}
              onChange={(e) => onCharacterChange(e.target.value)}
              className="rounded-xl bg-zinc-900 border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white focus:outline-none focus:ring-1 focus:ring-cyan-400"
            >
              {characters.map((character) => (
                <option key={character.id} value={character.id}>
                  Playing as: {character.scriptName}
                </option>
              ))}
            </select>
          )}
        </div>

        {state.enabled && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="script-coldread-prev"
              onClick={onSkipPrevious}
              disabled={queueLength === 0 || state.currentQueueIndex <= 0}
              title="Previous queue line"
              className="inline-flex items-center justify-center p-1.5 rounded-xl border border-white/10 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <SkipBack size={13} />
            </button>

            <button
              type="button"
              data-testid="script-coldread-play-pause"
              onClick={onPlayPause}
              disabled={queueLength === 0}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                isPlaying
                  ? "bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30"
                  : "bg-emerald-500 text-zinc-950 border-emerald-400 hover:bg-emerald-400"
              }`}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
              <span>
                {isPlaying ? "Pause" : isCompleted ? "Run Again" : "Play"}
              </span>
            </button>

            <button
              type="button"
              data-testid="script-coldread-next"
              onClick={onSkipNext}
              disabled={
                queueLength === 0 || state.currentQueueIndex >= queueLength - 1
              }
              title="Next queue line"
              className="inline-flex items-center justify-center p-1.5 rounded-xl border border-white/10 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <SkipForward size={13} />
            </button>

            <button
              type="button"
              data-testid="script-coldread-replay-cue"
              onClick={onReplayCue}
              disabled={queueLength === 0}
              title="Replay cue line (R)"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-white/10 bg-zinc-900 text-[11px] font-bold text-zinc-200 hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              <RotateCcw size={12} />
              <span>Replay Cue</span>
            </button>

            <button
              type="button"
              data-testid="script-coldread-restart"
              onClick={onRestart}
              disabled={queueLength === 0}
              title="Restart from top of scene"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-white/10 bg-zinc-900 text-[11px] font-bold text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              Restart
            </button>

            <span
              data-testid="script-coldread-position"
              className="rounded-lg bg-zinc-900 border border-white/10 px-2 py-1 text-[11px] font-mono font-bold tabular-nums text-zinc-300"
            >
              {positionLabel}
            </span>
          </div>
        )}
      </div>

      {/* Speech unavailable notice */}
      {state.enabled && !speechSupported && (
        <div
          data-testid="script-coldread-unsupported-notice"
          className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200"
        >
          <AlertTriangle size={14} className="shrink-0 text-amber-400" />
          <span>
            Browser speech synthesis (<code>speechSynthesis</code>) is
            unavailable here. ColdRead will still highlight cues and run your
            turn countdowns silently.
          </span>
        </div>
      )}

      {/* Active Turn Banner */}
      {state.enabled && isActorTurn && currentItem && (
        <div
          data-testid="script-coldread-your-turn"
          role="status"
          aria-live="polite"
          className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2.5 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 text-zinc-950 animate-pulse">
                <Mic size={13} />
              </span>
              <div className="text-xs">
                <span className="font-black uppercase tracking-wider text-amber-200">
                  Your Turn
                </span>
                {currentItem.isUnison && (
                  <span className="ml-2 px-1.5 py-0.5 rounded bg-purple-500/25 border border-purple-400/40 text-[10px] font-bold text-purple-200">
                    Unison
                  </span>
                )}
                <span className="ml-2 text-zinc-300 font-medium">
                  {state.advanceMode === "auto_timer"
                    ? `Speak aloud · ${formatSeconds(state.actorRemainingMs)} left`
                    : "Speak aloud, then press Space or Next"}
                </span>
              </div>
            </div>

            <button
              type="button"
              data-testid="script-coldread-done-next"
              onClick={onAdvanceTurn}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-[11px] font-black uppercase tracking-wider shadow-sm transition-colors"
            >
              <Check size={13} />
              <span>I&apos;m Done / Next</span>
            </button>
          </div>

          {state.advanceMode === "auto_timer" && (
            <div className="h-1.5 w-full rounded-full bg-zinc-900/90 overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-[width] duration-100 ease-linear"
                style={{ width: `${countdownPercent}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Speaking Cue Status Banner */}
      {state.enabled && isSpeakingCue && currentItem && (
        <div
          data-testid="script-coldread-speaking-cue"
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Volume2 size={14} className="shrink-0 text-cyan-300 animate-pulse" />
            <span className="font-black uppercase tracking-wider text-cyan-200 shrink-0">
              {currentItem.role === "stage_direction"
                ? "Stage Direction"
                : currentSpeakerLabel || "Cue"}
            </span>
            <span className="text-zinc-300 truncate max-w-md">
              {currentItem.speechText}
            </span>
          </div>
          {currentVoiceName && (
            <span className="text-[10px] font-mono text-cyan-300/80 shrink-0">
              Voice: {currentVoiceName}
            </span>
          )}
        </div>
      )}

      {/* Completed Banner */}
      {state.enabled && isCompleted && (
        <div
          data-testid="script-coldread-completed"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
        >
          <span className="font-bold">
            Scene complete · {state.completedTurns} actor turn
            {state.completedTurns === 1 ? "" : "s"} practiced.
          </span>
          <button
            type="button"
            onClick={onRestart}
            className="px-2.5 py-1 rounded-lg bg-emerald-500 text-zinc-950 font-black text-[10px] uppercase tracking-wider hover:bg-emerald-400"
          >
            Run Again
          </button>
        </div>
      )}

      {/* Settings row */}
      {state.enabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            {/* Scope mode */}
            <div
              role="group"
              aria-label="ColdRead scope mode"
              className="inline-flex items-center p-0.5 rounded-xl bg-zinc-950 border border-white/10"
            >
              <button
                type="button"
                data-testid="script-coldread-scope-full"
                aria-pressed={state.scopeMode === "full_scene"}
                onClick={() => onScopeModeChange("full_scene")}
                className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                  state.scopeMode === "full_scene"
                    ? "bg-cyan-500 text-zinc-950"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Full Scene
              </button>
              <button
                type="button"
                data-testid="script-coldread-scope-cue"
                aria-pressed={state.scopeMode === "cue_only"}
                onClick={() => onScopeModeChange("cue_only")}
                className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                  state.scopeMode === "cue_only"
                    ? "bg-cyan-500 text-zinc-950"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Cue-Only
              </button>
            </div>

            {/* Advance mode */}
            <div
              role="group"
              aria-label="Actor line advance mode"
              className="inline-flex items-center p-0.5 rounded-xl bg-zinc-950 border border-white/10"
            >
              <button
                type="button"
                data-testid="script-coldread-advance-auto"
                aria-pressed={state.advanceMode === "auto_timer"}
                onClick={() => onAdvanceModeChange("auto_timer")}
                className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                  state.advanceMode === "auto_timer"
                    ? "bg-amber-500 text-zinc-950"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Auto Timer
              </button>
              <button
                type="button"
                data-testid="script-coldread-advance-manual"
                aria-pressed={state.advanceMode === "manual"}
                onClick={() => onAdvanceModeChange("manual")}
                className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                  state.advanceMode === "manual"
                    ? "bg-amber-500 text-zinc-950"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Manual Next
              </button>
            </div>

            {/* Stage directions toggle */}
            <button
              type="button"
              data-testid="script-coldread-stage-directions"
              aria-pressed={state.includeStageDirections}
              onClick={() =>
                onIncludeStageDirectionsChange(!state.includeStageDirections)
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-colors ${
                state.includeStageDirections
                  ? "bg-indigo-500/20 border-indigo-400/50 text-indigo-200"
                  : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white"
              }`}
            >
              {state.includeStageDirections ? (
                <Volume2 size={11} />
              ) : (
                <VolumeX size={11} />
              )}
              <span>
                Stage Dir: {state.includeStageDirections ? "Speak" : "Skip"}
              </span>
            </button>

            {/* Speech rate */}
            <label className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 border border-white/10 px-2 py-1 text-[10px] font-bold text-zinc-300">
              <span className="uppercase tracking-wider text-zinc-400">
                Rate
              </span>
              <select
                aria-label="TTS speech rate"
                data-testid="script-coldread-rate-select"
                value={String(state.speechRate)}
                onChange={(e) => onSpeechRateChange(Number(e.target.value))}
                className="bg-transparent text-white font-mono outline-none"
              >
                {COLDREAD_SPEECH_RATE_PRESETS.map((rate) => (
                  <option
                    key={rate}
                    value={String(rate)}
                    className="bg-zinc-900 text-white"
                  >
                    {rate.toFixed(2).replace(/\.00$/, ".0")}x
                  </option>
                ))}
              </select>
            </label>

            {/* Pacing multiplier (only in auto_timer mode) */}
            {state.advanceMode === "auto_timer" && (
              <label className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 border border-white/10 px-2 py-1 text-[10px] font-bold text-zinc-300">
                <span className="uppercase tracking-wider text-zinc-400">
                  Pace
                </span>
                <select
                  aria-label="Actor pause pacing"
                  data-testid="script-coldread-pacing-select"
                  value={String(state.pacingMultiplier)}
                  onChange={(e) =>
                    onPacingMultiplierChange(Number(e.target.value))
                  }
                  className="bg-transparent text-white outline-none"
                >
                  {COLDREAD_PACING_PRESETS.map((preset) => (
                    <option
                      key={preset.value}
                      value={String(preset.value)}
                      className="bg-zinc-900 text-white"
                    >
                      {preset.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
            {speechSupported && assignedVoiceCount > 0 && (
              <span className="font-mono text-zinc-500">
                {assignedVoiceCount} voice{assignedVoiceCount === 1 ? "" : "s"}
              </span>
            )}
            <span>
              <kbd className="px-1 py-0.5 rounded bg-zinc-900 border border-white/15 font-mono text-zinc-200">
                Space
              </kbd>{" "}
              {isActorTurn ? "Done / Next" : "Play/Pause"} ·{" "}
              <kbd className="px-1 py-0.5 rounded bg-zinc-900 border border-white/15 font-mono text-zinc-200">
                R
              </kbd>{" "}
              Replay cue
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
