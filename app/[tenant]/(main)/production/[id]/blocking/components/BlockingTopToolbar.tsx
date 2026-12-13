"use client";

import React from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  MapPin,
  Music,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  Save,
  ScrollText,
  Share2,
  SkipForward,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import ShowCallerDrawer from "@/app/components/show-week/ShowCallerDrawer";
import type {
  AiModalTab,
  BlockingBeat,
  BlockingBoardClientProps,
  PlaybackPacingMode,
  SaveToastState,
  SceneBlockingData,
} from "../blocking-types";

type BlockingSceneSummary = BlockingBoardClientProps["initialScenes"][number];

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
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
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
  );
}
