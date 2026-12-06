"use client";

import React, { useCallback, useEffect, useMemo } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileText,
  Flame,
  Grid3X3,
  MapPin,
  Music,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Ruler,
  Save,
  ScrollText,
  Share2,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import ShowCallerDrawer from "@/app/components/show-week/ShowCallerDrawer";
import {
  type MusicXmlSyncState,
  formatMeasureBeatBadge,
  secondsToMeasureBeat,
} from "@/app/lib/musicxml-sync";
import type { TrafficFlowAnalysis } from "@/app/lib/traffic-flow";
import type {
  AiModalTab,
  BlockingBeat,
  BlockingBoardClientProps,
  BlockingStageConfig,
  PiecePreset,
  PlaybackPacingMode,
  PlaybackSpeed,
  SaveToastState,
  SceneBlockingData,
  SceneScriptLineDto,
  SceneTimeline,
  SidePanelTab,
  StageViewMode,
  VenueLightingRig,
  VenueStageProfile,
} from "./blocking-types";
import {
  DEFAULT_STAGE_PRESET_ID,
  LIGHTING_RIG_PRESETS,
  PIECE_PRESETS,
  STAGE_DIMENSION_PRESETS,
  clamp,
  evaluateSceneMovementMetrics,
  formatTimecodeMMSS,
  getNextBeatStartTime,
  getPrevBeatStartTime,
  sampleTimelineAtTime,
} from "./blocking-math";

type BlockingFocusBanner = NonNullable<BlockingBoardClientProps["blockingFocusBanner"]>;
type BlockingSceneSummary = BlockingBoardClientProps["initialScenes"][number];
type SceneMovementSummary = ReturnType<typeof evaluateSceneMovementMetrics>;

export interface BlockingTopToolbarProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  activeProductionTitle: string;
  isDemoMode: boolean;
  venue: BlockingBoardClientProps["venue"];
  selectedSceneId: number | null;
  handleSceneChange: (nextSceneId: number) => void;
  activeScenes: BlockingSceneSummary[];
  sceneDataMap: Record<number, SceneBlockingData>;
  canEdit: boolean;
  handleExitDemo: () => void;
  handleLoadSheStoopsDemo: () => void;
  safeBeatIndex: number;
  beats: BlockingBeat[];
  jumpToBeat: (index: number) => void;
  pacingMode: PlaybackPacingMode;
  advanceManualCue: () => void;
  togglePlayPause: () => void;
  currentBeat: BlockingBeat;
  isPlaying: boolean;
  isHoldingCue: boolean;
  readThroughOpen: boolean;
  setReadThroughOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isMuted: boolean;
  setIsMuted: (muted: boolean) => void;
  stopAudio: () => void;
  audioPlayingUrl: string | null;
  handleAddBeat: () => void;
  handleDeleteBeat: () => void;
  showCallerData: BlockingBoardClientProps["showCallerData"];
  setPasteScriptModalOpen: (open: boolean) => void;
  setAiModalTab: (tab: AiModalTab) => void;
  setAiModalOpen: (open: boolean) => void;
  setExportModalOpen: (open: boolean) => void;
  setMusicXmlModalOpen: (open: boolean) => void;
  updateCurrentData: (updater: (prev: SceneBlockingData) => SceneBlockingData) => void;
  currentData: SceneBlockingData;
  handleSave: () => Promise<void>;
  saving: boolean;
  isDirty: boolean;
  panelOpen: boolean;
  setPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  saveToast: SaveToastState | null;
}

