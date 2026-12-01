"use client";

import React from "react";
import {
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  Square,
  Volume2,
} from "lucide-react";
import type {
  CharacterVisibilityMode,
  FrontMatterVisibilityMode,
} from "@/app/lib/script-rehearsal";

interface ScriptLineStepperCharacter {
  id: string;
  label: string;
}

interface ScriptLineStepperProps {
  activePosition: number;
  total: number;
  canPrevious: boolean;
  canNext: boolean;
  followPlayback: boolean;
  autoAdvance: boolean;
  skipSelectedCharacter: boolean;
  speechSupported: boolean;
  speechSpeaking: boolean;
  canRead: boolean;
  characters: ScriptLineStepperCharacter[];
  selectedCharacterId: string;
  characterVisibilityMode: CharacterVisibilityMode;
  frontMatterVisibilityMode: FrontMatterVisibilityMode;
  onPrevious: () => void;
  onNext: () => void;
  onRead: () => void;
  onStop: () => void;
  onCharacterChange: (characterId: string) => void;
  onCharacterVisibilityModeChange: (
    mode: CharacterVisibilityMode
  ) => void;
  onFrontMatterVisibilityModeChange: (
    mode: FrontMatterVisibilityMode
  ) => void;
  onFollowPlaybackChange: (enabled: boolean) => void;
  onAutoAdvanceChange: (enabled: boolean) => void;
  onSkipSelectedCharacterChange: (enabled: boolean) => void;
}

export default function ScriptLineStepper({
  activePosition,
  total,
  canPrevious,
  canNext,
  followPlayback,
  autoAdvance,
  skipSelectedCharacter,
  speechSupported,
  speechSpeaking,
  canRead,
  characters,
  selectedCharacterId,
  characterVisibilityMode,
  frontMatterVisibilityMode,
  onPrevious,
  onNext,
  onRead,
  onStop,
  onCharacterChange,
  onCharacterVisibilityModeChange,
  onFrontMatterVisibilityModeChange,
  onFollowPlaybackChange,
  onAutoAdvanceChange,
  onSkipSelectedCharacterChange,
}: ScriptLineStepperProps) {
  return (
    <section
      data-testid="script-rehearsal-controls"
      aria-label="Line-by-line rehearsal controls"
      className="space-y-2.5 rounded-2xl border border-white/10 bg-zinc-950/80 p-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="script-prev-line"
            onClick={onPrevious}
            disabled={!canPrevious}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-100 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft size={14} />
            Previous Line
          </button>

          <button
            type="button"
            data-testid="script-next-line"
            onClick={onNext}
            disabled={!canNext}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-100 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-35"
          >
            Next Line
            <ChevronRight size={14} />
          </button>

          {speechSpeaking ? (
            <button
              type="button"
              data-testid="script-stop-reading"
              onClick={onStop}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-2 text-xs font-bold text-red-200 transition-colors hover:bg-red-500/25"
            >
              <Square size={13} fill="currentColor" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              data-testid="script-read-line"
              onClick={onRead}
              disabled={!speechSupported || !canRead}
              title={
                speechSupported
                  ? "Read the selected script block aloud"
                  : "Speech synthesis is unavailable in this browser"
              }
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Volume2 size={14} />
              {speechSupported ? "Read Line" : "Speech Unavailable"}
            </button>
          )}
        </div>

        <span
          data-testid="script-active-position"
          aria-live="polite"
          className="min-w-16 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-center text-xs font-black tabular-nums text-zinc-300"
        >
          {total > 0 ? `${activePosition} / ${total}` : "0 / 0"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
        <label className="flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-zinc-900 px-2.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            My Character
          </span>
          <select
            data-testid="script-character-selector"
            aria-label="My rehearsal character"
            value={selectedCharacterId}
            onChange={(event) => onCharacterChange(event.target.value)}
            className="max-w-44 bg-transparent py-2 text-xs font-bold text-white outline-none"
          >
            {characters.map((character) => (
              <option
                key={character.id}
                value={character.id}
                className="bg-zinc-900 text-white"
              >
                {character.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-zinc-900 px-2.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            My Lines
          </span>
          <select
            data-testid="script-visibility-mode"
            aria-label="My character line visibility"
            value={characterVisibilityMode}
            onChange={(event) =>
              onCharacterVisibilityModeChange(
                event.target.value as CharacterVisibilityMode
              )
            }
            className="bg-transparent py-2 text-xs font-bold text-white outline-none"
          >
            <option value="read_all" className="bg-zinc-900">
              Read All
            </option>
            <option value="dim_my_character" className="bg-zinc-900">
              Dim My Character
            </option>
            <option value="hide_my_character" className="bg-zinc-900">
              Hide My Character
            </option>
          </select>
        </label>

        <label className="flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-zinc-900 px-2.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            Front Matter
          </span>
          <select
            data-testid="script-front-matter-mode"
            aria-label="Front matter visibility"
            value={frontMatterVisibilityMode}
            onChange={(event) =>
              onFrontMatterVisibilityModeChange(
                event.target.value as FrontMatterVisibilityMode
              )
            }
            className="bg-transparent py-2 text-xs font-bold text-white outline-none"
          >
            <option value="show" className="bg-zinc-900">
              Show
            </option>
            <option value="dim" className="bg-zinc-900">
              Dim
            </option>
            <option value="hide" className="bg-zinc-900">
              Hide
            </option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="script-follow-playback"
          aria-pressed={followPlayback}
          onClick={() => onFollowPlaybackChange(!followPlayback)}
          className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
            followPlayback
              ? "border-blue-400/50 bg-blue-500/20 text-blue-200"
              : "border-white/10 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
          }`}
        >
          <LocateFixed size={14} />
          Follow Playback
        </button>

        <button
          type="button"
          data-testid="script-auto-advance"
          aria-pressed={autoAdvance}
          onClick={() => onAutoAdvanceChange(!autoAdvance)}
          className={`inline-flex min-h-10 items-center rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
            autoAdvance
              ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
              : "border-white/10 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
          }`}
        >
          Auto-Advance
        </button>

        <button
          type="button"
          data-testid="script-skip-character"
          aria-pressed={skipSelectedCharacter}
          disabled={!selectedCharacterId}
          onClick={() =>
            onSkipSelectedCharacterChange(!skipSelectedCharacter)
          }
          className={`inline-flex min-h-10 items-center rounded-xl border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-35 ${
            skipSelectedCharacter
              ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
              : "border-white/10 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
          }`}
        >
          Skip My Character
        </button>
      </div>
    </section>
  );
}
