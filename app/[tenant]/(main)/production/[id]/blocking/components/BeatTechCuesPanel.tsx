"use client";

import React from "react";
import {
  AlertTriangle,
  Lightbulb,
  Music,
  Play,
  Square,
  Upload,
  X,
} from "lucide-react";
import {
  LIGHTING_WASH_PRESETS,
  STAGE_ZONE_KEYS,
  extractAudioFilename,
} from "@/app/lib/blocking-export";
import type { BlockingBeat, StageZoneKey } from "../blocking-types";
import type { evaluateSceneMovementMetrics } from "../blocking-math";

type SceneMovementSummary = ReturnType<typeof evaluateSceneMovementMetrics>;

interface BeatTechCuesPanelProps {
  canEdit: boolean;
  currentBeat: BlockingBeat;
  updateCurrentBeat: (patch: Partial<BlockingBeat>) => void;
  activeBeatDurationEstimate: { durationSec: number; isEstimated: boolean };
  sceneMovement: SceneMovementSummary;
  safeBeatIndex: number;
  activeWashColor: string;
  setActiveWashColor: (color: string) => void;
  applyWashToAllZones: (color: string) => void;
  toggleLightingZone: (zone: StageZoneKey) => void;
  audioFileInputRef: React.RefObject<HTMLInputElement | null>;
  handleAudioFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  uploadingAudio: boolean;
  toggleBeatAudioPreview: () => void;
  audioPlayingUrl: string | null;
  stopAudio: () => void;
  litZonesSummary: string;
}

