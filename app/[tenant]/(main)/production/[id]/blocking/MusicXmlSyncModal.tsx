"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileMusic,
  Loader2,
  Music2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  type MusicXmlCueMapping,
  type MusicXmlSyncState,
  computeSyncedCueTimings,
  measureBeatToSeconds,
  parseMusicXml,
} from "@/app/lib/musicxml-sync";
import { formatTimecodeMMSS } from "./blocking-math";
import type { BlockingBeat, ShowMusicalCueOption } from "./blocking-types";

const SAMPLE_MUSICXML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Rehearsal Sample — Act I Opening</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano / Vocal</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <direction placement="above"><direction-type><rehearsal>A</rehearsal></direction-type><sound tempo="120"/></direction>
      <note><rest/><duration>4</duration></note>
    </measure>
    <measure number="2"><note><rest/><duration>4</duration></note></measure>
    <measure number="3"><note><rest/><duration>4</duration></note></measure>
    <measure number="4"><note><rest/><duration>4</duration></note></measure>
    <measure number="5">
      <attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
      <direction placement="above"><direction-type><rehearsal>B</rehearsal></direction-type><sound tempo="96"/></direction>
      <note><rest/><duration>3</duration></note>
    </measure>
    <measure number="6"><note><rest/><duration>3</duration></note></measure>
    <measure number="7"><note><rest/><duration>3</duration></note></measure>
    <measure number="8"><note><rest/><duration>3</duration></note></measure>
  </part>
