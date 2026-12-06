"use client";

import React from "react";
import {
  Brain,
  CheckCircle2,
  Eye,
  EyeOff,
  RotateCcw,
} from "lucide-react";
import type { ScriptCharacter } from "@/src/types/script";
import {
  CONCEALMENT_LEVEL_OPTIONS,
  type ConcealmentLevel,
  type MemorizationProgressSummary,
  type MemorizationSessionState,
} from "@/app/lib/script-memorization";

export interface ScriptMemorizeToolbarProps {
  state: MemorizationSessionState;
  characters: readonly ScriptCharacter[];
  progress: MemorizationProgressSummary;
  onToggleEnabled: () => void;
  onCharacterChange: (characterId: string) => void;
  onLevelChange: (level: ConcealmentLevel) => void;
  onPartialPercentChange: (percent: number) => void;
  onToggleRevealAll: () => void;
}

const PARTIAL_PERCENT_PRESETS = [30, 50, 75] as const;

export default function ScriptMemorizeToolbar({
  state,
  characters,
  progress,
  onToggleEnabled,
  onCharacterChange,
  onLevelChange,
  onPartialPercentChange,
  onToggleRevealAll,
}: ScriptMemorizeToolbarProps) {
  return (
    <div
      data-testid="script-memorize-toolbar"
      className={`rounded-2xl border px-3.5 py-2.5 transition-colors space-y-2.5 ${
        state.enabled
          ? "bg-amber-950/20 border-amber-500/35"
          : "bg-zinc-950/75 border-white/10"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="script-memorize-toggle"
            aria-pressed={state.enabled}
            onClick={onToggleEnabled}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
              state.enabled
                ? "bg-amber-500 text-zinc-950 border-amber-400 shadow-sm"
                : "bg-zinc-900 text-zinc-200 border-white/10 hover:border-white/25"
            }`}
            title="Toggle Blackout / Peekaboo line memorization mode"
          >
            <Brain size={13} />
            <span>{state.enabled ? "Memorize Active" : "Memorize / Blackout"}</span>
          </button>

          {state.enabled && characters.length > 0 && (
            <select
              aria-label="Memorize character"
              data-testid="script-memorize-character-select"
              value={state.characterId}
              onChange={(e) => onCharacterChange(e.target.value)}
              className="rounded-xl bg-zinc-900 border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
            >
              {characters.map((character) => (
                <option key={character.id} value={character.id}>
                  {character.scriptName}
                </option>
              ))}
            </select>
          )}

          {state.enabled && (
            <div
              role="group"
              aria-label="Concealment level"
              className="inline-flex items-center p-0.5 rounded-xl bg-zinc-950 border border-white/10"
            >
              {CONCEALMENT_LEVEL_OPTIONS.map((option) => {
                const isActive = state.level === option.id && !state.revealAll;
                return (
                  <button
                    key={option.id}
                    type="button"
                    data-testid={`script-memorize-level-${option.id}`}
                    aria-pressed={isActive}
                    onClick={() => onLevelChange(option.id)}
                    title={option.description}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                      isActive
                        ? "bg-amber-500 text-zinc-950"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {option.shortLabel}
                  </button>
                );
              })}
            </div>
          )}

          {state.enabled && state.level === "partial" && (
            <div
              role="group"
              aria-label="Partial hide percentage"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xl bg-zinc-950 border border-white/10"
            >
              <span className="text-[10px] font-bold text-zinc-400">Hide</span>
              {PARTIAL_PERCENT_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  aria-pressed={state.partialHidePercent === pct}
                  onClick={() => onPartialPercentChange(pct)}
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold transition ${
                    state.partialHidePercent === pct
                      ? "bg-amber-500/25 text-amber-200 border border-amber-400/40"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          )}
        </div>

        {state.enabled && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="script-memorize-reveal-all"
              aria-pressed={state.revealAll}
              onClick={onToggleRevealAll}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                state.revealAll
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/45"
                  : "bg-zinc-900 text-zinc-200 border-white/10 hover:border-white/25"
              }`}
            >
              {state.revealAll ? <EyeOff size={12} /> : <Eye size={12} />}
              <span>{state.revealAll ? "Hide All" : "Reveal All"}</span>
            </button>
          </div>
        )}
      </div>

      {state.enabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
              <CheckCircle2 size={11} />
              Got it: {progress.gotItCount}/{progress.totalTargetLines}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-500/30 font-bold">
              <RotateCcw size={11} />
              Needs work: {progress.needsWorkCount}
            </span>
            <span className="font-mono text-zinc-400">
              {progress.masteryPercent}% mastered
            </span>
          </div>

          <span className="text-[10px] text-zinc-400">
            Tap any concealed word to peek · Shortcuts:{" "}
            <kbd className="px-1 py-0.5 rounded bg-zinc-900 border border-white/15 font-mono text-zinc-200">
              P
            </kbd>{" "}
            Peek line ·{" "}
            <kbd className="px-1 py-0.5 rounded bg-zinc-900 border border-white/15 font-mono text-zinc-200">
              N
            </kbd>{" "}
            Next line
          </span>
        </div>
      )}
    </div>
  );
}
