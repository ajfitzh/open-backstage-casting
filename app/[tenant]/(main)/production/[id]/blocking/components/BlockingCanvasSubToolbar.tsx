"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Box,
  Flame,
  Grid3X3,
  Music,
  Ruler,
  Save,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import type { TrafficFlowAnalysis } from "@/app/lib/traffic-flow";
import type {
  BlockingBeat,
  BlockingBoardClientProps,
  BlockingStageConfig,
  PiecePreset,
  SceneBlockingData,
  StageViewMode,
  VenueLightingRig,
  VenueStageProfile,
} from "../blocking-types";
import {
  DEFAULT_STAGE_PRESET_ID,
  LIGHTING_RIG_PRESETS,
  PIECE_PRESETS,
  STAGE_DIMENSION_PRESETS,
  type evaluateSceneMovementMetrics,
} from "../blocking-math";

type BlockingFocusBanner = NonNullable<BlockingBoardClientProps["blockingFocusBanner"]>;
type SceneMovementSummary = ReturnType<typeof evaluateSceneMovementMetrics>;

export interface BlockingCanvasSubToolbarProps {
  currentBeat: BlockingBeat;
  safeBeatIndex: number;
  sceneMovement: SceneMovementSummary;
  handleJumpToNextFastCross: () => void;
  toggleBeatAudioPreview: () => void;
  audioPlayingUrl: string | null;
  stageViewMode: StageViewMode;
  setStageViewMode: (mode: StageViewMode) => void;
  stageProfileDraft: Omit<VenueStageProfile, "defaultLightingRig">;
  handleSelectStagePreset: (presetId: string) => void;
  canEdit: boolean;
  handleStageDimensionChange: (field: "widthFeet" | "depthFeet", rawValue: string) => void;
  activeVenueRig: VenueLightingRig;
  handleSelectLightingRigPreset: (presetId: string) => void;
  setRigModalOpen: (open: boolean) => void;
  canSaveVenueDefaults: boolean;
  venue: BlockingBoardClientProps["venue"];
  hasVenueProfileChanges: boolean;
  handleSaveVenueDefaults: () => Promise<void>;
  isDemoMode: boolean;
  savingVenueProfile: boolean;
  updateCurrentData: (updater: (prev: SceneBlockingData) => SceneBlockingData) => void;
  stageConfig: BlockingStageConfig;
  showFiveFootGrid: boolean;
  setShowFiveFootGrid: React.Dispatch<React.SetStateAction<boolean>>;
  addSetPiece: (preset: PiecePreset) => void;
  onOpenSetTrackImport?: () => void;
  blockingFocusBanner: BlockingFocusBanner | null;
  myHighlightedInScene: boolean;
  focusedStudentName: string | null;
  showTrafficHeatmap: boolean;
  setShowTrafficHeatmap: React.Dispatch<React.SetStateAction<boolean>>;
  trafficAnalysis: TrafficFlowAnalysis;
  handleJumpToNextCollision: () => void;
}