export function BlockingTopToolbar({
  tenant,
  productionId,
  productionTitle,
  activeProductionTitle,
  isDemoMode,
  venue,
  selectedSceneId,
  handleSceneChange,
  activeScenes,
  sceneDataMap,
  canEdit,
  handleExitDemo,
  handleLoadSheStoopsDemo,
  safeBeatIndex,
  beats,
  jumpToBeat,
  pacingMode,
  advanceManualCue,
  togglePlayPause,
  currentBeat,
  isPlaying,
  isHoldingCue,
  readThroughOpen,
  setReadThroughOpen,
  isMuted,
  setIsMuted,
  stopAudio,
  audioPlayingUrl,
  handleAddBeat,
  handleDeleteBeat,
  showCallerData,
  setPasteScriptModalOpen,
  setAiModalTab,
  setAiModalOpen,
  setExportModalOpen,
  setMusicXmlModalOpen,
  updateCurrentData,
  currentData,
  handleSave,
  saving,
  isDirty,
  panelOpen,
  setPanelOpen,
  saveToast,
}: BlockingTopToolbarProps) {
  return (
    <>
      {/* TOP TOOLBAR */}
      <header className="border-b border-zinc-800 bg-zinc-900/80 px-3 sm:px-5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Production badge + Scene selector */}
          <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
            <div className="hidden md:flex flex-col pr-2 border-r border-zinc-800">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400">
                Blocking Board
              </span>
              <span className="text-xs font-semibold text-zinc-200 truncate max-w-[180px]">
                {activeProductionTitle}
              </span>
            </div>

            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border whitespace-nowrap max-w-[200px] ${
                isDemoMode
                  ? "bg-indigo-500/15 text-indigo-200 border-indigo-400/35"
                  : venue
                  ? "bg-emerald-500/10 text-emerald-200 border-emerald-500/30"
                  : "bg-zinc-950 text-zinc-400 border-zinc-800"
              }`}
              title={
                isDemoMode
                  ? "In-memory demo stage (Spotsylvania HS default)"
                  : venue
                  ? `Assigned production venue: ${venue.name}`
                  : "No venue assigned to this production yet — using stage preset fallback"
              }
            >
              <MapPin className="w-3 h-3 shrink-0" />
              <span className="truncate">
                {isDemoMode
                  ? "Demo Stage"
                  : venue
                  ? `Venue: ${venue.name}`
                  : "Venue: Unassigned"}
              </span>
            </span>

            <select
              aria-label="Select Scene"
              value={selectedSceneId ?? ""}
              onChange={(e) => handleSceneChange(Number(e.target.value))}
              className="bg-zinc-950 border border-zinc-700 text-zinc-100 text-sm font-medium rounded-lg px-2.5 py-1.5 min-w-0 max-w-[240px] sm:max-w-[280px] focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {activeScenes.map((scene) => {
                const sData = sceneDataMap[scene.id];
                const shared = sData?.shareWithCast;
                const beatCount = sData?.beats.length ?? 0;
                return (
                  <option key={scene.id} value={scene.id}>
                    {scene.act ? `${scene.act} · ` : ""}
                    {scene.name}
                    {canEdit && shared ? " (Shared)" : ""}
                    {beatCount > 1 ? ` · ${beatCount} beats` : ""}
                  </option>
                );
              })}
            </select>

            {isDemoMode ? (
              <button
                type="button"
                onClick={handleExitDemo}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/45 transition whitespace-nowrap"
                title="Exit in-memory demo and restore your production"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit Demo</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLoadSheStoopsDemo}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-200 border border-indigo-400/35 transition whitespace-nowrap"
                title="Load Oliver Goldsmith's She Stoops to Conquer (Acts I–V) in memory without writing to the database"
              >
                <BookOpen className="w-3.5 h-3.5 text-indigo-300" />
                <span className="hidden xl:inline">Load Demo: She Stoops to Conquer</span>
                <span className="xl:hidden">Demo Show</span>
              </button>
            )}

            {!canEdit && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 whitespace-nowrap">
                <Eye className="w-3 h-3" /> Cast View
              </span>
            )}
          </div>

          {/* Center: Beat Stepper + Play/Pause + Mute */}
          <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => jumpToBeat(Math.max(0, safeBeatIndex - 1))}
              disabled={safeBeatIndex === 0}
              className="p-1.5 rounded-lg text-zinc-300 hover:bg-zinc-800 disabled:opacity-35 disabled:hover:bg-transparent transition"
              title="Previous Beat"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="px-2 text-xs font-semibold text-zinc-200 tabular-nums whitespace-nowrap">
              Beat {safeBeatIndex + 1} of {beats.length}
            </span>

            <button
              type="button"
              onClick={() => jumpToBeat(Math.min(beats.length - 1, safeBeatIndex + 1))}
              disabled={safeBeatIndex >= beats.length - 1}
              className="p-1.5 rounded-lg text-zinc-300 hover:bg-zinc-800 disabled:opacity-35 disabled:hover:bg-transparent transition"
              title="Next Beat"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="w-px h-5 bg-zinc-800 mx-0.5" />

            <button
              type="button"
              onClick={pacingMode === "manual" ? advanceManualCue : togglePlayPause}
              disabled={beats.length <= 1 && !currentBeat.audioUrl}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition disabled:opacity-35 ${
                isPlaying
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : isHoldingCue
                  ? "bg-amber-500 text-zinc-950 font-bold"
                  : "text-zinc-200 hover:bg-zinc-800"
              }`}
              title={
                pacingMode === "manual"
                  ? "Advance Manual Cue (Space)"
                  : isPlaying
                  ? "Pause Timeline (Space)"
                  : "Play Timeline (Space)"
              }
            >
              {pacingMode === "manual" ? (
                <>
                  <SkipForward className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {isHoldingCue ? "GO Cue" : isPlaying ? "Next Cue" : "GO Cue"}
                  </span>
                </>
              ) : isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setReadThroughOpen((open) => !open)}
              aria-pressed={readThroughOpen}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                readThroughOpen
                  ? "bg-amber-500/20 text-amber-200 border-amber-400/50"
                  : "bg-transparent text-zinc-300 border-transparent hover:bg-zinc-800 hover:text-white"
              }`}
              title="Toggle Live Read-Through Script Teleprompter"
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Read-Through</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const nextMuted = !isMuted;
                setIsMuted(nextMuted);
                if (nextMuted) stopAudio();
              }}
              className={`p-1.5 rounded-lg transition ${
                isMuted
                  ? "text-red-400 bg-red-500/10"
                  : audioPlayingUrl
                  ? "text-emerald-400 bg-emerald-500/15 animate-pulse"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
              }`}
              title={isMuted ? "Unmute Audio Cues" : "Mute / Stop Audio"}
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={handleAddBeat}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold bg-blue-600/20 text-blue-300 hover:bg-blue-600/30 border border-blue-500/30 transition"
                  title="Add Beat (copies current positions & lighting)"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Add Beat</span>
                </button>
                {beats.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDeleteBeat}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition"
                    title="Delete Current Beat"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>

          {/* Right: Show Caller + AI / JSON + Export for Booth + Share + Save + Panel Toggle */}
          <div className="flex items-center gap-1.5">
            {canEdit && (
              <>
                {showCallerData && (
                  <ShowCallerDrawer
                    tenant={tenant}
                    productionId={productionId}
                    productionTitle={productionTitle}
                    scenes={showCallerData.scenes}
                    cast={showCallerData.cast}
                    initialLiveState={showCallerData.liveState}
                    compactTrigger
                  />
                )}
                <button
                  type="button"
                  onClick={() => setPasteScriptModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 transition"
                  title="Paste raw script text or JSON for this scene"
                >
                  <FileText className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Paste Script</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAiModalTab("prompt");
                    setAiModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-950 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 transition"
                  title="Generate AI Blocking Prompt or Import / Export Scene JSON"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">AI / JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMusicXmlModalOpen(true)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    currentData.musicXmlSync
                      ? "bg-emerald-500/15 text-emerald-200 border-emerald-500/45 hover:bg-emerald-500/25"
                      : "bg-zinc-950 hover:bg-zinc-800 text-zinc-200 border-zinc-700"
                  }`}
                  title="Upload MusicXML score and map measures/beats to blocking cues"
                >
                  <Music className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden md:inline">
                    {currentData.musicXmlSync
                      ? `MusicXML (${currentData.musicXmlSync.measures.length}m)`
                      : "MusicXML Sync"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setExportModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-950 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 transition"
                  title="Export Cue Sheet CSV & QLab AppleScript for Offline Booth"
                >
                  <Download className="w-3.5 h-3.5 text-purple-400" />
                  <span className="hidden md:inline">Export for Booth</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateCurrentData((prev) => ({
                      ...prev,
                      shareWithCast: !prev.shareWithCast,
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    currentData.shareWithCast
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                      : "bg-zinc-950 text-zinc-400 border-zinc-700 hover:text-zinc-200"
                  }`}
                  title="Allow students and parents to view this scene's blocking"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">
                    {currentData.shareWithCast ? "Shared" : "Share"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    isDirty
                      ? "bg-blue-600 hover:bg-blue-500 text-white shadow-sm shadow-blue-900/40"
                      : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                  } disabled:opacity-60`}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? "Saving..." : isDirty ? "Save*" : "Save"}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setPanelOpen((o) => !o)}
              className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:bg-zinc-800 transition"
              title={panelOpen ? "Hide Side Panel" : "Show Side Panel"}
            >
              {panelOpen ? (
                <PanelRightClose className="w-4 h-4" />
              ) : (
                <PanelRightOpen className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Save / upload status toast */}
        {saveToast && (
          <div
            className={`mt-2 inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md ${
              saveToast.type === "success"
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                : "bg-red-500/15 text-red-300 border border-red-500/30"
            }`}
          >
            {saveToast.type === "success" ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5" />
            )}
            {saveToast.text}
          </div>
        )}
      </header>
    </>
  );
}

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
  blockingFocusBanner,
  myHighlightedInScene,
  focusedStudentName,
  showTrafficHeatmap,
  setShowTrafficHeatmap,
  trafficAnalysis,
  handleJumpToNextCollision,
}: BlockingCanvasSubToolbarProps) {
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
                    {trafficAnalysis.collisions.length === 1
                      ? "collision"
                      : "collisions"}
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

              {/* Stage Dimension Preset Selector (defaults to production venue or Spotsylvania HS) */}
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
                    onChange={(e) =>
                      handleStageDimensionChange("widthFeet", e.target.value)
                    }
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
                    onChange={(e) =>
                      handleStageDimensionChange("depthFeet", e.target.value)
                    }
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
                  <option value="__custom__">
                    Rig: {activeVenueRig.name} (Custom)
                  </option>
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
                </>
              )}
            </div>
          </div>

          {/* Kid-specific blocking fallback notice (when requested child is not cast yet) */}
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
                  blockingFocusBanner.tone === "warning"
                    ? "text-amber-300"
                    : "text-blue-300"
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
                {focusedStudentName ? `${focusedStudentName}'s` : "your"} blocking
                transitions.
              </span>
            </div>
          )}
    </>
  );
}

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
}: BlockingTransportBarProps) {
  const liveMusicPos = useMemo(
    () => (musicXmlSync ? secondsToMeasureBeat(musicXmlSync, clampedPlayheadSec) : null),
    [musicXmlSync, clampedPlayheadSec]
  );

  return (
    <>
              {/* REAL-TIME PLAYBACK TRANSPORT BAR */}
              {beats.length > 0 && (
                <div className="rounded-xl bg-zinc-900/85 border border-zinc-800 px-3 py-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={
                          pacingMode === "manual" ? advanceManualCue : togglePlayPause
                        }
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
                              {isHoldingCue
                                ? "GO Cue"
                                : isPlaying
                                ? "Next Cue"
                                : "GO Cue"}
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

                      <button
                        type="button"
                        onClick={resetPlayhead}
                        className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 border border-zinc-800 transition"
                        title="Reset to 00:00 (R)"
                        aria-label="Reset Timeline"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>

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
                            <span className="text-emerald-300">
                              [{liveMusicPos.activeRehearsalMark}]
                            </span>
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
                        {(isContinuousTimelineActive
                          ? timelineSample.beatIndex
                          : safeBeatIndex) + 1}{" "}
                        of {beats.length}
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

                  {/* Continuous Timeline Scrubber (0 to totalDurationSec) */}
                  <input
                    type="range"
                    aria-label="Scene Timeline Scrubber"
                    min={0}
                    max={Math.max(0.1, sceneTimeline.totalDurationSec)}
                    step={0.05}
                    value={clampedPlayheadSec}
                    onChange={(e) => {
                      const nextSec = clamp(
                        Number(e.target.value),
                        0,
                        sceneTimeline.totalDurationSec
                      );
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
                      const outgoingMetrics = Object.values(
                        sceneMovement.outgoingByBeat[idx] ?? {}
                      );
                      const hasSprint = outgoingMetrics.some(
                        (m) => m.paceTier === "sprint"
                      );
                      const hasBrisk =
                        !hasSprint &&
                        outgoingMetrics.some((m) => m.paceTier === "brisk");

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
                            timing
                              ? `${timing.isEstimated ? "~" : ""}${timing.durationSec.toFixed(1)}s`
                              : ""
                          }${hasSprint ? " · Fast/impossible cross warning" : hasBrisk ? " · Brisk cross" : ""}`}
                        >
                          <span>B{idx + 1}</span>
                          {timing && (
                            <span className="text-[9px] opacity-75">
                              {timing.isEstimated ? "~" : ""}
                              {timing.durationSec.toFixed(1)}s
                            </span>
                          )}
                          {hasSprint && (
                            <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                          )}
                          {hasBrisk && (
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
    </>
  );
}

export interface UseBlockingPlaybackParams {
  canEdit: boolean;
  beats: BlockingBeat[];
  currentBeat: BlockingBeat | null;
  safeBeatIndex: number;
  currentScriptLines: SceneScriptLineDto[];
  sceneTimeline: SceneTimeline;
  sceneMovement: SceneMovementSummary;
  clampedPlayheadSec: number;
  isContinuousTimelineActive: boolean;
  timelineSample: ReturnType<typeof sampleTimelineAtTime>;
  isPlaying: boolean;
  isMuted: boolean;
  isHoldingCue: boolean;
  pacingMode: PlaybackPacingMode;
  playbackSpeed: PlaybackSpeed;
  warningCursorIndex: number;
  manualCueRunId: number;
  saveToast: SaveToastState | null;
  audioRef: React.MutableRefObject<HTMLAudioElement | null>;
  playheadRef: React.MutableRefObject<number>;
  manualStopAtSecRef: React.MutableRefObject<number | null>;
  setAudioPlayingUrl: React.Dispatch<React.SetStateAction<string | null>>;
  setBeatIndex: React.Dispatch<React.SetStateAction<number>>;
  setActiveLineIndex: React.Dispatch<React.SetStateAction<number>>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setIsScrubbingTimeline: React.Dispatch<React.SetStateAction<boolean>>;
  setIsHoldingCue: React.Dispatch<React.SetStateAction<boolean>>;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  setPacingMode: React.Dispatch<React.SetStateAction<PlaybackPacingMode>>;
  setWarningCursorIndex: React.Dispatch<React.SetStateAction<number>>;
  setManualCueRunId: React.Dispatch<React.SetStateAction<number>>;
  setSelectedActorId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedPieceId: React.Dispatch<React.SetStateAction<string | null>>;
  setPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPanelTab: React.Dispatch<React.SetStateAction<SidePanelTab>>;
  setSaveToast: React.Dispatch<React.SetStateAction<SaveToastState | null>>;
}

export function useBlockingPlayback({
  canEdit,
  beats,
  currentBeat,
  safeBeatIndex,
  currentScriptLines,
  sceneTimeline,
  sceneMovement,
  clampedPlayheadSec,
  isContinuousTimelineActive,
  timelineSample,
  isPlaying,
  isMuted,
  isHoldingCue,
  pacingMode,
  playbackSpeed,
  warningCursorIndex,
  manualCueRunId,
  saveToast,
  audioRef,
  playheadRef,
  manualStopAtSecRef,
  setAudioPlayingUrl,
  setBeatIndex,
  setActiveLineIndex,
  setIsPlaying,
  setIsScrubbingTimeline,
  setIsHoldingCue,
  setPlayheadSec,
  setPacingMode,
  setWarningCursorIndex,
  setManualCueRunId,
  setSelectedActorId,
  setSelectedPieceId,
  setPanelOpen,
  setPanelTab,
  setSaveToast,
}: UseBlockingPlaybackParams) {
  // Stop audio helper
  const stopAudio = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setAudioPlayingUrl(null);
  }, []);

  const keyframeLineIndices = useMemo(() => {
    const indices: number[] = [];
    for (let i = 0; i < currentScriptLines.length; i += 1) {
      if (currentScriptLines[i]?.blockingState !== null) {
        indices.push(i);
      }
    }
    return indices;
  }, [currentScriptLines]);

  const selectBeatAndSyncScript = useCallback(
    (nextBeatIdx: number) => {
      const clampedBeat = beats.length > 0 ? clamp(nextBeatIdx, 0, beats.length - 1) : 0;
      setBeatIndex(clampedBeat);
      if (keyframeLineIndices.length > 0 && keyframeLineIndices[clampedBeat] !== undefined) {
        setActiveLineIndex(keyframeLineIndices[clampedBeat]);
      }
    },
    [beats.length, keyframeLineIndices]
  );

  const jumpToTimeSec = useCallback(
    (targetSec: number) => {
      const clampedSec = clamp(targetSec, 0, sceneTimeline.totalDurationSec);
      const sampled = sampleTimelineAtTime(sceneTimeline, clampedSec);
      setIsPlaying(false);
      stopAudio();
      setIsScrubbingTimeline(false);
      setIsHoldingCue(false);
      manualStopAtSecRef.current = null;
      playheadRef.current = clampedSec;
      setPlayheadSec(clampedSec);
      selectBeatAndSyncScript(sampled.beatIndex);
    },
    [sceneTimeline, stopAudio, selectBeatAndSyncScript]
  );

  const resetPlayhead = useCallback(() => {
    jumpToTimeSec(0);
  }, [jumpToTimeSec]);

  const jumpToBeat = useCallback(
    (nextBeatIdx: number) => {
      const clampedBeat = beats.length > 0 ? clamp(nextBeatIdx, 0, beats.length - 1) : 0;
      const startSec = sceneTimeline.beats[clampedBeat]?.startTimeSec ?? 0;
      setIsPlaying(false);
      stopAudio();
      setIsScrubbingTimeline(false);
      setIsHoldingCue(false);
      manualStopAtSecRef.current = null;
      playheadRef.current = startSec;
      setPlayheadSec(startSec);
      selectBeatAndSyncScript(clampedBeat);
    },
    [beats.length, sceneTimeline.beats, stopAudio, selectBeatAndSyncScript]
  );

  const togglePlayPause = useCallback(() => {
    if (beats.length === 0) return;
    if (isPlaying) {
      setIsPlaying(false);
      stopAudio();
      return;
    }
    setIsScrubbingTimeline(false);
    setIsHoldingCue(false);
    manualStopAtSecRef.current = null;
    if (
      sceneTimeline.totalDurationSec > 0 &&
      clampedPlayheadSec >= sceneTimeline.totalDurationSec - 0.02
    ) {
      playheadRef.current = 0;
      setPlayheadSec(0);
      selectBeatAndSyncScript(0);
    }
    setIsPlaying(true);
  }, [
    beats.length,
    isPlaying,
    stopAudio,
    sceneTimeline.totalDurationSec,
    clampedPlayheadSec,
    selectBeatAndSyncScript,
  ]);

  const advanceManualCue = useCallback(() => {
    if (beats.length === 0 || sceneTimeline.totalDurationSec <= 0) return;
    setIsScrubbingTimeline(false);

    if (isPlaying) {
      // Mid-transition in Manual Cue: snap cleanly to next beat start and play its transition
      const nextStartSec = getNextBeatStartTime(sceneTimeline, timelineSample.beatIndex);
      const nextSample = sampleTimelineAtTime(sceneTimeline, nextStartSec);
      playheadRef.current = nextStartSec;
      setPlayheadSec(nextStartSec);
      selectBeatAndSyncScript(nextSample.beatIndex);

      if (nextSample.beatIndex >= beats.length - 1) {
        manualStopAtSecRef.current = null;
        setIsPlaying(false);
        setIsHoldingCue(false);
        return;
      }

      manualStopAtSecRef.current =
        sceneTimeline.beats[nextSample.beatIndex]?.endTimeSec ??
        sceneTimeline.totalDurationSec;
      setIsHoldingCue(false);
      setManualCueRunId((id) => id + 1);
      return;
    }

    // Restart from beat 1 if already at the end of the scene
    if (clampedPlayheadSec >= sceneTimeline.totalDurationSec - 0.02) {
      playheadRef.current = 0;
      setPlayheadSec(0);
      selectBeatAndSyncScript(0);
      manualStopAtSecRef.current =
        sceneTimeline.beats[0]?.endTimeSec ?? sceneTimeline.totalDurationSec;
      setIsHoldingCue(false);
      setManualCueRunId((id) => id + 1);
      setIsPlaying(true);
      return;
    }

    const currentIdx = timelineSample.beatIndex;
    const stopTarget =
      sceneTimeline.beats[currentIdx]?.endTimeSec ??
      sceneTimeline.totalDurationSec;
    manualStopAtSecRef.current = stopTarget;
    setIsHoldingCue(false);
    setManualCueRunId((id) => id + 1);
    setIsPlaying(true);
  }, [
    beats.length,
    sceneTimeline,
    isPlaying,
    timelineSample.beatIndex,
    clampedPlayheadSec,
    selectBeatAndSyncScript,
  ]);

  const handleChangePacingMode = useCallback(
    (nextMode: PlaybackPacingMode) => {
      setPacingMode(nextMode);
      setIsHoldingCue(false);
      if (nextMode === "auto") {
        manualStopAtSecRef.current = null;
      } else if (isPlaying) {
        const activeIdx = sampleTimelineAtTime(sceneTimeline, playheadRef.current).beatIndex;
        manualStopAtSecRef.current =
          sceneTimeline.beats[activeIdx]?.endTimeSec ??
          sceneTimeline.totalDurationSec;
      }
    },
    [isPlaying, sceneTimeline]
  );

  const handleJumpToNextFastCross = useCallback(() => {
    const warnings = sceneMovement.warnings;
    if (warnings.length === 0) return;
    const idx = warningCursorIndex % warnings.length;
    const targetWarning = warnings[idx];
    setWarningCursorIndex((idx + 1) % warnings.length);
    jumpToBeat(targetWarning.fromBeatIndex);
    setSelectedActorId(targetWarning.personId);
    setSelectedPieceId(null);
    if (canEdit) {
      setPanelOpen(true);
      setPanelTab("notes");
    }
    if (targetWarning.warning) {
      setSaveToast({
        type: "error",
        text: targetWarning.warning,
      });
    }
  }, [sceneMovement.warnings, warningCursorIndex, jumpToBeat, canEdit]);

  // Keep playheadRef synchronized for requestAnimationFrame startup
  useEffect(() => {
    playheadRef.current = clampedPlayheadSec;
  }, [clampedPlayheadSec]);

  // Real-time requestAnimationFrame playback loop driven by sceneTimeline, playbackSpeed, and pacingMode
  useEffect(() => {
    if (!isPlaying || sceneTimeline.totalDurationSec <= 0) return;
    let rafId = 0;
    let lastTs: number | null = null;
    let currentTime =
      playheadRef.current >= sceneTimeline.totalDurationSec - 0.02
        ? 0
        : playheadRef.current;
    let lastBeatIdx = sampleTimelineAtTime(sceneTimeline, currentTime).beatIndex;

    const manualTargetSec =
      pacingMode === "manual"
        ? manualStopAtSecRef.current ??
          sceneTimeline.beats[lastBeatIdx]?.endTimeSec ??
          sceneTimeline.totalDurationSec
        : null;

    const step = (now: number) => {
      if (lastTs !== null) {
        const dtSec = Math.min(0.1, Math.max(0, (now - lastTs) / 1000)) * playbackSpeed;
        currentTime += dtSec;
      }
      lastTs = now;

      if (manualTargetSec !== null && currentTime >= manualTargetSec) {
        const stopSec = Math.min(manualTargetSec, sceneTimeline.totalDurationSec);
        playheadRef.current = stopSec;
        setPlayheadSec(stopSec);
        const arrivedSample = sampleTimelineAtTime(sceneTimeline, stopSec);
        if (arrivedSample.beatIndex !== lastBeatIdx) {
          lastBeatIdx = arrivedSample.beatIndex;
          setBeatIndex(arrivedSample.beatIndex);
          if (
            keyframeLineIndices.length > 0 &&
            keyframeLineIndices[arrivedSample.beatIndex] !== undefined
          ) {
            setActiveLineIndex(keyframeLineIndices[arrivedSample.beatIndex]);
          }
        }
        manualStopAtSecRef.current = null;
        setIsPlaying(false);
        setIsHoldingCue(stopSec < sceneTimeline.totalDurationSec - 0.01);
        return;
      }

      if (currentTime >= sceneTimeline.totalDurationSec) {
        const endSec = sceneTimeline.totalDurationSec;
        playheadRef.current = endSec;
        setPlayheadSec(endSec);
        const endSample = sampleTimelineAtTime(sceneTimeline, endSec);
        if (endSample.beatIndex !== lastBeatIdx) {
          lastBeatIdx = endSample.beatIndex;
          setBeatIndex(endSample.beatIndex);
          if (
            keyframeLineIndices.length > 0 &&
            keyframeLineIndices[endSample.beatIndex] !== undefined
          ) {
            setActiveLineIndex(keyframeLineIndices[endSample.beatIndex]);
          }
        }
        manualStopAtSecRef.current = null;
        setIsHoldingCue(false);
        setIsPlaying(false);
        return;
      }

      playheadRef.current = currentTime;
      setPlayheadSec(currentTime);
      const sampled = sampleTimelineAtTime(sceneTimeline, currentTime);
      if (sampled.beatIndex !== lastBeatIdx) {
        lastBeatIdx = sampled.beatIndex;
        setBeatIndex(sampled.beatIndex);
        if (
          keyframeLineIndices.length > 0 &&
          keyframeLineIndices[sampled.beatIndex] !== undefined
        ) {
          setActiveLineIndex(keyframeLineIndices[sampled.beatIndex]);
        }
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    playbackSpeed,
    pacingMode,
    manualCueRunId,
    sceneTimeline,
    keyframeLineIndices,
  ]);

  // Global Runner Keyboard Shortcuts (Space, ArrowRight, ArrowLeft, R)
  // Strictly ignored when focus is inside inputs, textareas, selects, or contentEditable
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (beats.length === 0) return;

      if (e.code === "Space") {
        e.preventDefault();
        if (pacingMode === "manual") {
          advanceManualCue();
        } else {
          togglePlayPause();
        }
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        const activeIdx = isContinuousTimelineActive
          ? timelineSample.beatIndex
          : safeBeatIndex;
        jumpToTimeSec(getNextBeatStartTime(sceneTimeline, activeIdx));
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        const activeIdx = isContinuousTimelineActive
          ? timelineSample.beatIndex
          : safeBeatIndex;
        jumpToTimeSec(getPrevBeatStartTime(sceneTimeline, activeIdx));
        return;
      }

      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        resetPlayhead();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    beats.length,
    pacingMode,
    advanceManualCue,
    togglePlayPause,
    isContinuousTimelineActive,
    timelineSample.beatIndex,
    safeBeatIndex,
    sceneTimeline,
    jumpToTimeSec,
    resetPlayhead,
  ]);

  // Trigger audio cue automatically when stepping beats in Virtual Demo / Play mode
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const beatAudio = currentBeat?.audioUrl?.trim() || "";

    if (!isPlaying || isMuted) {
      if (!el.paused && isPlaying) {
        el.pause();
      }
      return;
    }

    if (beatAudio) {
      if (el.src !== beatAudio) {
        el.src = beatAudio;
      }
      el.currentTime = 0;
      el.play()
        .then(() => setAudioPlayingUrl(beatAudio))
        .catch(() => {
          // Autoplay may be blocked until user gesture; ignore gracefully
        });
    }
  }, [isPlaying, isMuted, safeBeatIndex, currentBeat?.audioUrl]);

  // Auto-dismiss save toast
  useEffect(() => {
    if (!saveToast) return;
    const timer = window.setTimeout(() => setSaveToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [saveToast]);




  return {
    stopAudio,
    selectBeatAndSyncScript,
    jumpToTimeSec,
    resetPlayhead,
    jumpToBeat,
    togglePlayPause,
    advanceManualCue,
    handleChangePacingMode,
    handleJumpToNextFastCross,
  };
}
