"use client";

import React from "react";
import { hapticLight } from "@/app/lib/haptics";
import { saveVenueStageProfileAction } from "@/app/actions/blocking";
import { positionsToBlockingState } from "@/app/lib/blocking-script";
import type { resolveBlockingAtLine } from "@/app/lib/blocking-script";
import {
  AlertTriangle,
  FileText,
  Lightbulb,
  Music,
  Play,
  RotateCw,
  Search,
  Square,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  LIGHTING_WASH_PRESETS,
  STAGE_ZONE_KEYS,
  extractAudioFilename,
} from "@/app/lib/blocking-export";
import type {
  BlockingBeat,
  BlockingCastMember,
  BlockingSetPiece,
  SidePanelTab,
  StagePercentPosition,
  BlockingBoardClientProps,
  FixtureCueOverride,
  NormalizedStageCoord,
  PiecePreset,
  PresignedUploadResponse,
  SaveToastState,
  SceneBlockingData,
  SceneTimeline,
  SceneScriptLineDto,
  ScriptLineBlockingState,
  StageZoneKey,
  VenueLightingRig,
  VenueStageProfile,
} from "./blocking-types";
import {
  MIC_CHANNELS,
  PIECE_COLORS,
  clamp,
  evaluateSceneMovementMetrics,
  getActorColor,
  DEFAULT_STAGE_CONFIG,
  buildSceneTimeline,
  computeDefaultActorPlacement,
  sampleTimelineAtTime,
  computeDefaultSetPiecePlacement,
  getInitials,
  getLightingRigPresetById,
  getStagePresetById,
  normalizeAngleDeg,
  normalizedToPercent,
  roundToTenth,
  stagePresetToVenueProfile,
} from "./blocking-math";

type SceneMovementSummary = ReturnType<typeof evaluateSceneMovementMetrics>;

export interface BlockingInlineInspectorBarProps {
  canEdit: boolean;
  selectedPiece: BlockingSetPiece | null;
  selectedActor: BlockingCastMember | null;
  selectedActorId: string | null;
  highlightedSet: Set<string>;
  effectiveMicAssignments: Record<string, number>;
  activePositions: Record<string, StagePercentPosition>;
  hasScriptLines: boolean;
  updateSelectedPiece: (patch: Partial<BlockingSetPiece>) => void;
  deleteSelectedPiece: () => void;
  removeActorFromBeat: (personId: string) => void;
}