export function BlockingCanvasSubToolbar({
  currentBeat,
  safeBeatIndex,
  sceneMovement,
  handleJumpToNextFastCross,
  toggleBeatAudioPreview,
  audioPlayingUrl,
  stageViewMode,
  setStageViewMode,
  stageProfileDraft,
  handleSelectStagePreset,
  canEdit,
  handleStageDimensionChange,
  activeVenueRig,
  handleSelectLightingRigPreset,
  setRigModalOpen,
  canSaveVenueDefaults,
  venue,
  hasVenueProfileChanges,
  handleSaveVenueDefaults,
  isDemoMode,
  savingVenueProfile,
  updateCurrentData,
  stageConfig,
  showFiveFootGrid,
  setShowFiveFootGrid,
  addSetPiece,
  onOpenSetTrackImport,
  blockingFocusBanner,
  myHighlightedInScene,
  focusedStudentName,
  showTrafficHeatmap,
  setShowTrafficHeatmap,
  trafficAnalysis,
  handleJumpToNextCollision,
}: BlockingCanvasSubToolbarProps) {
  const [setupOpen, setSetupOpen] = useState(false);

  return (
    <>
      {/* Canvas sub-toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="text-sm font-bold text-white truncate">
            {currentBeat.label || `Beat ${safeBeatIndex + 1}`}
          </span>
          {currentBeat.pageRef && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
              p. {currentBeat.pageRef}
            </span>
          )}
          {currentBeat.lightingCue && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
              LX: {currentBeat.lightingCue}
            </span>
          )}
          {sceneMovement.warnings.length > 0 && (
            <button
              type="button"
              onClick={handleJumpToNextFastCross}
              className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/50 transition"
              title={sceneMovement.warnings
                .map((w) => w.warning)
                .filter(Boolean)
                .join("\n")}
            >
              <AlertTriangle className="w-3 h-3 text-red-400 shrink-0" />
              <span>
                ⚠️ {sceneMovement.warnings.length} fast{" "}
                {sceneMovement.warnings.length === 1 ? "cross" : "crosses"}
              </span>
            </button>
          )}
          {trafficAnalysis.collisions.length > 0 && (
            <button
              type="button"
              onClick={handleJumpToNextCollision}
              className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-500/20 hover:bg-orange-500/30 text-orange-200 border border-orange-500/50 transition"
              title={trafficAnalysis.collisions
                .map(
                  (c) =>
                    `${c.beatLabel}: ${c.actorAName} & ${c.actorBName} (${c.minDistanceMeters.toFixed(2)}m)`
                )
                .join("\n")}
            >
              <AlertTriangle className="w-3 h-3 text-orange-400 shrink-0" />
              <span>
                {trafficAnalysis.collisions.length}{" "}
                {trafficAnalysis.collisions.length === 1 ? "collision" : "collisions"}
              </span>
            </button>
          )}
          {(currentBeat.soundCueNumber || currentBeat.audioUrl) && (
            <button
              type="button"
              onClick={toggleBeatAudioPreview}
              disabled={!currentBeat.audioUrl}
              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded border transition ${
                audioPlayingUrl && audioPlayingUrl === currentBeat.audioUrl
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                  : "bg-purple-500/15 text-purple-300 border-purple-500/30 hover:bg-purple-500/25"
              } disabled:opacity-60`}
              title={
                currentBeat.audioUrl
                  ? "Click to preview audio cue"
                  : "No audio file attached yet"
              }
            >
              <Music className="w-3 h-3" />
              <span>
                {currentBeat.soundCueNumber || "SQ"}
                {currentBeat.soundCueTitle ? ` · ${currentBeat.soundCueTitle}` : ""}
              </span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* 2D Top-Down | 3D Stage View Toggle */}
          <div
            role="group"
            aria-label="Stage View Mode"
            className="inline-flex items-center p-0.5 rounded-lg bg-zinc-950 border border-zinc-800"
          >
            <button
              type="button"
              onClick={() => setStageViewMode("2d")}
              aria-pressed={stageViewMode === "2d"}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition ${
                stageViewMode === "2d"
                  ? "bg-amber-500 text-zinc-950 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              2D Top-Down
            </button>
            <button
              type="button"
              onClick={() => setStageViewMode("3d")}
              aria-pressed={stageViewMode === "3d"}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition ${
                stageViewMode === "3d"
                  ? "bg-amber-500 text-zinc-950 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              3D Stage
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSetupOpen((open) => !open)}
            aria-expanded={setupOpen}
            className={`md:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
              setupOpen
                ? "bg-amber-500/20 text-amber-200 border-amber-400/50"
                : "bg-zinc-950 text-zinc-200 border-zinc-800 hover:bg-zinc-800"
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>{setupOpen ? "Hide Stage Setup" : "Stage Setup"}</span>
          </button>

          <div
            className={`${
              setupOpen ? "flex" : "hidden"
            } md:flex flex-wrap items-center gap-1.5 w-full md:w-auto pt-1.5 md:pt-0 border-t border-zinc-800/80 md:border-t-0`}
          >
          {/* Stage Dimension Preset Selector */}
          <select
            aria-label="Stage Dimension Preset"
            value={stageProfileDraft.stagePresetId ?? DEFAULT_STAGE_PRESET_ID}
            onChange={(e) => handleSelectStagePreset(e.target.value)}
            className="bg-zinc-950 border border-zinc-800 text-zinc-200 text-[11px] font-semibold rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500"
            title="Select stage dimensions, proscenium architecture & paired lighting rig preset"
          >
            {STAGE_DIMENSION_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>

          {canEdit && (
            <div
              className="inline-flex items-center gap-1 bg-zinc-950 border border-zinc-800 rounded-lg px-1.5 py-0.5 text-[11px] text-zinc-400"
              title="Tweak playing area width × depth (feet)"
            >
              <input
                type="number"
                aria-label="Stage Width (ft)"
                min={10}
                max={120}
                step={1}
                value={stageProfileDraft.widthFeet}
                onChange={(e) => handleStageDimensionChange("widthFeet", e.target.value)}
                className="w-10 bg-transparent text-zinc-100 font-mono text-right focus:outline-none"
              />
              <span className="text-zinc-500">&apos;×</span>
              <input
                type="number"
                aria-label="Stage Depth (ft)"
                min={8}
                max={80}
                step={1}
                value={stageProfileDraft.depthFeet}
                onChange={(e) => handleStageDimensionChange("depthFeet", e.target.value)}
                className="w-10 bg-transparent text-zinc-100 font-mono text-right focus:outline-none"
              />
              <span className="text-zinc-500">&apos;</span>
            </div>
          )}

          {/* Venue Lighting Rig Preset Selector */}
          <select
            aria-label="Lighting Rig Preset"
            value={
              LIGHTING_RIG_PRESETS.some((p) => p.id === activeVenueRig.id)
                ? activeVenueRig.id
                : "__custom__"
            }
            onChange={(e) => {
              if (e.target.value !== "__custom__") {
                handleSelectLightingRigPreset(e.target.value);
              }
            }}
            className="bg-zinc-950 border border-zinc-800 text-zinc-200 text-[11px] font-semibold rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-amber-500"
            title="Select venue lighting rig preset (Proscenium, KBC Sanctuary, CYT Lite, Studio)"
          >
            {LIGHTING_RIG_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                Rig: {preset.name}
              </option>
            ))}
            {!LIGHTING_RIG_PRESETS.some((p) => p.id === activeVenueRig.id) && (
              <option value="__custom__">Rig: {activeVenueRig.name} (Custom)</option>
            )}
          </select>

          {canEdit && (
            <button
              type="button"
              onClick={() => setRigModalOpen(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 transition"
              title="Add/edit fixtures, test per-beat effects, or paste custom VenueLightingRig JSON"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Customize Rig
            </button>
          )}

          {canSaveVenueDefaults && venue && hasVenueProfileChanges && (
            <button
              type="button"
              onClick={() => void handleSaveVenueDefaults()}
              disabled={isDemoMode || savingVenueProfile}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 transition disabled:opacity-50 disabled:cursor-not-allowed"
              title={
                isDemoMode
                  ? "Exit demo mode to save stage & lighting defaults to your venue"
                  : `Persist current stage dimensions & lighting rig as default for ${venue.name}`
              }
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {savingVenueProfile
                  ? `Saving ${venue.name}...`
                  : `Save as Default for ${venue.name}`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (!canEdit) return;
              updateCurrentData((prev) => ({
                ...prev,
                stageConfig: {
                  ...(prev.stageConfig || stageConfig),
                  showGrid: !stageConfig.showGrid,
                },
              }));
            }}
            disabled={!canEdit}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
              stageConfig.showGrid
                ? "bg-zinc-800 text-zinc-100 border-zinc-700"
                : "bg-zinc-950 text-zinc-500 border-zinc-800"
            } disabled:opacity-50`}
            title="Toggle 9-Zone Stage Grid"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            Grid
          </button>

          <button
            type="button"
            onClick={() => setShowFiveFootGrid((v) => !v)}
            aria-pressed={showFiveFootGrid}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
              showFiveFootGrid
                ? "bg-sky-500/20 text-sky-200 border-sky-500/45"
                : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200"
            }`}
            title="Toggle 5-Foot Architectural Grid (Center Line & Plaster Line)"
          >
            <Ruler className="w-3.5 h-3.5" />
            5&apos; Grid
          </button>

          <button
            type="button"
            onClick={() => setShowTrafficHeatmap((v) => !v)}
            aria-pressed={showTrafficHeatmap}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border transition ${
              showTrafficHeatmap
                ? "bg-orange-500/20 text-orange-200 border-orange-500/50"
                : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200"
            }`}
            title={
              trafficAnalysis.bottlenecks.length > 0
                ? `Toggle Traffic-Flow Heatmap (${trafficAnalysis.bottlenecks.length} bottleneck ${
                    trafficAnalysis.bottlenecks.length === 1 ? "zone" : "zones"
                  })`
                : "Toggle Traffic-Flow Heatmap & Collision Overlay"
            }
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Heatmap</span>
            {trafficAnalysis.bottlenecks.length > 0 && (
              <span className="px-1 rounded bg-orange-500/30 text-[10px] font-mono">
                {trafficAnalysis.bottlenecks.length}
              </span>
            )}
          </button>

          {canEdit && (
            <>
              <div className="w-px h-4 bg-zinc-800 mx-0.5 hidden sm:block" />
              {PIECE_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => addSetPiece(preset)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition"
                >
                  <Box className="w-3 h-3 text-zinc-400" />
                  <span>+ {preset.label}</span>
                </button>
              ))}
              {onOpenSetTrackImport && (
                <button
                  type="button"
                  onClick={onOpenSetTrackImport}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-500/30 transition"
                >
                  <Box className="w-3 h-3 text-sky-300" />
                  <span>Import Set Track (JSON)</span>
                </button>
              )}
            </>
          )}
          </div>
        </div>
      </div>

      {/* Kid-specific blocking fallback notice */}
      {blockingFocusBanner && !isDemoMode && (
        <div
          role="status"
          className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-medium ${
            blockingFocusBanner.tone === "warning"
              ? "bg-amber-500/15 border-amber-400/40 text-amber-100"
              : "bg-blue-500/15 border-blue-400/40 text-blue-100"
          }`}
        >
          <AlertCircle
            className={`w-4 h-4 shrink-0 ${
              blockingFocusBanner.tone === "warning" ? "text-amber-300" : "text-blue-300"
            }`}
          />
          <span>{blockingFocusBanner.message}</span>
        </div>
      )}

      {/* Read-only cast callout */}
      {!canEdit && myHighlightedInScene && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {focusedStudentName ? (
              <>
                <strong>{focusedStudentName}&apos;s</strong> mark is highlighted in{" "}
                <strong>gold</strong>.
              </>
            ) : (
              <>
                Your mark is highlighted in <strong>gold</strong>.
              </>
            )}{" "}
            Tap <strong>Next</strong> or <strong>Demo</strong> to step through{" "}
            {focusedStudentName ? `${focusedStudentName}'s` : "your"} blocking transitions.
          </span>
        </div>
      )}
    </>
  );
}
