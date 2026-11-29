"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Minus,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  AlertTriangle,
} from "lucide-react";
import type { ScriptMusicAttachment } from "@/src/types/script";
import {
  formatTransposeSemitones,
  getBpmRange,
} from "@/app/lib/script-helpers";
import {
  parseMidiBase64,
  WebAudioMidiPlayer,
} from "@/app/lib/midi-player";
import { hapticLight } from "@/app/lib/haptics";

interface MusicCuePlayerProps {
  showSlug: string;
  attachment: ScriptMusicAttachment;
}

interface VerovioToolkitLike {
  setOptions: (options: Record<string, unknown>) => void;
  loadData: (data: string) => boolean;
  getPageCount: () => number;
  renderToSVG: (pageNo: number) => string;
  renderToMIDI: () => string;
}

// Cache the initialized Verovio WASM module across cue expansions in the same session
let verovioModulePromise: Promise<{
  VerovioModule: unknown;
  VerovioToolkit: new (mod: unknown) => VerovioToolkitLike;
}> | null = null;

async function getVerovioFactory() {
  if (!verovioModulePromise) {
    verovioModulePromise = (async () => {
      const [{ default: createVerovioModule }, { VerovioToolkit }] = await Promise.all([
        import("verovio/wasm"),
        import("verovio/esm"),
      ]);
      const VerovioModule = await createVerovioModule();
      return {
        VerovioModule,
        VerovioToolkit: VerovioToolkit as unknown as new (mod: unknown) => VerovioToolkitLike,
      };
    })().catch((err) => {
      verovioModulePromise = null;
      throw err;
    });
  }
  return verovioModulePromise;
}