</score-partwise>`;

export interface MusicXmlSyncModalProps {
  open: boolean;
  onClose: () => void;
  canEdit: boolean;
  sceneName: string;
  beats: readonly BlockingBeat[];
  musicXmlSync?: MusicXmlSyncState;
  tenant?: string;
  showSlug?: string;
  showMusicalCues?: readonly ShowMusicalCueOption[];
  onSaveSync: (nextSync: MusicXmlSyncState, syncBeatDurations: boolean) => void;
  onClearSync: () => void;
  onJumpToTimestampSec: (timeSec: number) => void;
}

export default function MusicXmlSyncModal({
  open,
  onClose,
  canEdit,
  sceneName,
  beats,
  musicXmlSync,
  tenant,
  showSlug,
  showMusicalCues = [],
  onSaveSync,
  onClearSync,
  onJumpToTimestampSec,
}: MusicXmlSyncModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [draftSync, setDraftSync] = useState<MusicXmlSyncState | null>(
    musicXmlSync ?? null
  );
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [pasteXml, setPasteXml] = useState("");
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [loadingAssetId, setLoadingAssetId] = useState<string | null>(null);

  // Sync draft when modal opens or underlying scene changes
  const activeSync = draftSync ?? musicXmlSync ?? null;

  const mappingByBeatId = useMemo(() => {
    const map = new Map<string, MusicXmlCueMapping>();
    if (activeSync) {
      for (const mapping of activeSync.mappings) {
        map.set(mapping.beatId, mapping);
      }
    }
    return map;
  }, [activeSync]);

  const resolvedTimingsByBeatId = useMemo(() => {
    const map = new Map<string, { timestampSec: number; durationSec: number }>();
    if (!activeSync) return map;
    const resolved = computeSyncedCueTimings(activeSync, activeSync.mappings);
    for (const entry of resolved) {
      map.set(entry.beatId, {
        timestampSec: entry.timestampSec,
        durationSec: entry.durationSec,
      });
    }
    return map;
  }, [activeSync]);

  if (!open) return null;

  const applyParsedXml = (xmlText: string, fileName?: string) => {
    const result = parseMusicXml(xmlText);
    if (!result.ok) {
      setParseError(result.error);
      setParseWarnings([]);
      return;
    }

    setParseError(null);
    setParseWarnings(result.score.warnings);

    // Preserve any existing mappings whose measure numbers still exist, or auto-seed first beat to measure 1
    const validMeasureNums = new Set(result.score.measures.map((m) => m.number));
    const existingMappings = (activeSync?.mappings ?? []).filter((m) =>
      validMeasureNums.has(m.measureNumber)
    );
    const defaultMappings: MusicXmlCueMapping[] =
      existingMappings.length > 0
        ? existingMappings
        : beats.slice(0, result.score.measures.length).map((beat, idx) => {
            const targetMeasure =
              result.score.rehearsalMarks[idx]?.measureNumber ??
              result.score.measures[idx]?.number ??
              result.score.measures[0].number;
            const mark = result.score.rehearsalMarks.find(
              (r) => r.measureNumber === targetMeasure
            )?.label;
            return {
              beatId: beat.id,
              measureNumber: targetMeasure,
              beat: 1,
              ...(mark ? { rehearsalMark: mark } : {}),
            };
          });

    setDraftSync({
      title: result.score.title,
      ...(fileName ? { fileName } : {}),
      defaultTempoBpm: result.score.defaultTempoBpm,
      measures: result.score.measures,
      rehearsalMarks: result.score.rehearsalMarks,
      totalDurationSec: result.score.totalDurationSec,
      mappings: defaultMappings,
    });
    setShowPasteBox(false);
  };

  const handleLoadShowCue = async (cue: ShowMusicalCueOption) => {
    if (cue.inlineXml) {
      applyParsedXml(cue.inlineXml, `${cue.assetId}.musicxml`);
      return;
    }
    if (!showSlug) {
      setParseError("Missing show slug to load MusicXML score.");
      return;
    }
    setLoadingAssetId(cue.assetId);
    setParseError(null);
    try {
      const qs = tenant ? `?tenant=${encodeURIComponent(tenant)}` : "";
      const res = await fetch(
        `/api/shows/${encodeURIComponent(showSlug)}/music/${encodeURIComponent(cue.assetId)}${qs}`,
        { cache: "no-store" }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Failed to load score (${res.status})`);
      }
      const xmlText = await res.text();
      applyParsedXml(xmlText, `${cue.assetId}.musicxml`);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Could not load the selected show song."
      );
    } finally {
      setLoadingAssetId(null);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      applyParsedXml(text, file.name);
    } catch {
      setParseError("Could not read the selected MusicXML file.");
    }
  };

  const handleUpdateMapping = (
    beatId: string,
    measureNumber: number | null,
    beatInMeasure: number
  ) => {
    if (!activeSync) return;
    const filtered = activeSync.mappings.filter((m) => m.beatId !== beatId);
    if (measureNumber === null) {
      setDraftSync({ ...activeSync, mappings: filtered });
      return;
    }
    const measure = activeSync.measures.find((m) => m.number === measureNumber);
    const maxBeat = measure?.timeSignature.beats ?? 4;
    const clampedBeat = Math.max(1, Math.min(maxBeat, Math.trunc(beatInMeasure || 1)));
    const mark = measure?.rehearsalMarks[0];
    setDraftSync({
      ...activeSync,
      mappings: [
        ...filtered,
        {
          beatId,
          measureNumber,
          beat: clampedBeat,
          ...(mark ? { rehearsalMark: mark } : {}),
        },
      ],
    });
  };

  const handleApplyAndClose = (syncBeatDurations: boolean) => {
    if (!activeSync) return;
    onSaveSync(activeSync, syncBeatDurations);
    onClose();
  };

  const handleClear = () => {
    setDraftSync(null);
    setParseError(null);
    setParseWarnings([]);
    onClearSync();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="MusicXML Score Sync"
    >
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
              <FileMusic className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-zinc-100 truncate">
                MusicXML Score Sync
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Align measures, beats, and rehearsal marks with blocking cues in{" "}
                <span className="text-zinc-200 font-semibold">{sceneName}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
            aria-label="Close MusicXML Sync"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Attached Show Script Songs */}
          {canEdit && showMusicalCues.length > 0 && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                Show Script Songs
              </div>
              <div className="flex flex-wrap gap-2">
                {showMusicalCues.map((cue) => {
                  const isBusy = loadingAssetId === cue.assetId;
                  return (
                    <button
                      key={cue.assetId}
                      type="button"
                      disabled={Boolean(loadingAssetId)}
                      onClick={() => void handleLoadShowCue(cue)}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-100 border border-emerald-500/35 transition disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
                      ) : (
                        <Music2 className="w-3.5 h-3.5 text-emerald-300" />
                      )}
                      <span>{cue.title}</span>
                      <span className="text-[10px] font-mono text-emerald-300/90">
                        {cue.defaultBpm} BPM
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Upload / Import Controls */}
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".musicxml,.xml,application/vnd.recordare.musicxml+xml,application/xml,text/xml"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload .musicxml / .xml
              </button>
              <button
                type="button"
                onClick={() => setShowPasteBox((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 transition"
              >
                Paste MusicXML
              </button>
              <button
                type="button"
                onClick={() => applyParsedXml(SAMPLE_MUSICXML, "sample-act1.musicxml")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition"
              >
                <Music2 className="w-3.5 h-3.5 text-emerald-400" />
                Load 8-Bar Sample
              </button>
              {activeSync && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-300 hover:bg-red-950/50 border border-red-900/50 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Sync
                </button>
              )}
            </div>
          )}

          {showPasteBox && canEdit && (
            <div className="space-y-2 p-3 rounded-xl bg-zinc-900/80 border border-zinc-800">
              <textarea
                value={pasteXml}
                onChange={(e) => setPasteXml(e.target.value)}
                rows={5}
                placeholder="Paste <score-partwise>...</score-partwise> XML here"
                className="w-full rounded-lg bg-zinc-950 border border-zinc-800 p-2.5 text-xs font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasteBox(false)}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold text-zinc-400 hover:text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => applyParsedXml(pasteXml, "pasted.musicxml")}
                  className="px-3 py-1 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  Parse MusicXML
                </button>
              </div>
            </div>
          )}

          {parseError && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-red-950/60 border border-red-800/70 text-xs text-red-200"
            >
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {parseWarnings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/60 space-y-1">
              {parseWarnings.map((warning, idx) => (
                <p
                  key={idx}
                  className="flex items-center gap-1.5 text-[11px] text-amber-200"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{warning}</span>
                </p>
              ))}
            </div>
          )}

          {/* Parsed Score Summary & Rehearsal Marks */}
          {activeSync ? (
            <>
              <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-zinc-100">{activeSync.title}</p>
                    <p className="text-[11px] text-zinc-400">
                      {activeSync.measures.length} measures · Initial{" "}
                      {activeSync.defaultTempoBpm} BPM · Total{" "}
                      {formatTimecodeMMSS(activeSync.totalDurationSec)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                    <CheckCircle2 className="w-3 h-3" />
                    Score Loaded
                  </span>
                </div>

                {activeSync.rehearsalMarks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-800/80">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mr-1">
                      Rehearsal Marks:
                    </span>
                    {activeSync.rehearsalMarks.map((mark) => (
                      <button
                        key={`${mark.label}-${mark.measureIndex}`}
                        type="button"
                        onClick={() => onJumpToTimestampSec(mark.startSec)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-950 hover:bg-emerald-950/60 text-emerald-200 border border-zinc-700 hover:border-emerald-500/50 transition"
                        title={`Jump playhead to Rehearsal ${mark.label} (m. ${mark.measureNumber} · ${formatTimecodeMMSS(mark.startSec)})`}
                      >
                        <span>[{mark.label}]</span>
                        <span className="text-zinc-400 font-mono text-[10px]">
                          m.{mark.measureNumber}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Measure-to-Cue Mapping Table */}
              <div className="rounded-xl border border-zinc-800 overflow-hidden">
                <div className="px-3.5 py-2 bg-zinc-900/90 border-b border-zinc-800 flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-200">
                    Measure-to-Cue Mapping ({beats.length} Blocking Beats)
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    Map each blocking beat to its musical entry measure & beat
                  </span>
                </div>
                <div className="divide-y divide-zinc-800/80 max-h-[300px] overflow-y-auto">
                  {beats.map((beat, idx) => {
                    const mapping = mappingByBeatId.get(beat.id);
                    const timing = resolvedTimingsByBeatId.get(beat.id);
                    const selectedMeasure = mapping
                      ? activeSync.measures.find(
                          (m) => m.number === mapping.measureNumber
                        )
                      : undefined;
                    const maxBeatInMeasure = selectedMeasure?.timeSignature.beats ?? 4;
                    const computedTs =
                      mapping !== undefined
                        ? measureBeatToSeconds(
                            activeSync,
                            mapping.measureNumber,
                            mapping.beat
                          )
                        : null;

                    return (
                      <div
                        key={beat.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-zinc-950/80 hover:bg-zinc-900/40"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-zinc-200 truncate">
                            <span className="text-zinc-500 font-mono mr-1.5">
                              #{idx + 1}
                            </span>
                            {beat.label || `Beat ${idx + 1}`}
                          </p>
                          {beat.cueLine && (
                            <p className="text-[10px] text-zinc-500 truncate">
                              “{beat.cueLine}”
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Measure for ${beat.label || `Beat ${idx + 1}`}`}
                            disabled={!canEdit}
                            value={mapping ? String(mapping.measureNumber) : ""}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (!raw) {
                                handleUpdateMapping(beat.id, null, 1);
                              } else {
                                handleUpdateMapping(
                                  beat.id,
                                  Number(raw),
                                  mapping?.beat ?? 1
                                );
                              }
                            }}
                            className="px-2 py-1 rounded-md text-[11px] font-semibold bg-zinc-900 text-zinc-200 border border-zinc-700 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-60"
                          >
                            <option value="">Unmapped</option>
                            {activeSync.measures.map((m) => (
                              <option key={`${m.index}-${m.number}`} value={String(m.number)}>
                                m.{m.label} ({m.timeSignature.beats}/{m.timeSignature.beatType} ·{" "}
                                {m.tempoBpm}bpm
                                {m.rehearsalMarks.length > 0
                                  ? ` · [${m.rehearsalMarks[0]}]`
                                  : ""}
                                )
                              </option>
                            ))}
                          </select>

                          <label className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                            <span>Beat</span>
                            <input
                              type="number"
                              min={1}
                              max={maxBeatInMeasure}
                              disabled={!canEdit || !mapping}
                              value={mapping?.beat ?? 1}
                              onChange={(e) => {
                                if (!mapping) return;
                                handleUpdateMapping(
                                  beat.id,
                                  mapping.measureNumber,
                                  Number(e.target.value)
                                );
                              }}
                              className="w-12 px-1.5 py-1 rounded-md text-[11px] font-mono bg-zinc-900 text-zinc-200 border border-zinc-700 text-center disabled:opacity-40"
                            />
                          </label>

                          <div className="w-24 text-right font-mono text-[11px]">
                            {computedTs !== null ? (
                              <span className="inline-flex items-center gap-1 text-emerald-300">
                                <Clock className="w-3 h-3 text-emerald-400" />
                                {formatTimecodeMMSS(computedTs)}
                                {timing ? (
                                  <span className="text-[10px] text-zinc-500">
                                    ({timing.durationSec.toFixed(1)}s)
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              <span className="text-zinc-600">—</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="p-8 rounded-xl border border-dashed border-zinc-800 text-center space-y-2">
              <FileMusic className="w-8 h-8 text-zinc-600 mx-auto" />
              <p className="text-xs font-semibold text-zinc-300">
                No MusicXML score synced to this scene yet
              </p>
              <p className="text-[11px] text-zinc-500 max-w-md mx-auto">
                Upload a `.musicxml` or `.xml` export from Finale, MuseScore, Sibelius, or Dorico to map measures and rehearsal marks directly onto your blocking timeline.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-zinc-800 bg-zinc-900/90">
          <p className="text-[11px] text-zinc-400">
            Changes are stored in the scene blocking data when you click Save.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 transition"
            >
              Close
            </button>
            {canEdit && activeSync && (
              <>
                <button
                  type="button"
                  onClick={() => handleApplyAndClose(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-600 transition"
                >
                  Save Mappings
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyAndClose(true)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition"
                >
                  Sync Beat Durations to Score
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