export function BeatTechCuesPanel({
  canEdit,
  currentBeat,
  updateCurrentBeat,
  activeBeatDurationEstimate,
  sceneMovement,
  safeBeatIndex,
  activeWashColor,
  setActiveWashColor,
  applyWashToAllZones,
  toggleLightingZone,
  audioFileInputRef,
  handleAudioFileUpload,
  uploadingAudio,
  toggleBeatAudioPreview,
  audioPlayingUrl,
  stopAudio,
  litZonesSummary,
}: BeatTechCuesPanelProps) {
  const outgoingFast = Object.values(
    sceneMovement.outgoingByBeat[safeBeatIndex] ?? {}
  ).filter((m) => m.paceTier === "sprint" || m.paceTier === "brisk");

  return (
    <div className="flex-1 p-3.5 space-y-4 overflow-y-auto max-h-[520px] lg:max-h-[calc(100vh-11rem)]">
      {canEdit ? (
        <>
          {/* Basic Beat Info */}
          <div className="space-y-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Beat Title
              </label>
              <input
                type="text"
                value={currentBeat.label}
                onChange={(e) => updateCurrentBeat({ label: e.target.value })}
                placeholder="e.g., Beat 1: Opening Picture"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Duration (s)
                </label>
                <input
                  type="number"
                  aria-label="Beat Duration (s)"
                  min={0.5}
                  max={600}
                  step={0.5}
                  value={currentBeat.durationSec ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (!raw) {
                      updateCurrentBeat({ durationSec: undefined });
                      return;
                    }
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      updateCurrentBeat({
                        durationSec: Math.round(parsed * 100) / 100,
                      });
                    }
                  }}
                  placeholder={`~${activeBeatDurationEstimate.durationSec.toFixed(1)}s (est)`}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Page #
                </label>
                <input
                  type="text"
                  value={currentBeat.pageRef || ""}
                  onChange={(e) => updateCurrentBeat({ pageRef: e.target.value })}
                  placeholder="e.g., 14"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Lighting Cue
                </label>
                <input
                  type="text"
                  value={currentBeat.lightingCue || ""}
                  onChange={(e) => updateCurrentBeat({ lightingCue: e.target.value })}
                  placeholder="e.g., LQ 12"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            {outgoingFast.length > 0 && (
              <div className="space-y-1">
                {outgoingFast.map((metric) => {
                  const isSprint = metric.paceTier === "sprint";
                  return (
                    <div
                      key={`beat-pace-${metric.personId}`}
                      className={`flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] ${
                        isSprint
                          ? "bg-red-500/15 border-red-500/40 text-red-200"
                          : "bg-amber-500/15 border-amber-500/35 text-amber-200"
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        {metric.warning ??
                          `${metric.actorName}: ${metric.distanceFt.toFixed(1)} ft in ${metric.durationSec.toFixed(1)}s (${metric.speedFtPerSec.toFixed(1)} ft/s) — brisk cross`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Cue Line
              </label>
              <input
                type="text"
                value={currentBeat.cueLine || ""}
                onChange={(e) => updateCurrentBeat({ cueLine: e.target.value })}
                placeholder="Line or music cue that triggers this move..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                Blocking Notes
              </label>
              <textarea
                rows={3}
                value={currentBeat.notes || ""}
                onChange={(e) => updateCurrentBeat({ notes: e.target.value })}
                placeholder="Crosses, sightlines, prop handoffs..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500 resize-y"
              />
            </div>
          </div>

          {/* LIGHTING ZONES SECTION */}
          <div className="pt-3 border-t border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                <Lightbulb className="w-3.5 h-3.5" />
                Lighting Zones
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => applyWashToAllZones(activeWashColor)}
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => applyWashToAllZones("off")}
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-400"
                >
                  Blackout
                </button>
              </div>
            </div>

            {/* Wash Presets */}
            <div className="flex flex-wrap gap-1">
              {LIGHTING_WASH_PRESETS.map((preset) => {
                const isActive = activeWashColor === preset.color;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setActiveWashColor(preset.color)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold border transition ${
                      isActive
                        ? "border-white text-white bg-zinc-800"
                        : "border-zinc-800 text-zinc-400 bg-zinc-950 hover:text-zinc-200"
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-zinc-600"
                      style={{ backgroundColor: preset.swatch }}
                    />
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* 3x3 Clickable Zone Grid */}
            <div className="grid grid-cols-3 gap-1.5">
              {STAGE_ZONE_KEYS.map((zone) => {
                const wash = currentBeat.lightingZones?.[zone];
                const isLit = Boolean(wash && wash !== "off");
                return (
                  <button
                    key={zone}
                    type="button"
                    onClick={() => toggleLightingZone(zone)}
                    className="py-2 rounded-lg text-[11px] font-bold border transition"
                    style={{
                      backgroundColor: isLit ? `${wash}33` : "#09090b",
                      borderColor: isLit ? wash : "#27272a",
                      color: isLit ? "#ffffff" : "#71717a",
                    }}
                  >
                    {zone}
                  </button>
                );
              })}
            </div>
          </div>

          {/* AUDIO / QLAB CUE SECTION */}
          <div className="pt-3 border-t border-zinc-800 space-y-2.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-400">
              <Music className="w-3.5 h-3.5" />
              Audio / QLab Cue
            </span>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-zinc-400 mb-1">
                  Sound Cue #
                </label>
                <input
                  type="text"
                  value={currentBeat.soundCueNumber || ""}
                  onChange={(e) => updateCurrentBeat({ soundCueNumber: e.target.value })}
                  placeholder="e.g., SQ-12"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-zinc-400 mb-1">
                  Cue Title
                </label>
                <input
                  type="text"
                  value={currentBeat.soundCueTitle || ""}
                  onChange={(e) => updateCurrentBeat({ soundCueTitle: e.target.value })}
                  placeholder="e.g., Piano Intro"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-zinc-400 mb-1">
                Audio URL or Upload (MP3 / WAV)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={currentBeat.audioUrl || ""}
                  onChange={(e) => updateCurrentBeat({ audioUrl: e.target.value })}
                  placeholder="https://... or upload ->"
                  className="flex-1 min-w-0 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg"
                  onChange={handleAudioFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => audioFileInputRef.current?.click()}
                  disabled={uploadingAudio}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 shrink-0 disabled:opacity-50"
                  title="Upload MP3/WAV to Cloud Storage"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingAudio ? "..." : "Upload"}</span>
                </button>
              </div>
            </div>

            {currentBeat.audioUrl && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs">
                <button
                  type="button"
                  onClick={toggleBeatAudioPreview}
                  className="inline-flex items-center gap-1.5 text-purple-300 hover:text-purple-200 font-semibold truncate"
                >
                  {audioPlayingUrl === currentBeat.audioUrl ? (
                    <Square className="w-3 h-3 fill-current shrink-0" />
                  ) : (
                    <Play className="w-3 h-3 fill-current shrink-0" />
                  )}
                  <span className="truncate">
                    {extractAudioFilename(currentBeat.audioUrl) || "Preview Audio"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopAudio();
                    updateCurrentBeat({ audioUrl: "" });
                  }}
                  className="text-zinc-500 hover:text-red-400 p-0.5"
                  title="Remove audio"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
            <div className="text-xs font-bold text-white">{currentBeat.label}</div>
            <div className="flex flex-wrap gap-2 text-[11px]">
              {currentBeat.pageRef && (
                <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  Page {currentBeat.pageRef}
                </span>
              )}
              {currentBeat.lightingCue && (
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                  LX: {currentBeat.lightingCue}
                </span>
              )}
              {currentBeat.soundCueNumber && (
                <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">
                  {currentBeat.soundCueNumber}
                </span>
              )}
            </div>
            {litZonesSummary && (
              <div className="pt-1 border-t border-zinc-800">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-0.5">
                  Lit Zones
                </div>
                <p className="text-xs text-amber-200/90">{litZonesSummary}</p>
              </div>
            )}
            {currentBeat.cueLine && (
              <div className="pt-1 border-t border-zinc-800">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-0.5">
                  Cue Line
                </div>
                <p className="text-xs text-zinc-200 italic">&ldquo;{currentBeat.cueLine}&rdquo;</p>
              </div>
            )}
            {currentBeat.notes ? (
              <div className="pt-1 border-t border-zinc-800">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-0.5">
                  Director&apos;s Notes
                </div>
                <p className="text-xs text-zinc-300 whitespace-pre-wrap">{currentBeat.notes}</p>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">No blocking notes for this beat yet.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
