"use client";

import React, { useCallback, useMemo } from "react";
import { saveSceneBlockingAction } from "@/app/actions/blocking";
import {
  buildAiBlockingPrompt,
  buildQLabAppleScript,
  buildTechCueSheetCsv,
  parseAndValidateBlockingJson,
  serializeSceneBlockingJson,
} from "@/app/lib/blocking-export";
import {
  createSheStoopsDemoFixture,
  type BlockingDemoFixture,
} from "./demo-she-stoops";
import {
  DEFAULT_STAGE_PRESET_ID,
  computeExportStats,
  ensureInitialBeat,
  getStagePresetById,
  mergeInitialMicAssignments,
  slugifyFilename,
  stagePresetToVenueProfile,
} from "./blocking-math";
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  Save,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import type {
  AiModalTab,
  BlockingBeat,
  BlockingBoardClientProps,
  BlockingCastMember,
  CopiedKey,
  SaveToastState,
  SceneBlockingData,
  SceneScriptLineDto,
  ScriptLineBlockingState,
  VenueLightingRig,
  VenueStageProfile,
} from "./blocking-types";

type BlockingSceneSummary = BlockingBoardClientProps["initialScenes"][number];

export function triggerTextDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface BlockingExportModalProps {
  exportModalOpen: boolean;
  setExportModalOpen: (open: boolean) => void;
  activeProductionTitle: string;
  exportStats: ReturnType<typeof computeExportStats>;
  handleDownloadCsv: () => void;
  handleDownloadQLabScript: () => void;
  aiModalOpen: boolean;
  setAiModalOpen: (open: boolean) => void;
  canEdit: boolean;
  currentScene: BlockingSceneSummary;
  aiModalTab: AiModalTab;
  setAiModalTab: (tab: AiModalTab) => void;
  activeCast: BlockingCastMember[];
  currentData: SceneBlockingData;
  aiPromptText: string;
  handleCopyPrompt: () => void;
  copiedKey: CopiedKey;
  beats: BlockingBeat[];
  handleCopyCurrentSceneJson: () => void;
  jsonImportText: string;
  setJsonImportText: (value: string) => void;
  jsonValidation: ReturnType<typeof parseAndValidateBlockingJson> | null;
  applyingImport: boolean;
  handleApplyImportedJson: () => Promise<void>;
}