export default function MusicCuePlayer({
  showSlug,
  attachment,
}: MusicCuePlayerProps) {
  const bpmRange = useMemo(() => getBpmRange(attachment.defaultBpm), [attachment.defaultBpm]);
  const minTranspose = attachment.minTranspose ?? -6;
  const maxTranspose = attachment.maxTranspose ?? 6;

  const [isExpanded, setIsExpanded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [svgPages, setSvgPages] = useState<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [bpm, setBpm] = useState<number>(bpmRange.initial);
  const [transpose, setTranspose] = useState<number>(0);

  const xmlRef = useRef<string | null>(null);
  const toolkitRef = useRef<VerovioToolkitLike | null>(null);
  const playerRef = useRef<WebAudioMidiPlayer | null>(null);
  const isPlayingRef = useRef(false);

  const cleanupAudio = useCallback(() => {
    if (playerRef.current) {
      playerRef.current.dispose();
      playerRef.current = null;
    }
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      cleanupAudio();
    };
  }, [cleanupAudio]);

  const renderScoreAndMidi = useCallback(
    (toolkit: VerovioToolkitLike, xml: string, semitones: number, preservePos = false) => {
      toolkit.setOptions({
        scale: 38,
        pageWidth: 1600,
        pageHeight: 1200,
        adjustPageHeight: true,
        footer: "none",
        header: "none",
        transpose: semitones === 0 ? "" : formatTransposeSemitones(semitones),
      });

      const loaded = toolkit.loadData(xml);
      if (!loaded) {
        throw new Error("Could not parse MusicXML score.");
      }

      const pageCount = Math.max(1, toolkit.getPageCount());
      const pages: string[] = [];
      for (let p = 1; p <= pageCount; p++) {
        pages.push(toolkit.renderToSVG(p));
      }
      setSvgPages(pages);

      const midiBase64 = toolkit.renderToMIDI();
      const parsedScore = parseMidiBase64(midiBase64);

      if (!playerRef.current) {
        const player = new WebAudioMidiPlayer();
        player.setOnEnd(() => {
          isPlayingRef.current = false;
          setIsPlaying(false);
        });
        playerRef.current = player;
      }

      playerRef.current.load(parsedScore, preservePos);
      playerRef.current.setPlaybackRate(bpm / bpmRange.initial);
    },
    [bpm, bpmRange.initial]
  );

  // Lazy-load Verovio WASM + MusicXML only when expanded
  useEffect(() => {
    if (!isExpanded) return;

    let cancelled = false;

    const loadScore = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [verovio, xmlText] = await Promise.all([
          getVerovioFactory(),
          xmlRef.current
            ? Promise.resolve(xmlRef.current)
            : fetch(
                `/api/shows/${encodeURIComponent(showSlug)}/music/${encodeURIComponent(
                  attachment.assetId
                )}`,
                { credentials: "same-origin" }
              ).then(async (res) => {
                if (!res.ok) {
                  throw new Error(
                    res.status === 401 || res.status === 403
                      ? "You do not have permission to load this score."
                      : "Rehearsal score is currently unavailable."
                  );
                }
                return res.text();
              }),
        ]);

        if (cancelled) return;

        xmlRef.current = xmlText;
        if (!toolkitRef.current) {
          toolkitRef.current = new verovio.VerovioToolkit(verovio.VerovioModule);
        }

        renderScoreAndMidi(toolkitRef.current, xmlText, transpose, false);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to initialize rehearsal player."
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    loadScore();

    return () => {
      cancelled = true;
    };
    // Re-run only on expand/collapse or asset change; transpose handled separately below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isExpanded, showSlug, attachment.assetId]);

  // Update playback rate in real time without reloading MIDI
  useEffect(() => {
    if (playerRef.current) {
      playerRef.current.setPlaybackRate(bpm / bpmRange.initial);
    }
  }, [bpm, bpmRange.initial]);

  const handleToggleExpand = () => {
    hapticLight();
    if (isExpanded) {
      cleanupAudio();
    }
    setIsExpanded((prev) => !prev);
  };

  const handleTogglePlay = async () => {
    if (!playerRef.current) return;
    hapticLight();
    if (isPlayingRef.current) {
      playerRef.current.pause();
      isPlayingRef.current = false;
      setIsPlaying(false);
    } else {
      await playerRef.current.play();
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
  };

  const handleTransposeChange = async (delta: number) => {
    const next = Math.max(minTranspose, Math.min(maxTranspose, transpose + delta));
    if (next === transpose) return;
    hapticLight();
    setTranspose(next);

    if (toolkitRef.current && xmlRef.current) {
      const wasPlaying = isPlayingRef.current;
      if (wasPlaying && playerRef.current) {
        playerRef.current.pause();
      }
      try {
        renderScoreAndMidi(toolkitRef.current, xmlRef.current, next, wasPlaying);
        if (wasPlaying && playerRef.current) {
          await playerRef.current.play();
          isPlayingRef.current = true;
          setIsPlaying(true);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to transpose score."
        );
      }
    }
  };

  const handleReset = () => {
    hapticLight();
    setBpm(bpmRange.initial);
    if (transpose !== 0) {
      setTranspose(0);
      if (toolkitRef.current && xmlRef.current) {
        const wasPlaying = isPlayingRef.current;
        if (wasPlaying && playerRef.current) {
          playerRef.current.pause();
          isPlayingRef.current = false;
          setIsPlaying(false);
        }
        try {
          renderScoreAndMidi(toolkitRef.current, xmlRef.current, 0, false);
        } catch {
          // Ignore reset error
        }
      }
    } else if (playerRef.current) {
      playerRef.current.stop();
      isPlayingRef.current = false;
      setIsPlaying(false);
    }
  };

  return (
    <div
      data-testid={`music-cue-player-${attachment.assetId}`}
      className="mt-2.5 rounded-2xl bg-zinc-950/90 border border-amber-500/25 overflow-hidden shadow-inner"
    >
      {/* COLLAPSED / HEADER BAR */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Music2 size={15} className="text-amber-400" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs sm:text-sm font-bold text-white truncate">
                {attachment.title}
              </p>
              {attachment.originalKey && (
                <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-white/10 text-[10px] font-black uppercase tracking-wider text-amber-300">
                  {attachment.originalKey}
                </span>
              )}
            </div>
            <p className="text-[10px] font-semibold text-zinc-400 tabular-nums">
              Default {bpmRange.initial} BPM
              {attachment.parts && attachment.parts.length > 0
                ? ` • ${attachment.parts.map((p) => p.label).join(", ")}`
                : ""}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleExpand}
          aria-expanded={isExpanded}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all border shrink-0 ${
            isExpanded
              ? "bg-amber-500 text-zinc-950 border-amber-400 shadow-md"
              : "bg-zinc-900 hover:bg-zinc-800 text-amber-300 border-amber-500/30"
          }`}
        >
          {isExpanded ? (
            <>
              Hide Score <ChevronUp size={13} />
            </>
          ) : (
            <>
              Rehearse Music <ChevronDown size={13} />
            </>
          )}
        </button>
      </div>

      {/* EXPANDED REHEARSAL PLAYER */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-3 border-t border-white/10 space-y-3.5">
          {/* CONTROLS BAR */}
          <div className="flex flex-wrap items-center gap-3 bg-zinc-900/90 border border-white/10 rounded-xl p-3">
            {/* Play / Pause */}
            <button
              type="button"
              disabled={isLoading || Boolean(error) || svgPages.length === 0}
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-black uppercase tracking-wider transition-colors shrink-0"
            >
              {isPlaying ? <Pause size={14} /> : <Play size={14} />}
              {isPlaying ? "Pause" : "Play"}
            </button>

            {/* BPM Slider */}
            <div className="flex items-center gap-2.5 flex-1 min-w-[180px]">
              <label
                htmlFor={`bpm-slider-${attachment.assetId}`}
                className="text-[10px] font-black uppercase tracking-widest text-zinc-400 shrink-0"
              >
                Tempo
              </label>
              <input
                id={`bpm-slider-${attachment.assetId}`}
                aria-label="Tempo BPM"
                type="range"
                min={bpmRange.min}
                max={bpmRange.max}
                step={1}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span
                data-testid="music-bpm-readout"
                className="text-xs font-black text-white tabular-nums w-16 text-right shrink-0"
              >
                {bpm} BPM
              </span>
            </div>

            {/* Key Transposition */}
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400 mr-1">
                Key
              </span>
              <button
                type="button"
                aria-label="Transpose down"
                disabled={isLoading || transpose <= minTranspose}
                onClick={() => handleTransposeChange(-1)}
                className="w-7 h-7 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 border border-white/10 flex items-center justify-center text-white transition-colors"
              >
                <Minus size={13} />
              </button>
              <span
                data-testid="music-transpose-readout"
                className="min-w-[2.25rem] text-center text-xs font-black text-amber-300 tabular-nums"
              >
                {formatTransposeSemitones(transpose)}
              </span>
              <button
                type="button"
                aria-label="Transpose up"
                disabled={isLoading || transpose >= maxTranspose}
                onClick={() => handleTransposeChange(1)}
                className="w-7 h-7 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 border border-white/10 flex items-center justify-center text-white transition-colors"
              >
                <Plus size={13} />
              </button>
            </div>

            {/* Reset */}
            <button
              type="button"
              onClick={handleReset}
              disabled={isLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-[11px] font-bold text-zinc-300 hover:text-white transition-colors shrink-0"
              title="Reset tempo and key"
            >
              <RotateCcw size={12} /> Reset
            </button>
          </div>

          {/* SCORE VIEWPORT */}
          {isLoading ? (
            <div className="h-40 rounded-md border border-white/10 bg-zinc-900/60 flex flex-col items-center justify-center gap-2 text-zinc-400">
              <Loader2 size={20} className="animate-spin text-amber-400" />
              <p className="text-xs font-bold">Loading Verovio sheet music…</p>
            </div>
          ) : error ? (
            <div className="rounded-md border border-red-500/30 bg-red-950/30 p-4 flex items-center gap-2.5 text-red-200 text-xs">
              <AlertTriangle size={16} className="text-red-400 shrink-0" />
              <span>{error}</span>
            </div>
          ) : (
            <div
              data-testid="music-score-viewport"
              className="max-h-96 overflow-auto rounded-md border bg-white p-2 text-zinc-950"
            >
              {svgPages.map((svg, idx) => (
                <div
                  key={`page-${idx}`}
                  className="[&>svg]:w-full [&>svg]:h-auto"
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