export function BlockingInlineInspectorBar({
  canEdit,
  selectedPiece,
  selectedActor,
  selectedActorId,
  highlightedSet,
  effectiveMicAssignments,
  activePositions,
  hasScriptLines,
  updateSelectedPiece,
  deleteSelectedPiece,
  removeActorFromBeat,
}: BlockingInlineInspectorBarProps) {
  return (
    <>
          {/* INLINE INSPECTOR BAR FOR SELECTED SET PIECE OR ACTOR */}
          {canEdit && selectedPiece && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-blue-500/40 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400">
                  Set Piece
                </span>
                <input
                  type="text"
                  value={selectedPiece.label}
                  onChange={(e) => updateSelectedPiece({ label: e.target.value })}
                  className="bg-zinc-950 border border-zinc-700 rounded-md px-2 py-1 text-xs text-white w-36 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  placeholder="Piece label"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateSelectedPiece({
                      rotation: ((selectedPiece.rotation || 0) + 15) % 360,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                  title="Rotate +15°"
                >
                  <RotateCw className="w-3 h-3" /> +15°
                </button>
                <div className="flex items-center gap-1">
                  <span className="text-zinc-500">W</span>
                  <input
                    type="number"
                    min={3}
                    max={50}
                    value={Math.round(selectedPiece.w)}
                    onChange={(e) =>
                      updateSelectedPiece({
                        w: clamp(Number(e.target.value) || 8, 3, 50),
                      })
                    }
                    className="w-12 bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-xs text-white"
                  />
                  <span className="text-zinc-500">H</span>
                  <input
                    type="number"
                    min={3}
                    max={40}
                    value={Math.round(selectedPiece.h)}
                    onChange={(e) =>
                      updateSelectedPiece({
                        h: clamp(Number(e.target.value) || 8, 3, 40),
                      })
                    }
                    className="w-12 bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-xs text-white"
                  />
                </div>
                <div className="flex items-center gap-1">
                  {PIECE_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateSelectedPiece({ color: hex })}
                      className={`w-4 h-4 rounded-full border ${
                        selectedPiece.color === hex
                          ? "border-white scale-110"
                          : "border-zinc-700"
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Set color ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={deleteSelectedPiece}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          )}

          {selectedActor && selectedActorId && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
                  style={{
                    backgroundColor:
                      !canEdit && highlightedSet.has(selectedActorId)
                        ? "#f59e0b"
                        : getActorColor(selectedActor.personId),
                  }}
                >
                  {getInitials(selectedActor.name)}
                </span>
                <div>
                  <span className="font-bold text-white">{selectedActor.name}</span>
                  <span className="text-zinc-400 ml-2">{selectedActor.roleName}</span>
                  {effectiveMicAssignments[selectedActorId] && (
                    <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                      Mic Ch {effectiveMicAssignments[selectedActorId]}
                    </span>
                  )}
                </div>
              </div>

              {canEdit && activePositions[selectedActorId] && (
                <button
                  type="button"
                  onClick={() => removeActorFromBeat(selectedActorId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-red-500/20 text-zinc-300 hover:text-red-300 transition"
                >
                  <X className="w-3.5 h-3.5" />{" "}
                  {hasScriptLines ? "Remove on This Line" : "Remove from Beat"}
                </button>
              )}
            </div>
          )}
    </>
  );
}

export interface BlockingCueInspectorProps {
  panelOpen: boolean;
  panelTab: SidePanelTab;
  setPanelTab: (tab: SidePanelTab) => void;
  canEdit: boolean;
  onStageEntries: Array<[string, StagePercentPosition]>;
  activeCast: BlockingCastMember[];
  castSearch: string;
  setCastSearch: (value: string) => void;
  filteredCast: BlockingCastMember[];
  activePositions: Record<string, StagePercentPosition>;
  highlightedSet: Set<string>;
  effectiveMicAssignments: Record<string, number>;
  setSelectedActorId: (id: string | null) => void;
  setSelectedPieceId: (id: string | null) => void;
  placeActorOnStage: (personId: string) => void;
  handleMicChange: (personId: string, rawVal: string) => void;
  removeActorFromBeat: (personId: string) => void;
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

export function BlockingCueInspector({
  panelOpen,
  panelTab,
  setPanelTab,
  canEdit,
  onStageEntries,
  activeCast,
  castSearch,
  setCastSearch,
  filteredCast,
  activePositions,
  highlightedSet,
  effectiveMicAssignments,
  setSelectedActorId,
  setSelectedPieceId,
  placeActorOnStage,
  handleMicChange,
  removeActorFromBeat,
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
}: BlockingCueInspectorProps) {
  return (
    <>
        {/* COLLAPSIBLE SIDE / BOTTOM PANEL */}
        {panelOpen && (
          <aside className="w-full lg:w-80 xl:w-96 border-t lg:border-t-0 lg:border-l border-zinc-800 bg-zinc-900/50 flex flex-col shrink-0">
            {/* Panel Tab Switcher */}
            <div className="flex border-b border-zinc-800">
              <button
                type="button"
                onClick={() => setPanelTab("cast")}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold border-b-2 transition ${
                  panelTab === "cast"
                    ? "border-blue-500 text-white bg-zinc-900/60"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Cast & Mics ({onStageEntries.length}/{activeCast.length})
              </button>
              <button
                type="button"
                onClick={() => setPanelTab("notes")}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold border-b-2 transition ${
                  panelTab === "notes"
                    ? "border-blue-500 text-white bg-zinc-900/60"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Beat & Tech Cues
              </button>
            </div>

            {/* CAST TRAY & MIC ASSIGNMENTS */}
            {panelTab === "cast" && (
              <div className="flex-1 flex flex-col min-h-0 p-3 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={castSearch}
                    onChange={(e) => setCastSearch(e.target.value)}
                    placeholder="Filter cast or role..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {canEdit && (
                  <p className="text-[11px] text-zinc-500">
                    Tap an actor to place on stage, or assign their wireless mic channel
                    (Ch 1–16).
                  </p>
                )}

                <div className="flex-1 overflow-y-auto max-h-[360px] lg:max-h-[calc(100vh-16rem)] space-y-1.5 pr-1">
                  {filteredCast.length === 0 ? (
                    <div className="text-center py-8 text-xs text-zinc-500">
                      No cast members found.
                    </div>
                  ) : (
                    filteredCast.map((member) => {
                      const pid = String(member.personId);
                      const isOnStage = Boolean(activePositions[pid]);
                      const isHighlighted = !canEdit && highlightedSet.has(pid);
                      const micCh = effectiveMicAssignments[pid];

                      return (
                        <div
                          key={pid}
                          draggable={canEdit}
                          onDragStart={(e) => {
                            if (!canEdit) return;
                            e.dataTransfer.setData("text/x-blocking-person-id", pid);
                            e.dataTransfer.effectAllowed = "copy";
                          }}
                          onClick={() => {
                            if (!canEdit) {
                              if (isOnStage) setSelectedActorId(pid);
                              return;
                            }
                            if (isOnStage) {
                              setSelectedActorId(pid);
                              setSelectedPieceId(null);
                            } else {
                              placeActorOnStage(pid);
                            }
                          }}
                          className={`flex items-center justify-between gap-2 p-2 rounded-xl border transition ${
                            isHighlighted
                              ? "bg-amber-500/15 border-amber-500/40"
                              : isOnStage
                              ? "bg-zinc-900 border-blue-500/30"
                              : "bg-zinc-950/70 border-zinc-800/80 hover:border-zinc-700"
                          } ${canEdit || isOnStage ? "cursor-pointer" : "opacity-60"}`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                              style={{
                                backgroundColor: isHighlighted
                                  ? "#f59e0b"
                                  : getActorColor(member.personId),
                              }}
                            >
                              {getInitials(member.name)}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-zinc-100 truncate">
                                {member.name}
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">
                                {member.roleName}
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canEdit && (
                              <select
                                aria-label={`Mic channel for ${member.name}`}
                                value={micCh ?? ""}
                                onChange={(e) => handleMicChange(pid, e.target.value)}
                                className={`bg-zinc-950 border rounded-md px-1.5 py-0.5 text-[10px] font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                  micCh
                                    ? "border-emerald-500/50 text-emerald-300"
                                    : "border-zinc-800 text-zinc-500"
                                }`}
                              >
                                <option value="">Mic</option>
                                {MIC_CHANNELS.map((ch) => (
                                  <option key={ch} value={ch}>
                                    Ch {ch}
                                  </option>
                                ))}
                              </select>
                            )}

                            {isOnStage ? (
                              <>
                                <span
                                  onClick={() => setSelectedActorId(pid)}
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    isHighlighted
                                      ? "bg-amber-500/25 text-amber-200"
                                      : "bg-emerald-500/15 text-emerald-300"
                                  }`}
                                >
                                  On
                                </span>
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => removeActorFromBeat(pid)}
                                    className="p-1 rounded text-zinc-500 hover:text-red-400 hover:bg-red-500/10"
                                    title="Remove from beat"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            ) : canEdit ? (
                              <button
                                type="button"
                                onClick={() => placeActorOnStage(pid)}
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                              >
                                + Place
                              </button>
                            ) : (
                              <span className="text-[10px] text-zinc-600">Off</span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* BEAT NOTES + LIGHTING ZONES + AUDIO CUE */}
            {panelTab === "notes" && (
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
                            onChange={(e) =>
                              updateCurrentBeat({ pageRef: e.target.value })
                            }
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
                            onChange={(e) =>
                              updateCurrentBeat({ lightingCue: e.target.value })
                            }
                            placeholder="e.g., LQ 12"
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      {(() => {
                        const outgoingFast = Object.values(
                          sceneMovement.outgoingByBeat[safeBeatIndex] ?? {}
                        ).filter(
                          (m) => m.paceTier === "sprint" || m.paceTier === "brisk"
                        );
                        if (outgoingFast.length === 0) return null;
                        return (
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
                                      `${metric.actorName}: ${metric.distanceFt.toFixed(
                                        1
                                      )} ft in ${metric.durationSec.toFixed(
                                        1
                                      )}s (${metric.speedFtPerSec.toFixed(
                                        1
                                      )} ft/s) — brisk cross`}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}

                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                          Cue Line
                        </label>
                        <input
                          type="text"
                          value={currentBeat.cueLine || ""}
                          onChange={(e) =>
                            updateCurrentBeat({ cueLine: e.target.value })
                          }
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
                            onChange={(e) =>
                              updateCurrentBeat({ soundCueNumber: e.target.value })
                            }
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
                            onChange={(e) =>
                              updateCurrentBeat({ soundCueTitle: e.target.value })
                            }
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
                            onChange={(e) =>
                              updateCurrentBeat({ audioUrl: e.target.value })
                            }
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
                              {extractAudioFilename(currentBeat.audioUrl) ||
                                "Preview Audio"}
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
                      <div className="text-xs font-bold text-white">
                        {currentBeat.label}
                      </div>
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
                          <p className="text-xs text-zinc-200 italic">
                            &ldquo;{currentBeat.cueLine}&rdquo;
                          </p>
                        </div>
                      )}
                      {currentBeat.notes ? (
                        <div className="pt-1 border-t border-zinc-800">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-0.5">
                            Director&apos;s Notes
                          </div>
                          <p className="text-xs text-zinc-300 whitespace-pre-wrap">
                            {currentBeat.notes}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-zinc-500">
                          No blocking notes for this beat yet.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
    </>
  );
}

export interface UseBlockingStageMutationsParams {
  tenant: string;
  productionId: number;
  canEdit: boolean;
  canSaveVenueDefaults: boolean;
  isDemoMode: boolean;
  venue: BlockingBoardClientProps["venue"];
  selectedSceneId: number | null;
  currentData: SceneBlockingData | null;
  currentBeat: BlockingBeat | null;
  beats: BlockingBeat[];
  safeBeatIndex: number;
  hasScriptLines: boolean;
  activeScriptLine: SceneScriptLineDto | null;
  activePositions: Record<string, StagePercentPosition>;
  resolvedScriptBlocking: ReturnType<typeof resolveBlockingAtLine> | null;
  defaultSceneBlockingState: ScriptLineBlockingState | null;
  activeCast: BlockingCastMember[];
  castById: Map<string, BlockingCastMember>;
  selectedActorId: string | null;
  selectedPieceId: string | null;
  sharedMicAssignments: Record<string, number>;
  savingVenueProfile: boolean;
  isContinuousTimelineActive: boolean;
  timelineSample: ReturnType<typeof sampleTimelineAtTime>;
  sceneTimeline: SceneTimeline;
  playheadRef: React.MutableRefObject<number>;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  setIsScrubbingTimeline: React.Dispatch<React.SetStateAction<boolean>>;
  setSceneDataMap: React.Dispatch<React.SetStateAction<Record<number, SceneBlockingData>>>;
  activeWashColor: string;
  audioPlayingUrl: string | null;
  isMuted: boolean;
  activeVenueRig: VenueLightingRig;
  currentVenueStageProfile: VenueStageProfile;
  nextIdRef: React.MutableRefObject<number>;
  audioRef: React.MutableRefObject<HTMLAudioElement | null>;
  scriptDragDirtyRef: React.MutableRefObject<ScriptLineBlockingState | null>;
  stopAudio: () => void;
  updateCurrentData: (updater: (prev: SceneBlockingData) => SceneBlockingData) => void;
  persistActiveLineKeyframe: (nextState: ScriptLineBlockingState | null) => Promise<void>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setBeatIndex: React.Dispatch<React.SetStateAction<number>>;
  setSelectedActorId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedPieceId: React.Dispatch<React.SetStateAction<string | null>>;
  setSharedMicAssignments: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setUploadingAudio: React.Dispatch<React.SetStateAction<boolean>>;
  setAudioPlayingUrl: React.Dispatch<React.SetStateAction<string | null>>;
  setSaveToast: React.Dispatch<React.SetStateAction<SaveToastState | null>>;
  setScriptLinesMap: React.Dispatch<React.SetStateAction<Record<number, SceneScriptLineDto[]>>>;
  setStageProfileDraft: React.Dispatch<React.SetStateAction<Omit<VenueStageProfile, "defaultLightingRig">>>;
  setVenueDefaultRig: React.Dispatch<React.SetStateAction<VenueLightingRig>>;
  setSavedVenueProfile: React.Dispatch<React.SetStateAction<VenueStageProfile | null>>;
  setSavingVenueProfile: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useBlockingStageMutations({
  tenant,
  productionId,
  canEdit,
  canSaveVenueDefaults,
  isDemoMode,
  venue,
  selectedSceneId,
  currentData,
  currentBeat,
  beats,
  safeBeatIndex,
  hasScriptLines,
  activeScriptLine,
  activePositions,
  resolvedScriptBlocking,
  defaultSceneBlockingState,
  activeCast,
  castById,
  selectedActorId,
  selectedPieceId,
  sharedMicAssignments,
  savingVenueProfile,
  isContinuousTimelineActive,
  timelineSample,
  sceneTimeline,
  playheadRef,
  setPlayheadSec,
  setIsScrubbingTimeline,
  setSceneDataMap,
  activeWashColor,
  audioPlayingUrl,
  isMuted,
  activeVenueRig,
  currentVenueStageProfile,
  nextIdRef,
  audioRef,
  scriptDragDirtyRef,
  stopAudio,
  updateCurrentData,
  persistActiveLineKeyframe,
  setIsPlaying,
  setBeatIndex,
  setSelectedActorId,
  setSelectedPieceId,
  setSharedMicAssignments,
  setUploadingAudio,
  setAudioPlayingUrl,
  setSaveToast,
  setScriptLinesMap,
  setStageProfileDraft,
  setVenueDefaultRig,
  setSavedVenueProfile,
  setSavingVenueProfile,
}: UseBlockingStageMutationsParams) {
  // Beat controls
  const handleAddBeat = () => {
    if (!canEdit || !currentData) return;
    setIsPlaying(false);
    stopAudio();
    setIsScrubbingTimeline(false);
    const basePositions = currentBeat ? { ...currentBeat.positions } : {};
    const baseZones = currentBeat?.lightingZones ? { ...currentBeat.lightingZones } : {};
    const nextOrder = currentData.beats.length + 1;
    const seq = nextIdRef.current++;
    const newBeat: BlockingBeat = {
      id: `beat-${nextOrder}-${seq}`,
      order: nextOrder,
      label: `Beat ${nextOrder}`,
      pageRef: currentBeat?.pageRef || "",
      cueLine: "",
      notes: "",
      lightingCue: currentBeat?.lightingCue || "",
      soundCueNumber: "",
      soundCueTitle: "",
      audioUrl: "",
      lightingZones: baseZones,
      positions: basePositions,
    };
    const nextBeats = [...currentData.beats, newBeat].map((b, idx) => ({
      ...b,
      order: idx + 1,
    }));
    const nextTimeline = buildSceneTimeline(nextBeats);
    const newBeatStartSec =
      nextTimeline.beats[nextBeats.length - 1]?.startTimeSec ?? 0;
    updateCurrentData((prev) => ({
      ...prev,
      beats: [...prev.beats, newBeat].map((b, idx) => ({ ...b, order: idx + 1 })),
    }));
    playheadRef.current = newBeatStartSec;
    setPlayheadSec(newBeatStartSec);
    setBeatIndex(currentData.beats.length);
  };

  const handleDeleteBeat = () => {
    if (!canEdit || !currentData || currentData.beats.length <= 1) return;
    setIsPlaying(false);
    stopAudio();
    setIsScrubbingTimeline(false);
    const nextIdx = Math.max(0, safeBeatIndex - 1);
    const filteredBeats = currentData.beats
      .filter((_, idx) => idx !== safeBeatIndex)
      .map((b, idx) => ({ ...b, order: idx + 1 }));
    const nextTimeline = buildSceneTimeline(filteredBeats);
    const targetStartSec = nextTimeline.beats[nextIdx]?.startTimeSec ?? 0;
    updateCurrentData((prev) => {
      const filtered = prev.beats
        .filter((_, idx) => idx !== safeBeatIndex)
        .map((b, idx) => ({ ...b, order: idx + 1 }));
      return { ...prev, beats: filtered };
    });
    playheadRef.current = targetStartSec;
    setPlayheadSec(targetStartSec);
    setBeatIndex(nextIdx);
  };

  const updateCurrentBeat = (patch: Partial<BlockingBeat>) => {
    updateCurrentData((prev) => ({
      ...prev,
      beats: prev.beats.map((b, idx) =>
        idx === safeBeatIndex ? { ...b, ...patch } : b
      ),
    }));
  };

  // Lighting zone controls
  const toggleLightingZone = (zone: StageZoneKey) => {
    if (!canEdit || !currentBeat) return;
    const currentZones = { ...(currentBeat.lightingZones || {}) };
    if (activeWashColor === "off" || currentZones[zone] === activeWashColor) {
      currentZones[zone] = "off";
    } else {
      currentZones[zone] = activeWashColor;
    }
    updateCurrentBeat({ lightingZones: currentZones });
  };

  const applyWashToAllZones = (color: string) => {
    if (!canEdit || !currentBeat) return;
    const nextZones: Partial<Record<StageZoneKey, string>> = {};
    for (const z of STAGE_ZONE_KEYS) {
      nextZones[z] = color;
    }
    updateCurrentBeat({ lightingZones: nextZones });
  };

  // Mic assignment handler
  const handleMicChange = (personId: string, rawVal: string) => {
    if (!canEdit) return;
    const ch = Number(rawVal);
    setSharedMicAssignments((prev) => {
      const next = { ...prev };
      if (!rawVal || !Number.isFinite(ch) || ch < 1 || ch > 16) {
        delete next[personId];
      } else {
        next[personId] = ch;
      }
      return next;
    });
    updateCurrentData((prev) => {
      const nextMics = { ...(prev.micAssignments || {}), ...sharedMicAssignments };
      if (!rawVal || !Number.isFinite(ch) || ch < 1 || ch > 16) {
        delete nextMics[personId];
      } else {
        nextMics[personId] = ch;
      }
      return {
        ...prev,
        micAssignments: nextMics,
      };
    });
  };

  // Audio upload via /api/upload
  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !canEdit || !currentBeat) return;

    setUploadingAudio(true);
    setSaveToast(null);
    try {
      const presignRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          fileType: file.type,
          tenant,
          folder: "blocking-audio",
          sizeBytes: file.size,
        }),
      });
      const presignData = (await presignRes.json()) as PresignedUploadResponse;
      if (!presignRes.ok || !presignData?.uploadUrl || !presignData?.publicUrl) {
        throw new Error(presignData?.error || "Could not prepare audio upload.");
      }

      const putRes = await fetch(presignData.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": presignData.contentType || file.type || "audio/mpeg",
        },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error("Audio upload failed.");
      }

      const defaultTitle = file.name.replace(/\.[^.]+$/, "");
      updateCurrentBeat({
        audioUrl: presignData.publicUrl,
        soundCueTitle: currentBeat.soundCueTitle || defaultTitle,
      });
      setSaveToast({ type: "success", text: `Attached ${file.name}` });
    } catch (err) {
      setSaveToast({
        type: "error",
        text: err instanceof Error ? err.message : "Audio upload failed",
      });
    } finally {
      setUploadingAudio(false);
    }
  };

  // Manual audio cue preview toggle
  const toggleBeatAudioPreview = () => {
    const url = currentBeat?.audioUrl?.trim();
    const el = audioRef.current;
    if (!url || !el) return;

    if (audioPlayingUrl === url && !el.paused) {
      stopAudio();
      return;
    }

    if (el.src !== url) {
      el.src = url;
    }
    el.muted = isMuted;
    el.currentTime = 0;
    el.play()
      .then(() => setAudioPlayingUrl(url))
      .catch(() => {
        setSaveToast({ type: "error", text: "Unable to play audio URL." });
      });
  };

  // Actor placement
  const placeActorOnStage = (
    personId: string,
    customCoords?: StagePercentPosition
  ) => {
    if (!canEdit || !currentBeat) return;
    const basePositions = hasScriptLines ? activePositions : currentBeat.positions;
    const existingCount = Object.keys(basePositions).length;
    const coords = customCoords ?? computeDefaultActorPlacement(existingCount);

    if (hasScriptLines && activeScriptLine) {
      const nextPositions = {
        ...activePositions,
        [personId]: coords,
      };
      const nextBlockingState = positionsToBlockingState(
        nextPositions,
        castById,
        getActorColor,
        activeScriptLine.blockingState?.notes
      );
      void persistActiveLineKeyframe(nextBlockingState);
    } else {
      updateCurrentData((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) =>
          idx === safeBeatIndex
            ? {
                ...b,
                positions: {
                  ...b.positions,
                  [personId]: coords,
                },
              }
            : b
        ),
      }));
    }
    setSelectedActorId(personId);
    setSelectedPieceId(null);
  };

  const removeActorFromBeat = (personId: string) => {
    if (!canEdit || !currentBeat) return;
    if (hasScriptLines && activeScriptLine) {
      const nextPositions = { ...activePositions };
      delete nextPositions[personId];
      const nextBlockingState = positionsToBlockingState(
        nextPositions,
        castById,
        getActorColor,
        activeScriptLine.blockingState?.notes
      );
      void persistActiveLineKeyframe(nextBlockingState);
    } else {
      updateCurrentData((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) => {
          if (idx !== safeBeatIndex) return b;
          const nextPositions = { ...b.positions };
          delete nextPositions[personId];
          return { ...b, positions: nextPositions };
        }),
      }));
    }
    if (selectedActorId === personId) setSelectedActorId(null);
  };

  // Set pieces
  const addSetPiece = (preset: PiecePreset) => {
    if (!canEdit || !currentData) return;
    const count = currentData.setPieces.length;
    const seq = nextIdRef.current++;
    const placement = computeDefaultSetPiecePlacement(count);
    const newPiece: BlockingSetPiece = {
      id: `piece-${preset.key}-${count + 1}-${seq}`,
      label: preset.defaultName,
      shape: preset.shape,
      x: placement.x,
      y: placement.y,
      w: preset.w,
      h: preset.h,
      rotation: 0,
      color: preset.color,
    };
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: [...prev.setPieces, newPiece],
    }));
    setSelectedPieceId(newPiece.id);
    setSelectedActorId(null);
  };

  const updateSelectedPiece = (patch: Partial<BlockingSetPiece>) => {
    if (!canEdit || !selectedPieceId) return;
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: prev.setPieces.map((p) =>
        p.id === selectedPieceId ? { ...p, ...patch } : p
      ),
    }));
  };

  const deleteSelectedPiece = () => {
    if (!canEdit || !selectedPieceId) return;
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: prev.setPieces.filter((p) => p.id !== selectedPieceId),
    }));
    setSelectedPieceId(null);
  };

  // Stage interaction handlers (normalized 0.0..1.0 (x, z) coordinates)
  const handleSelectActor = (personId: string) => {
    setSelectedActorId(personId);
    setSelectedPieceId(null);
  };

  const handleSelectPiece = (pieceId: string) => {
    setSelectedPieceId(pieceId);
    setSelectedActorId(null);
  };

  const handleClearStageSelection = () => {
    setSelectedActorId(null);
    setSelectedPieceId(null);
  };

  const handleMoveActor = (personId: string, coord: NormalizedStageCoord) => {
    if (!canEdit) return;
    const targetBeatIdx = isContinuousTimelineActive
      ? timelineSample.beatIndex
      : safeBeatIndex;
    if (isContinuousTimelineActive) {
      const startSec = sceneTimeline.beats[targetBeatIdx]?.startTimeSec ?? 0;
      setBeatIndex(targetBeatIdx);
      playheadRef.current = startSec;
      setPlayheadSec(startSec);
      setIsScrubbingTimeline(false);
    }
    const existingFacing =
      activePositions[personId]?.facingDeg ??
      currentBeat?.positions[personId]?.facingDeg;
    const basePos = normalizedToPercent(coord);
    const nextPos: StagePercentPosition =
      existingFacing !== undefined && Number.isFinite(existingFacing)
        ? { ...basePos, facingDeg: existingFacing }
        : basePos;

    if (hasScriptLines && activeScriptLine && selectedSceneId !== null) {
      const nextPositions = {
        ...activePositions,
        [personId]: nextPos,
      };
      const nextBlockingState = positionsToBlockingState(
        nextPositions,
        castById,
        getActorColor,
        activeScriptLine.blockingState?.notes
      );
      scriptDragDirtyRef.current = nextBlockingState;
      const targetLineId = activeScriptLine.id;
      setScriptLinesMap((prev) => ({
        ...prev,
        [selectedSceneId]: (prev[selectedSceneId] ?? []).map((l) =>
          l.id === targetLineId ? { ...l, blockingState: nextBlockingState } : l
        ),
      }));
      // Keep the synced beat in sceneDataMap aligned so Beat Scrubber & 2D/3D stay consistent
      setSceneDataMap((prevMap) => {
        const existing = prevMap[selectedSceneId];
        if (!existing || !existing.beats[targetBeatIdx]) return prevMap;
        return {
          ...prevMap,
          [selectedSceneId]: {
            ...existing,
            beats: existing.beats.map((b, idx) =>
              idx === targetBeatIdx && b.positions[personId]
                ? {
                    ...b,
                    positions: {
                      ...b.positions,
                      [personId]: nextPos,
                    },
                  }
                : b
            ),
          },
        };
      });
    } else {
      updateCurrentData((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) =>
          idx === targetBeatIdx
            ? {
                ...b,
                positions: {
                  ...b.positions,
                  [personId]: nextPos,
                },
              }
            : b
        ),
      }));
    }
  };

  const handleRotateActor = (personId: string, facingDeg: number) => {
    if (!canEdit) return;
    const targetBeatIdx = isContinuousTimelineActive
      ? timelineSample.beatIndex
      : safeBeatIndex;
    if (isContinuousTimelineActive) {
      const startSec = sceneTimeline.beats[targetBeatIdx]?.startTimeSec ?? 0;
      setBeatIndex(targetBeatIdx);
      playheadRef.current = startSec;
      setPlayheadSec(startSec);
      setIsScrubbingTimeline(false);
    }

    const existingPos =
      activePositions[personId] ?? currentBeat?.positions[personId];
    if (!existingPos) return;

    const normalizedFacing = roundToTenth(normalizeAngleDeg(facingDeg));
    const nextPos: StagePercentPosition = {
      x: existingPos.x,
      y: existingPos.y,
      facingDeg: normalizedFacing,
    };

    if (hasScriptLines && activeScriptLine && selectedSceneId !== null) {
      const nextPositions = {
        ...activePositions,
        [personId]: nextPos,
      };
      const nextBlockingState = positionsToBlockingState(
        nextPositions,
        castById,
        getActorColor,
        activeScriptLine.blockingState?.notes
      );
      scriptDragDirtyRef.current = nextBlockingState;
      const targetLineId = activeScriptLine.id;
      setScriptLinesMap((prev) => ({
        ...prev,
        [selectedSceneId]: (prev[selectedSceneId] ?? []).map((l) =>
          l.id === targetLineId ? { ...l, blockingState: nextBlockingState } : l
        ),
      }));
      setSceneDataMap((prevMap) => {
        const existing = prevMap[selectedSceneId];
        if (!existing || !existing.beats[targetBeatIdx]) return prevMap;
        return {
          ...prevMap,
          [selectedSceneId]: {
            ...existing,
            beats: existing.beats.map((b, idx) =>
              idx === targetBeatIdx && b.positions[personId]
                ? {
                    ...b,
                    positions: {
                      ...b.positions,
                      [personId]: {
                        ...b.positions[personId],
                        facingDeg: normalizedFacing,
                      },
                    },
                  }
                : b
            ),
          },
        };
      });
    } else {
      updateCurrentData((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) =>
          idx === targetBeatIdx
            ? {
                ...b,
                positions: {
                  ...b.positions,
                  [personId]: nextPos,
                },
              }
            : b
        ),
      }));
    }
  };

  const handleMovePiece = (pieceId: string, coord: NormalizedStageCoord) => {
    if (!canEdit) return;
    const nextPos = normalizedToPercent(coord);
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: prev.setPieces.map((p) =>
        p.id === pieceId ? { ...p, x: nextPos.x, y: nextPos.y } : p
      ),
    }));
  };

  const handleActorDragEnd = () => {
    hapticLight();
    if (scriptDragDirtyRef.current) {
      const pendingState = scriptDragDirtyRef.current;
      scriptDragDirtyRef.current = null;
      void persistActiveLineKeyframe(pendingState);
    }
  };

  const handleActorRotateEnd = () => {
    hapticLight();
    if (scriptDragDirtyRef.current) {
      const pendingState = scriptDragDirtyRef.current;
      scriptDragDirtyRef.current = null;
      void persistActiveLineKeyframe(pendingState);
    }
  };

  const handlePieceDragEnd = () => {
    hapticLight();
  };

  const handleSelectStagePreset = (nextPresetId: string) => {
    const preset = getStagePresetById(nextPresetId);
    const nextProfile = stagePresetToVenueProfile(preset);
    setStageProfileDraft({
      stagePresetId: nextProfile.stagePresetId,
      widthFeet: nextProfile.widthFeet,
      depthFeet: nextProfile.depthFeet,
      apronFeet: nextProfile.apronFeet,
      wingWidthFeet: nextProfile.wingWidthFeet,
      prosceniumHeightFeet: nextProfile.prosceniumHeightFeet,
      deckElevationFeet: nextProfile.deckElevationFeet,
    });
    setVenueDefaultRig(nextProfile.defaultLightingRig);
    if (canEdit) {
      updateCurrentData((prev) => ({
        ...prev,
        stageConfig: {
          ...(prev.stageConfig || DEFAULT_STAGE_CONFIG),
          widthFt: nextProfile.widthFeet,
          depthFt: nextProfile.depthFeet,
        },
        rigConfig: nextProfile.defaultLightingRig,
      }));
    }
  };

  const handleStageDimensionChange = (
    field: "widthFeet" | "depthFeet",
    rawValue: string
  ) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const clampedVal =
      field === "widthFeet"
        ? roundToTenth(clamp(parsed, 10, 120))
        : roundToTenth(clamp(parsed, 8, 80));
    setStageProfileDraft((prev) => ({
      ...prev,
      [field]: clampedVal,
    }));
    if (canEdit) {
      updateCurrentData((prev) => {
        const baseStageConfig = prev.stageConfig || DEFAULT_STAGE_CONFIG;
        return {
          ...prev,
          stageConfig: {
            ...baseStageConfig,
            widthFt: field === "widthFeet" ? clampedVal : baseStageConfig.widthFt,
            depthFt: field === "depthFeet" ? clampedVal : baseStageConfig.depthFt,
          },
        };
      });
    }
  };

  const handleSelectLightingRigPreset = (nextPresetId: string) => {
    const presetRig = getLightingRigPresetById(nextPresetId);
    setVenueDefaultRig(presetRig);
    if (canEdit) {
      updateCurrentData((prev) => ({
        ...prev,
        rigConfig: presetRig,
      }));
    }
  };

  const handleUpdateVenueRig = (nextRig: VenueLightingRig) => {
    setVenueDefaultRig(nextRig);
    if (canEdit) {
      updateCurrentData((prev) => ({
        ...prev,
        rigConfig: nextRig,
      }));
    }
  };

  const handleSaveVenueDefaults = async () => {
    if (!canSaveVenueDefaults || !venue || isDemoMode || savingVenueProfile) {
      return;
    }
    setSavingVenueProfile(true);
    setSaveToast(null);
    const result = await saveVenueStageProfileAction(
      tenant,
      venue.id,
      currentVenueStageProfile,
      productionId
    );
    setSavingVenueProfile(false);

    if (result.ok) {
      const persisted = result.stageProfile ?? currentVenueStageProfile;
      setSavedVenueProfile(persisted);
      setStageProfileDraft({
        stagePresetId: persisted.stagePresetId,
        widthFeet: persisted.widthFeet,
        depthFeet: persisted.depthFeet,
        apronFeet: persisted.apronFeet,
        wingWidthFeet: persisted.wingWidthFeet,
        prosceniumHeightFeet: persisted.prosceniumHeightFeet,
        deckElevationFeet: persisted.deckElevationFeet,
      });
      setVenueDefaultRig(persisted.defaultLightingRig);
      setSaveToast({
        type: "success",
        text: `Saved stage & lighting defaults for ${venue.name}`,
      });
    } else {
      setSaveToast({
        type: "error",
        text: result.error || `Failed to save defaults for ${venue.name}`,
      });
    }
  };

  const handleUpsertFixtureOverride = (override: FixtureCueOverride) => {
    if (!canEdit) return;
    const targetBeatIdx = isContinuousTimelineActive
      ? timelineSample.beatIndex
      : safeBeatIndex;
    if (isContinuousTimelineActive) {
      const startSec = sceneTimeline.beats[targetBeatIdx]?.startTimeSec ?? 0;
      setBeatIndex(targetBeatIdx);
      playheadRef.current = startSec;
      setPlayheadSec(startSec);
      setIsScrubbingTimeline(false);
    }
    updateCurrentData((prev) => ({
      ...prev,
      beats: prev.beats.map((b, idx) => {
        if (idx !== targetBeatIdx) return b;
        const existing = b.fixtureOverrides ?? [];
        const hasMatch = existing.some((o) => o.fixtureId === override.fixtureId);
        return {
          ...b,
          fixtureOverrides: hasMatch
            ? existing.map((o) =>
                o.fixtureId === override.fixtureId ? override : o
              )
            : [...existing, override],
        };
      }),
    }));
  };

  const handleClearFixtureOverride = (fixtureId: string) => {
    if (!canEdit) return;
    const targetBeatIdx = isContinuousTimelineActive
      ? timelineSample.beatIndex
      : safeBeatIndex;
    updateCurrentData((prev) => ({
      ...prev,
      beats: prev.beats.map((b, idx) => {
        if (idx !== targetBeatIdx) return b;
        const nextOverrides = (b.fixtureOverrides ?? []).filter(
          (o) => o.fixtureId !== fixtureId
        );
        return {
          ...b,
          fixtureOverrides: nextOverrides.length > 0 ? nextOverrides : undefined,
        };
      }),
    }));
  };

  const handleMoveFixtureFocus = (
    fixtureId: string,
    coord: NormalizedStageCoord
  ) => {
    if (!canEdit) return;
    const existing = currentBeat?.fixtureOverrides?.find(
      (o) => o.fixtureId === fixtureId
    );
    handleUpsertFixtureOverride({
      ...(existing ?? { fixtureId, enabled: true, intensity: 1 }),
      targetNormalized: coord,
    });
  };

  const handleFixtureFocusDragEnd = () => {
    hapticLight();
  };

  const handleDropActor = (personId: string, coord: NormalizedStageCoord) => {
    if (!canEdit) return;
    if (isContinuousTimelineActive) {
      const targetBeatIdx = timelineSample.beatIndex;
      const startSec = sceneTimeline.beats[targetBeatIdx]?.startTimeSec ?? 0;
      setBeatIndex(targetBeatIdx);
      playheadRef.current = startSec;
      setPlayheadSec(startSec);
      setIsScrubbingTimeline(false);
    }
    hapticLight();
    placeActorOnStage(personId, normalizedToPercent(coord));
  };


  return {
    handleAddBeat,
    handleDeleteBeat,
    updateCurrentBeat,
    toggleLightingZone,
    applyWashToAllZones,
    handleMicChange,
    handleAudioFileUpload,
    toggleBeatAudioPreview,
    placeActorOnStage,
    removeActorFromBeat,
    addSetPiece,
    updateSelectedPiece,
    deleteSelectedPiece,
    handleSelectActor,
    handleSelectPiece,
    handleClearStageSelection,
    handleMoveActor,
    handleRotateActor,
    handleMovePiece,
    handleActorDragEnd,
    handleActorRotateEnd,
    handlePieceDragEnd,
    handleSelectStagePreset,
    handleStageDimensionChange,
    handleSelectLightingRigPreset,
    handleUpdateVenueRig,
    handleSaveVenueDefaults,
    handleUpsertFixtureOverride,
    handleClearFixtureOverride,
    handleMoveFixtureFocus,
    handleFixtureFocusDragEnd,
    handleDropActor,
  };
}