export function BlockingExportModal({
  exportModalOpen,
  setExportModalOpen,
  activeProductionTitle,
  exportStats,
  handleDownloadCsv,
  handleDownloadQLabScript,
  aiModalOpen,
  setAiModalOpen,
  canEdit,
  currentScene,
  aiModalTab,
  setAiModalTab,
  activeCast,
  currentData,
  aiPromptText,
  handleCopyPrompt,
  copiedKey,
  beats,
  handleCopyCurrentSceneJson,
  jsonImportText,
  setJsonImportText,
  jsonValidation,
  applyingImport,
  handleApplyImportedJson,
}: BlockingExportModalProps) {
  return (
    <>
      {/* OFFLINE TECH BOOTH EXPORTER MODAL */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setExportModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
              <div>
                <h2 className="text-base font-bold text-white">
                  Export for Tech Booth (Offline)
                </h2>
                <p className="text-xs text-zinc-400">
                  QLab &amp; ETCnomad ready exports for {activeProductionTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Summary pills */}
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div className="text-sm font-bold text-white">
                    {exportStats.totalScenes}
                  </div>
                  <div className="text-[10px] text-zinc-400">Scenes</div>
                </div>
                <div className="p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div className="text-sm font-bold text-white">
                    {exportStats.totalBeats}
                  </div>
                  <div className="text-[10px] text-zinc-400">Beats</div>
                </div>
                <div className="p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div className="text-sm font-bold text-purple-300">
                    {exportStats.totalSoundCues}
                  </div>
                  <div className="text-[10px] text-zinc-400">Sound Cues</div>
                </div>
                <div className="p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <div className="text-sm font-bold text-emerald-300">
                    {exportStats.assignedMics}
                  </div>
                  <div className="text-[10px] text-zinc-400">Mics Assigned</div>
                </div>
              </div>

              {/* Export Actions */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="w-full flex items-center justify-between p-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-800/80 border border-zinc-800 hover:border-blue-500/40 transition text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">
                        Download Tech Cue Sheet (.csv)
                      </div>
                      <div className="text-xs text-zinc-400">
                        All scenes &amp; beats with LX cues, lit zones, sound cues &amp;
                        active mics for ETCnomad / SM binder
                      </div>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-zinc-400 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={handleDownloadQLabScript}
                  className="w-full flex items-center justify-between p-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-800/80 border border-zinc-800 hover:border-purple-500/40 transition text-left"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
                      <Terminal className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">
                        Download QLab Builder Script (.applescript)
                      </div>
                      <div className="text-xs text-zinc-400">
                        Auto-builds Audio Cues in QLab linked to{" "}
                        <code className="text-purple-300">~/Desktop/ShowAudio/</code> for
                        100% offline playback
                      </div>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-zinc-400 shrink-0" />
                </button>
              </div>

              {/* Offline Audio File Checklist */}
              {exportStats.audioFiles.length > 0 && (
                <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Audio Files to Save in ~/Desktop/ShowAudio/
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {exportStats.audioFiles.map((item, idx) => (
                      <div
                        key={`${item.url}-${idx}`}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate text-zinc-300">
                          <span className="text-purple-400 font-semibold mr-1.5">
                            {item.cueNum}
                          </span>
                          {item.filename}
                        </span>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          download={item.filename}
                          className="text-[11px] font-semibold text-blue-400 hover:underline shrink-0"
                        >
                          Download
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI BLOCKING PROMPT & JSON IMPORT/EXPORT MODAL */}
      {aiModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAiModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800 shrink-0">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>AI Blocking Prompt &amp; JSON</span>
                </h2>
                <p className="text-xs text-zinc-400 truncate">
                  {currentScene.act ? `${currentScene.act} · ` : ""}
                  {currentScene.name} — Use with ChatGPT, Claude, or Gemini at zero API cost
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 shrink-0"
                aria-label="Close AI / JSON modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-zinc-800 bg-zinc-950/60 px-5 pt-2 gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAiModalTab("prompt")}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition ${
                  aiModalTab === "prompt"
                    ? "border-amber-400 text-amber-300"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate Prompt
              </button>
              <button
                type="button"
                onClick={() => setAiModalTab("json")}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition ${
                  aiModalTab === "json"
                    ? "border-blue-400 text-blue-300"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Import / Export JSON
              </button>
            </div>

            {/* Tab Content */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {aiModalTab === "prompt" ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-zinc-300">
                      Paste this prompt into any AI assistant along with your script pages or
                      staging ideas, then paste the returned JSON in the{" "}
                      <button
                        type="button"
                        onClick={() => setAiModalTab("json")}
                        className="text-blue-400 hover:underline font-semibold"
                      >
                        Import / Export JSON
                      </button>{" "}
                      tab.
                    </div>
                  </div>

                  {/* Context summary chips */}
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <span className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-300">
                      Stage: <strong className="text-white">0..100 × 0..65</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-300">
                      Cast IDs included: <strong className="text-white">{activeCast.length}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-300">
                      Existing set pieces:{" "}
                      <strong className="text-white">{currentData.setPieces.length}</strong>
                    </span>
                  </div>

                  {/* Prompt preview */}
                  <textarea
                    readOnly
                    value={aiPromptText}
                    rows={13}
                    aria-label="Generated AI Blocking Prompt"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-xs font-mono text-zinc-200 leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-500/50 resize-y"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setAiModalTab("json")}
                      className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition"
                    >
                      Already have JSON? Go to Import →
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyPrompt}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition shadow-lg shadow-amber-500/15"
                    >
                      {copiedKey === "prompt" ? (
                        <>
                          <Check className="w-4 h-4" />
                          Copied Prompt!
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          Copy Prompt to Clipboard
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {/* Export current scene JSON */}
                  <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">
                        Export Current Scene JSON
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Copy this scene ({beats.length} beat{beats.length === 1 ? "" : "s"},{" "}
                        {currentData.setPieces.length} set piece
                        {currentData.setPieces.length === 1 ? "" : "s"}) to paste back into an LLM
                        and iterate.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyCurrentSceneJson}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 transition shrink-0"
                    >
                      {copiedKey === "json" ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Copied JSON!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-blue-400" />
                          Copy Current Scene JSON
                        </>
                      )}
                    </button>
                  </div>

                  {/* Import LLM JSON */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="blocking-json-import"
                        className="text-xs font-bold text-white"
                      >
                        Import Scene JSON from LLM
                      </label>
                      {jsonImportText.trim() && (
                        <button
                          type="button"
                          onClick={() => setJsonImportText("")}
                          className="text-[11px] text-zinc-400 hover:text-zinc-200"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <textarea
                      id="blocking-json-import"
                      value={jsonImportText}
                      onChange={(e) => setJsonImportText(e.target.value)}
                      rows={10}
                      placeholder={
                        'Paste raw JSON or ```json ... ``` from ChatGPT, Claude, or Gemini...\n{\n  "setPieces": [...],\n  "beats": [{ "id": "beat-1", "order": 1, "label": "Opening", "positions": { "101": { "x": 50, "y": 32 } } }]\n}'
                      }
                      className="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                    />
                  </div>

                  {/* Live Validation Feedback */}
                  {jsonValidation && !jsonValidation.ok && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                      <span>{jsonValidation.error}</span>
                    </div>
                  )}

                  {jsonValidation && jsonValidation.ok && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
                      <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                      <span>
                        <strong>Valid JSON:</strong> {jsonValidation.summary.beatCount} beat
                        {jsonValidation.summary.beatCount === 1 ? "" : "s"},{" "}
                        {jsonValidation.summary.setPieceCount} set piece
                        {jsonValidation.summary.setPieceCount === 1 ? "" : "s"},{" "}
                        {jsonValidation.summary.uniqueActorsPlaced} actor
                        {jsonValidation.summary.uniqueActorsPlaced === 1 ? "" : "s"} placed
                      </span>
                    </div>
                  )}

                  {/* Apply Action */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setAiModalOpen(false)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!jsonValidation?.ok || applyingImport}
                      onClick={handleApplyImportedJson}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:hover:bg-blue-600 text-white transition"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {applyingImport ? "Applying & Saving..." : "Apply to Scene"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export interface SavedRealBlockingState {
  sceneDataMap: Record<number, SceneBlockingData>;
  scriptLinesMap: Record<number, SceneScriptLineDto[]>;
  sharedMicAssignments: Record<string, number>;
  selectedSceneId: number | null;
  beatIndex: number;
  activeLineIndex: number;
  stageProfileDraft: Omit<VenueStageProfile, "defaultLightingRig">;
  venueDefaultRig: VenueLightingRig;
}

export interface UseBlockingDemoAndExportParams {
  tenant: string;
  productionId: number;
  canEdit: boolean;
  isDemoMode: boolean;
  initialScenes: BlockingBoardClientProps["initialScenes"];
  activeScenes: BlockingSceneSummary[];
  activeCast: BlockingCastMember[];
  activeProductionTitle: string;
  castById: Map<string, BlockingCastMember>;
  currentScene: BlockingSceneSummary | null;
  currentData: SceneBlockingData | null;
  activeVenueRig: VenueLightingRig;
  baselineVenueProfile: VenueStageProfile;
  effectiveMicAssignments: Record<string, number>;
  sceneDataMap: Record<number, SceneBlockingData>;
  scriptLinesMap: Record<number, SceneScriptLineDto[]>;
  sharedMicAssignments: Record<string, number>;
  selectedSceneId: number | null;
  beatIndex: number;
  activeLineIndex: number;
  stageProfileDraft: Omit<VenueStageProfile, "defaultLightingRig">;
  venueDefaultRig: VenueLightingRig;
  jsonImportText: string;
  applyingImport: boolean;
  savedRealStateRef: React.MutableRefObject<SavedRealBlockingState | null>;
  playheadRef: React.MutableRefObject<number>;
  manualStopAtSecRef: React.MutableRefObject<number | null>;
  scriptDragDirtyRef: React.MutableRefObject<ScriptLineBlockingState | null>;
  stopAudio: () => void;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setDemoFixture: React.Dispatch<React.SetStateAction<BlockingDemoFixture | null>>;
  setSceneDataMap: React.Dispatch<React.SetStateAction<Record<number, SceneBlockingData>>>;
  setScriptLinesMap: React.Dispatch<React.SetStateAction<Record<number, SceneScriptLineDto[]>>>;
  setSharedMicAssignments: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setSelectedSceneId: React.Dispatch<React.SetStateAction<number | null>>;
  setBeatIndex: React.Dispatch<React.SetStateAction<number>>;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  setIsScrubbingTimeline: React.Dispatch<React.SetStateAction<boolean>>;
  setIsHoldingCue: React.Dispatch<React.SetStateAction<boolean>>;
  setWarningCursorIndex: React.Dispatch<React.SetStateAction<number>>;
  setActiveLineIndex: React.Dispatch<React.SetStateAction<number>>;
  setSelectedActorId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedPieceId: React.Dispatch<React.SetStateAction<string | null>>;
  setStageProfileDraft: React.Dispatch<React.SetStateAction<Omit<VenueStageProfile, "defaultLightingRig">>>;
  setVenueDefaultRig: React.Dispatch<React.SetStateAction<VenueLightingRig>>;
  setSaveToast: React.Dispatch<React.SetStateAction<SaveToastState | null>>;
  setCopiedKey: React.Dispatch<React.SetStateAction<CopiedKey>>;
  setJsonImportText: React.Dispatch<React.SetStateAction<string>>;
  setAiModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setDirtySceneIds: React.Dispatch<React.SetStateAction<Record<number, boolean>>>;
  setApplyingImport: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useBlockingDemoAndExport({
  tenant,
  productionId,
  canEdit,
  isDemoMode,
  initialScenes,
  activeScenes,
  activeCast,
  activeProductionTitle,
  castById,
  currentScene,
  currentData,
  activeVenueRig,
  baselineVenueProfile,
  effectiveMicAssignments,
  sceneDataMap,
  scriptLinesMap,
  sharedMicAssignments,
  selectedSceneId,
  beatIndex,
  activeLineIndex,
  stageProfileDraft,
  venueDefaultRig,
  jsonImportText,
  applyingImport,
  savedRealStateRef,
  playheadRef,
  manualStopAtSecRef,
  scriptDragDirtyRef,
  stopAudio,
  setIsPlaying,
  setDemoFixture,
  setSceneDataMap,
  setScriptLinesMap,
  setSharedMicAssignments,
  setSelectedSceneId,
  setBeatIndex,
  setPlayheadSec,
  setIsScrubbingTimeline,
  setIsHoldingCue,
  setWarningCursorIndex,
  setActiveLineIndex,
  setSelectedActorId,
  setSelectedPieceId,
  setStageProfileDraft,
  setVenueDefaultRig,
  setSaveToast,
  setCopiedKey,
  setJsonImportText,
  setAiModalOpen,
  setDirtySceneIds,
  setApplyingImport,
}: UseBlockingDemoAndExportParams) {
  const handleLoadSheStoopsDemo = useCallback(() => {
    setIsPlaying(false);
    stopAudio();
    if (!isDemoMode) {
      savedRealStateRef.current = {
        sceneDataMap,
        scriptLinesMap,
        sharedMicAssignments,
        selectedSceneId,
        beatIndex,
        activeLineIndex,
        stageProfileDraft,
        venueDefaultRig,
      };
    }

    const fixture = createSheStoopsDemoFixture();
    const nextSceneMap: Record<number, SceneBlockingData> = {};
    const nextScriptMap: Record<number, SceneScriptLineDto[]> = {};
    for (const scene of fixture.scenes) {
      nextSceneMap[scene.id] = ensureInitialBeat(scene.blockingData);
      nextScriptMap[scene.id] = scene.scriptLines ?? [];
    }

    const demoStageProfile = stagePresetToVenueProfile(
      getStagePresetById(DEFAULT_STAGE_PRESET_ID)
    );

    setDemoFixture(fixture);
    setSceneDataMap(nextSceneMap);
    setScriptLinesMap(nextScriptMap);
    setSharedMicAssignments(fixture.micAssignments);
    setSelectedSceneId(fixture.scenes[0]?.id ?? null);
    setBeatIndex(0);
    playheadRef.current = 0;
    setPlayheadSec(0);
    setIsScrubbingTimeline(false);
    setIsHoldingCue(false);
    manualStopAtSecRef.current = null;
    setWarningCursorIndex(0);
    setActiveLineIndex(0);
    setSelectedActorId(null);
    setSelectedPieceId(null);
    setStageProfileDraft({
      stagePresetId: demoStageProfile.stagePresetId,
      widthFeet: demoStageProfile.widthFeet,
      depthFeet: demoStageProfile.depthFeet,
      apronFeet: demoStageProfile.apronFeet,
      wingWidthFeet: demoStageProfile.wingWidthFeet,
      prosceniumHeightFeet: demoStageProfile.prosceniumHeightFeet,
      deckElevationFeet: demoStageProfile.deckElevationFeet,
    });
    setVenueDefaultRig(demoStageProfile.defaultLightingRig);
    scriptDragDirtyRef.current = null;
    setSaveToast({
      type: "success",
      text: "Loaded She Stoops to Conquer demo (in-memory only)",
    });
  }, [
    isDemoMode,
    stopAudio,
    sceneDataMap,
    scriptLinesMap,
    sharedMicAssignments,
    selectedSceneId,
    beatIndex,
    activeLineIndex,
    stageProfileDraft,
    venueDefaultRig,
  ]);

  const handleExitDemo = useCallback(() => {
    setIsPlaying(false);
    stopAudio();
    const saved = savedRealStateRef.current;
    savedRealStateRef.current = null;
    setDemoFixture(null);
    if (saved) {
      setSceneDataMap(saved.sceneDataMap);
      setScriptLinesMap(saved.scriptLinesMap);
      setSharedMicAssignments(saved.sharedMicAssignments);
      setSelectedSceneId(saved.selectedSceneId);
      setBeatIndex(saved.beatIndex);
      setActiveLineIndex(saved.activeLineIndex);
      setStageProfileDraft(saved.stageProfileDraft);
      setVenueDefaultRig(saved.venueDefaultRig);
    } else {
      const resetSceneMap: Record<number, SceneBlockingData> = {};
      const resetScriptMap: Record<number, SceneScriptLineDto[]> = {};
      for (const scene of initialScenes) {
        resetSceneMap[scene.id] = ensureInitialBeat(scene.blockingData);
        resetScriptMap[scene.id] = scene.scriptLines ?? [];
      }
      setSceneDataMap(resetSceneMap);
      setScriptLinesMap(resetScriptMap);
      setSharedMicAssignments(mergeInitialMicAssignments(initialScenes));
      setSelectedSceneId(initialScenes[0]?.id ?? null);
      setBeatIndex(0);
      setActiveLineIndex(0);
      setStageProfileDraft({
        stagePresetId: baselineVenueProfile.stagePresetId,
        widthFeet: baselineVenueProfile.widthFeet,
        depthFeet: baselineVenueProfile.depthFeet,
        apronFeet: baselineVenueProfile.apronFeet,
        wingWidthFeet: baselineVenueProfile.wingWidthFeet,
        prosceniumHeightFeet: baselineVenueProfile.prosceniumHeightFeet,
        deckElevationFeet: baselineVenueProfile.deckElevationFeet,
      });
      setVenueDefaultRig(baselineVenueProfile.defaultLightingRig);
    }
    playheadRef.current = 0;
    setPlayheadSec(0);
    setIsScrubbingTimeline(false);
    setIsHoldingCue(false);
    manualStopAtSecRef.current = null;
    setWarningCursorIndex(0);
    setSelectedActorId(null);
    setSelectedPieceId(null);
    scriptDragDirtyRef.current = null;
    setSaveToast({ type: "success", text: "Returned to production blocking board" });
  }, [stopAudio, initialScenes, baselineVenueProfile]);

  // Offline Booth Export data across all scenes (using latest local edits)
  const exportableScenes = useMemo(
    () =>
      activeScenes.map((scene) => ({
        id: scene.id,
        name: scene.name,
        act: scene.act,
        blockingData: sceneDataMap[scene.id] || scene.blockingData,
      })),
    [activeScenes, sceneDataMap]
  );

  const exportStats = useMemo(
    () => computeExportStats(exportableScenes, effectiveMicAssignments),
    [exportableScenes, effectiveMicAssignments]
  );

  const handleDownloadCsv = () => {
    const csv = buildTechCueSheetCsv(
      exportableScenes,
      castById,
      effectiveMicAssignments
    );
    const base = slugifyFilename(activeProductionTitle);
    triggerTextDownload(`${base}-tech-cue-sheet.csv`, csv, "text/csv;charset=utf-8");
  };

  const handleDownloadQLabScript = () => {
    const script = buildQLabAppleScript(activeProductionTitle, exportableScenes);
    const base = slugifyFilename(activeProductionTitle);
    triggerTextDownload(
      `${base}-qlab-builder.applescript`,
      script,
      "text/plain;charset=utf-8"
    );
  };

  // Zero-cost AI Blocking Prompt & JSON Import/Export
  const aiPromptText = useMemo(() => {
    if (!currentScene || !currentData) return "";
    return buildAiBlockingPrompt({
      productionTitle: activeProductionTitle,
      sceneName: currentScene.name,
      act: currentScene.act,
      cast: activeCast,
      existingSetPieces: currentData.setPieces,
    });
  }, [activeProductionTitle, currentScene, currentData, activeCast]);

  const jsonValidation = useMemo(() => {
    if (!jsonImportText.trim()) return null;
    return parseAndValidateBlockingJson(jsonImportText, currentData ?? undefined);
  }, [jsonImportText, currentData]);

  const copyTextToClipboard = useCallback(
    async (text: string, key: "prompt" | "json", toastLabel: string) => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        setCopiedKey(key);
        setSaveToast({ type: "success", text: toastLabel });
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 2000);
      } catch {
        setSaveToast({
          type: "error",
          text: "Could not access clipboard. Select and copy manually.",
        });
      }
    },
    []
  );

  const handleCopyPrompt = () => {
    if (!aiPromptText) return;
    void copyTextToClipboard(
      aiPromptText,
      "prompt",
      "AI blocking prompt copied to clipboard"
    );
  };

  const handleCopyCurrentSceneJson = () => {
    if (!currentData) return;
    const payload: SceneBlockingData = {
      ...currentData,
      rigConfig: activeVenueRig,
      micAssignments: effectiveMicAssignments,
    };
    const json = serializeSceneBlockingJson(payload);
    void copyTextToClipboard(
      json,
      "json",
      "Current scene JSON copied to clipboard"
    );
  };

  const handleApplyImportedJson = async () => {
    if (!canEdit || selectedSceneId === null || !jsonValidation?.ok || applyingImport) {
      return;
    }

    const nextData: SceneBlockingData = {
      ...jsonValidation.data,
      micAssignments: {
        ...effectiveMicAssignments,
        ...(jsonValidation.data.micAssignments || {}),
      },
    };

    setIsPlaying(false);
    stopAudio();
    setSceneDataMap((prev) => ({
      ...prev,
      [selectedSceneId]: ensureInitialBeat(nextData),
    }));
    if (nextData.micAssignments) {
      setSharedMicAssignments(nextData.micAssignments);
    }
    setBeatIndex(0);
    playheadRef.current = 0;
    setPlayheadSec(0);
    setIsScrubbingTimeline(false);
    setIsHoldingCue(false);
    manualStopAtSecRef.current = null;
    setWarningCursorIndex(0);
    setSelectedActorId(null);
    setSelectedPieceId(null);

    if (isDemoMode) {
      setSaveToast({
        type: "success",
        text: `Applied ${jsonValidation.summary.beatCount} beat${
          jsonValidation.summary.beatCount === 1 ? "" : "s"
        } in-memory (demo mode)`,
      });
      setJsonImportText("");
      setAiModalOpen(false);
      return;
    }

    setDirtySceneIds((prev) => ({ ...prev, [selectedSceneId]: true }));

    setApplyingImport(true);
    const result = await saveSceneBlockingAction(
      tenant,
      productionId,
      selectedSceneId,
      nextData
    );
    setApplyingImport(false);

    if (result.ok) {
      if (result.blockingData) {
        setSceneDataMap((prev) => ({
          ...prev,
          [selectedSceneId]: ensureInitialBeat(result.blockingData!),
        }));
      }
      setDirtySceneIds((prev) => ({ ...prev, [selectedSceneId]: false }));
      setSaveToast({
        type: "success",
        text: `Imported & saved ${jsonValidation.summary.beatCount} beat${
          jsonValidation.summary.beatCount === 1 ? "" : "s"
        }`,
      });
      setJsonImportText("");
      setAiModalOpen(false);
    } else {
      setSaveToast({
        type: "error",
        text: result.error
          ? `Applied locally, but save failed: ${result.error}`
          : "Applied locally — click Save to persist changes",
      });
      setAiModalOpen(false);
    }
  };

  return {
    handleLoadSheStoopsDemo,
    handleExitDemo,
    exportableScenes,
    exportStats,
    handleDownloadCsv,
    handleDownloadQLabScript,
    aiPromptText,
    jsonValidation,
    handleCopyPrompt,
    handleCopyCurrentSceneJson,
    handleApplyImportedJson,
  };
}
