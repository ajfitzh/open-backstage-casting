"use client";

import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  BookOpen,
  FileJson,
  Play,
  Plus,
  Send,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { PresentationSlideFrame } from "@/app/lib/worship-presenter-helpers";
import {
  STARTER_BIBLE_DATASET,
  lookupScriptureInDataset,
  paginateScriptureText,
  paginateScriptureVerses,
  parseVideoPsalmBibleJson,
  type BibleDataset,
} from "@/app/lib/scripture-helpers";
import {
  loadBibleDatasetOffline,
  saveBibleDatasetOffline,
} from "@/app/lib/present-offline-cache";
import {
  PresentAudioCueEngine,
  audioCueReducer,
  createInitialAudioCueDeckState,
} from "@/app/lib/present-audio-engine";

interface Props {
  tenantSlug: string;
  onPushScriptureLive: (frames: PresentationSlideFrame[], label: string) => void;
}

export default function QuickScriptureAndAudioPanel({
  tenantSlug,
  onPushScriptureLive,
}: Props) {
  // --- Quick Scripture State ---
  const [bibleDataset, setBibleDataset] = useState<BibleDataset>(STARTER_BIBLE_DATASET);
  const [bibleStatus, setBibleStatus] = useState<string>("Starter KJV (Offline)");
  const [refQuery, setRefQuery] = useState("");
  const [customPasteText, setCustomPasteText] = useState("");
  const [maxCharsPerSlide, setMaxCharsPerSlide] = useState<number>(200);

  useEffect(() => {
    let cancelled = false;
    void loadBibleDatasetOffline(tenantSlug).then((loaded) => {
      if (cancelled || !loaded) return;
      setBibleDataset(loaded);
      setBibleStatus(`${loaded.name} (${Object.keys(loaded.books).length} books)`);
    });
    return () => {
      cancelled = true;
    };
  }, [tenantSlug]);

  const lookupResult = useMemo(() => {
    if (!refQuery.trim()) return null;
    return (
      lookupScriptureInDataset(refQuery, bibleDataset) ||
      lookupScriptureInDataset(refQuery, STARTER_BIBLE_DATASET)
    );
  }, [refQuery, bibleDataset]);

  const previewSlides = useMemo(() => {
    if (customPasteText.trim()) {
      return paginateScriptureText(
        refQuery.trim() || "Scripture Reading",
        customPasteText,
        { maxCharsPerSlide }
      );
    }
    if (lookupResult) {
      return paginateScriptureVerses(
        lookupResult.reference.normalizedRef,
        lookupResult.verses,
        { maxCharsPerSlide }
      );
    }
    return [];
  }, [customPasteText, refQuery, lookupResult, maxCharsPerSlide]);

  const handleImportBibleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = parseVideoPsalmBibleJson(raw);
      const res = await saveBibleDatasetOffline(tenantSlug, parsed);
      setBibleDataset(parsed);
      setBibleStatus(`${parsed.name} (${res.bookCount} books cached)`);
    } catch {
      setBibleStatus("Could not parse Bible JSON file");
    } finally {
      e.target.value = "";
    }
  };

  // --- Pre-Decoded Web Audio Cues State ---
  const [audioDeck, dispatchAudio] = useReducer(
    audioCueReducer,
    undefined,
    createInitialAudioCueDeckState
  );
  const engineRef = useRef<PresentAudioCueEngine | null>(null);
  const [cueLabel, setCueLabel] = useState("");
  const [cueUrl, setCueUrl] = useState("");
  const [cueFadeMs, setCueFadeMs] = useState(800);
  const [cueLoop, setCueLoop] = useState(false);

  useEffect(() => {
    engineRef.current = new PresentAudioCueEngine();
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleAddAndPredecodeCue = async () => {
    if (!cueUrl.trim()) return;
    const id = `cue_${Date.now().toString(36)}`;
    const label = cueLabel.trim() || "Audio Cue";
    const url = cueUrl.trim();

    dispatchAudio({
      type: "ADD_CUE",
      cue: {
        id,
        label,
        url,
        loop: cueLoop,
        volume: 1,
        fadeInMs: cueFadeMs,
        fadeOutMs: cueFadeMs,
        status: "decoding",
      },
    });
    setCueLabel("");
    setCueUrl("");

    const res = await engineRef.current?.preloadCue(id, url);
    if (res && res.ok) {
      dispatchAudio({
        type: "SET_STATUS",
        cueId: id,
        status: "ready",
        durationSec: res.durationSec,
      });
    } else {
      dispatchAudio({
        type: "SET_STATUS",
        cueId: id,
        status: "error",
        error: res && !res.ok ? res.error : "Audio decode failed",
      });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Quick Scripture Lookup & Auto-Pagination */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300">
            <BookOpen className="h-4 w-4" />
            Quick Scripture Lookup
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-zinc-500">{bibleStatus}</span>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:border-indigo-500">
              <FileJson className="h-3 w-3 text-indigo-400" />
              Load Bible .json
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleImportBibleFile}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="text"
            value={refQuery}
            onChange={(e) => setRefQuery(e.target.value)}
            placeholder="e.g. John 3:16, Ps 23:1-6, 1 Cor 13:4-7"
            className="sm:col-span-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
          />
          <select
            value={maxCharsPerSlide}
            onChange={(e) => setMaxCharsPerSlide(Number(e.target.value))}
            className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-300"
          >
            <option value={150}>Large (150 chars/slide)</option>
            <option value={200}>Balanced (200 chars/slide)</option>
            <option value={280}>Dense (280 chars/slide)</option>
          </select>
        </div>

        <textarea
          rows={2}
          value={customPasteText}
          onChange={(e) => setCustomPasteText(e.target.value)}
          placeholder="Optional: paste custom translation text to auto-paginate..."
          className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 text-xs text-zinc-200 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none"
        />

        {previewSlides.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-zinc-400">
                {previewSlides.length} auto-paginated slide
                {previewSlides.length === 1 ? "" : "s"} ready
              </span>
              <button
                type="button"
                onClick={() => {
                  onPushScriptureLive(
                    previewSlides,
                    lookupResult?.reference.normalizedRef || refQuery.trim() || "Scripture"
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Send className="h-3.5 w-3.5" />
                Push Live Now
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-40 overflow-y-auto">
              {previewSlides.map((slide) => (
                <div
                  key={slide.frameId}
                  className="rounded-lg border border-zinc-800 bg-black/80 p-2.5 text-[11px] text-zinc-200"
                >
                  <div className="mb-1 text-[10px] font-semibold text-indigo-400">
                    {slide.blockLabel}
                  </div>
                  {slide.lines.map((l, i) => (
                    <p key={i}>{l}</p>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Pre-Decoded Web Audio Cues */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
            <Volume2 className="h-4 w-4" />
            Web Audio Cues (Pre-Decoded)
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audioDeck.masterVolume}
              onChange={(e) => {
                const v = Number(e.target.value);
                dispatchAudio({ type: "SET_MASTER_VOLUME", volume: v });
                engineRef.current?.setMasterVolume(v);
              }}
              className="w-20 accent-emerald-500"
              title="Master Volume"
            />
            <button
              type="button"
              onClick={() => {
                engineRef.current?.stopAll(300);
                dispatchAudio({ type: "STOP_ALL" });
              }}
              className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              <VolumeX className="h-3 w-3" />
              Stop All
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input
            type="text"
            value={cueLabel}
            onChange={(e) => setCueLabel(e.target.value)}
            placeholder="Cue name (e.g. Pre-Service Pad)"
            className="sm:col-span-4 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
          />
          <input
            type="url"
            value={cueUrl}
            onChange={(e) => setCueUrl(e.target.value)}
            placeholder="https://.../audio.mp3 or .wav"
            className="sm:col-span-5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
          />
          <button
            type="button"
            onClick={handleAddAndPredecodeCue}
            className="sm:col-span-3 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Pre-Decode
          </button>
        </div>

        <div className="flex items-center gap-4 text-[11px] text-zinc-400">
          <label className="flex items-center gap-1.5">
            Fade (ms):
            <input
              type="number"
              min={0}
              max={5000}
              step={100}
              value={cueFadeMs}
              onChange={(e) => setCueFadeMs(Number(e.target.value))}
              className="w-16 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-xs text-white"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={cueLoop}
              onChange={(e) => setCueLoop(e.target.checked)}
            />
            Loop pad
          </label>
        </div>

        <div className="space-y-1.5 max-h-36 overflow-y-auto">
          {audioDeck.cues.length === 0 ? (
            <p className="py-3 text-center text-xs text-zinc-500">
              Add an audio URL above to pre-decode into an AudioBuffer for ~5–15ms booth triggers.
            </p>
          ) : (
            audioDeck.cues.map((cue) => (
              <div
                key={cue.id}
                className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-medium text-zinc-100">{cue.label}</div>
                  <div className="text-[10px] text-zinc-500">
                    {cue.status}
                    {cue.durationSec ? ` • ${cue.durationSec.toFixed(1)}s` : ""}
                    {cue.error ? ` • ${cue.error}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={cue.status !== "ready" && cue.status !== "playing"}
                    onClick={() => {
                      const ok = engineRef.current?.playCue(cue.id, {
                        volume: cue.volume,
                        fadeInMs: cue.fadeInMs,
                        loop: cue.loop,
                        onEnded: () =>
                          dispatchAudio({ type: "SET_STATUS", cueId: cue.id, status: "ready" }),
                      });
                      if (ok) {
                        dispatchAudio({ type: "SET_STATUS", cueId: cue.id, status: "playing" });
                      }
                    }}
                    className="rounded bg-emerald-600/20 p-1.5 text-emerald-300 hover:bg-emerald-600/35 disabled:opacity-30"
                    title="Play with Fade-In"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={cue.status !== "playing"}
                    onClick={() => {
                      dispatchAudio({ type: "SET_STATUS", cueId: cue.id, status: "fading_out" });
                      engineRef.current?.stopCue(cue.id, cue.fadeOutMs);
                      window.setTimeout(() => {
                        dispatchAudio({ type: "SET_STATUS", cueId: cue.id, status: "ready" });
                      }, cue.fadeOutMs + 40);
                    }}
                    className="rounded bg-amber-500/20 p-1.5 text-amber-300 hover:bg-amber-500/35 disabled:opacity-30"
                    title="Fade Out"
                  >
                    <Square className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
