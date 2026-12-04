"use client";

import React, { useCallback } from "react";
import {
  bulkImportSceneScript,
  deleteScriptLine,
  saveLineBlocking,
  upsertScriptLine,
} from "@/app/actions/blocking";
import { FileText, Layers, Mic } from "lucide-react";
import type { resolveBlockingAtLine } from "@/app/lib/blocking-script";
import type { ActiveMicEntry } from "@/app/lib/blocking-export";
import PasteScriptModal from "./PasteScriptModal";
import ScriptPanel from "./ScriptPanel";
import CueScrubberBar from "./CueScrubberBar";
import type {
  BlockingBoardClientProps,
  MobileBlockingView,
  SceneScriptLineDto,
  ScriptLineBlockingState,
  SaveToastState,
  ScriptLineDraftInput,
} from "./blocking-types";

type BlockingSceneSummary = BlockingBoardClientProps["initialScenes"][number];
type ResolvedLineBlocking = ReturnType<typeof resolveBlockingAtLine>;

export interface BlockingMobileViewTabsProps {
  mobileView: MobileBlockingView;
  setMobileView: (view: MobileBlockingView) => void;
  currentScriptLines: SceneScriptLineDto[];
  scriptKeyframeCount: number;
}

export function BlockingMobileViewTabs({
  mobileView,
  setMobileView,
  currentScriptLines,
  scriptKeyframeCount,
}: BlockingMobileViewTabsProps) {
  return (
    <>
      {/* MOBILE (< lg) SEGMENTED CONTROL: [ Stage | Script ] */}
      <div className="lg:hidden sticky top-0 z-20 border-b border-zinc-800 bg-zinc-950/95 backdrop-blur px-3 py-2">
        <div
          role="tablist"
          aria-label="Blocking View"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "stage"}
            onClick={() => setMobileView("stage")}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold transition ${
              mobileView === "stage"
                ? "bg-amber-500 text-zinc-950 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Stage</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileView === "script"}
            onClick={() => setMobileView("script")}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold transition ${
              mobileView === "script"
                ? "bg-amber-500 text-zinc-950 shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Script</span>
            {currentScriptLines.length > 0 && (
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                  mobileView === "script"
                    ? "bg-zinc-950/20 text-zinc-950"
                    : "bg-zinc-800 text-amber-300"
                }`}
              >
                {currentScriptLines.length}
                {scriptKeyframeCount > 0 ? ` · ${scriptKeyframeCount}●` : ""}
              </span>
            )}
          </button>
        </div>
      </div>
    </>
  );
}

export interface BlockingScriptDrawerProps {
  mobileView: MobileBlockingView;
  currentScene: BlockingSceneSummary | null;
  currentScriptLines: SceneScriptLineDto[];
  safeLineIndex: number;
  canEdit: boolean;
  setIsPlaying: (playing: boolean) => void;
  setIsScrubbingTimeline: (scrubbing: boolean) => void;
  setActiveLineIndex: (idx: number) => void;
  setMobileView: (view: MobileBlockingView) => void;
  pasteScriptModalOpen: boolean;
  setPasteScriptModalOpen: (open: boolean) => void;
  importingScript: boolean;
  handleImportScript: (rawText: string, mode: "replace" | "append") => Promise<void>;
  handleAddScriptLine: (input: ScriptLineDraftInput) => Promise<void>;
  handleUpdateScriptLine: (lineId: number, input: ScriptLineDraftInput) => Promise<void>;
  handleDeleteScriptLine: (lineId: number) => Promise<void>;
}

export function BlockingScriptDrawer({
  mobileView,
  currentScene,
  currentScriptLines,
  safeLineIndex,
  canEdit,
  setIsPlaying,
  setIsScrubbingTimeline,
  setActiveLineIndex,
  setMobileView,
  pasteScriptModalOpen,
  setPasteScriptModalOpen,
  importingScript,
  handleImportScript,
  handleAddScriptLine,
  handleUpdateScriptLine,
  handleDeleteScriptLine,
}: BlockingScriptDrawerProps) {
  return (
    <>
        {/* LEFT SCRIPT COLUMN (Mobile Script Tab OR Desktop/iPad lg+ Split View) */}
        <section
          className={`${
            mobileView === "script" ? "flex" : "hidden"
          } lg:flex flex-col w-full lg:w-80 xl:w-96 shrink-0 border-b lg:border-b-0 lg:border-r border-zinc-800 min-h-[60vh] lg:min-h-0 lg:max-h-[calc(100vh-8rem)]`}
        >
          <ScriptPanel
            sceneName={currentScene?.name || "Scene"}
            lines={currentScriptLines}
            activeLineIndex={safeLineIndex}
            canEdit={canEdit}
            onSelectLine={(idx, switchToStage) => {
              setIsPlaying(false);
              setIsScrubbingTimeline(false);
              setActiveLineIndex(idx);
              if (switchToStage) {
                setMobileView("stage");
              }
            }}
            onOpenPasteModal={() => setPasteScriptModalOpen(true)}
            onAddLine={handleAddScriptLine}
            onUpdateLine={handleUpdateScriptLine}
            onDeleteLine={handleDeleteScriptLine}
          />
        </section>

      {/* PASTE SCRIPT MODAL */}
      <PasteScriptModal
        open={pasteScriptModalOpen}
        sceneName={currentScene?.name || "Scene"}
        existingLineCount={currentScriptLines.length}
        importing={importingScript}
        onClose={() => setPasteScriptModalOpen(false)}
        onImport={handleImportScript}
      />
    </>
  );
}

export interface BlockingCueScrubberStripProps {
  hasScriptLines: boolean;
  resolvedScriptBlocking: ResolvedLineBlocking | null;
  currentScriptLines: SceneScriptLineDto[];
  safeLineIndex: number;
  canEdit: boolean;
  savingLineKeyframe: boolean;
  setIsPlaying: (playing: boolean) => void;
  setIsScrubbingTimeline: (scrubbing: boolean) => void;
  setActiveLineIndex: (idx: number) => void;
  persistActiveLineKeyframe: (nextState: ScriptLineBlockingState | null) => Promise<void>;
  activeMics: ActiveMicEntry[];
  highlightedSet: Set<string>;
}

export function BlockingCueScrubberStrip({
  hasScriptLines,
  resolvedScriptBlocking,
  currentScriptLines,
  safeLineIndex,
  canEdit,
  savingLineKeyframe,
  setIsPlaying,
  setIsScrubbingTimeline,
  setActiveLineIndex,
  persistActiveLineKeyframe,
  activeMics,
  highlightedSet,
}: BlockingCueScrubberStripProps) {
  return (
    <>
          {/* ACTIVE LINE BANNER + HORIZONTAL CUE SCRUBBER */}
          {hasScriptLines && resolvedScriptBlocking && (
            <CueScrubberBar
              lines={currentScriptLines}
              activeLineIndex={safeLineIndex}
              isKeyframeOnThisLine={resolvedScriptBlocking.isKeyframeOnThisLine}
              canEdit={canEdit}
              savingKeyframe={savingLineKeyframe}
              onSelectLine={(idx) => {
                setIsPlaying(false);
                setIsScrubbingTimeline(false);
                setActiveLineIndex(idx);
              }}
              onClearKeyframe={() => {
                void persistActiveLineKeyframe(null);
              }}
            />
          )}

          {/* LIVE MIC PLOT STRIP */}
          {(activeMics.length > 0 || canEdit) && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 border border-zinc-800 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400 shrink-0">
                <Mic className="w-3.5 h-3.5" />
                Active Mics
              </span>
              {activeMics.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeMics.map((m) => {
                    const isMine = !canEdit && highlightedSet.has(m.personId);
                    return (
                      <span
                        key={`${m.channel}-${m.personId}`}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          isMine
                            ? "bg-amber-500/20 text-amber-200 border-amber-500/40"
                            : "bg-emerald-500/10 text-emerald-200 border-emerald-500/30"
                        }`}
                      >
                        <span className="font-mono font-bold text-emerald-400">
                          Ch {m.channel}
                        </span>
                        <span>{m.shortLabel}</span>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <span className="text-[11px] text-zinc-500">
                  Assign wireless mic channels (Ch 1–16) in the Cast Tray to see live
                  on-stage mics per beat.
                </span>
              )}
            </div>
          )}
    </>
  );
}

export interface UseBlockingScriptHandlersParams {
  canEdit: boolean;
  isDemoMode: boolean;
  selectedSceneId: number | null;
  activeScriptLine: SceneScriptLineDto | null;
  tenant: string;
  productionId: number;
  scriptLinesMap: Record<number, SceneScriptLineDto[]>;
  nextIdRef: React.MutableRefObject<number>;
  setScriptLinesMap: React.Dispatch<React.SetStateAction<Record<number, SceneScriptLineDto[]>>>;
  setSavingLineKeyframe: React.Dispatch<React.SetStateAction<boolean>>;
  setSaveToast: React.Dispatch<React.SetStateAction<SaveToastState | null>>;
  setPasteScriptModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setImportingScript: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveLineIndex: React.Dispatch<React.SetStateAction<number>>;
}

export function useBlockingScriptHandlers({
  canEdit,
  isDemoMode,
  selectedSceneId,
  activeScriptLine,
  tenant,
  productionId,
  scriptLinesMap,
  nextIdRef,
  setScriptLinesMap,
  setSavingLineKeyframe,
  setSaveToast,
  setPasteScriptModalOpen,
  setImportingScript,
  setActiveLineIndex,
}: UseBlockingScriptHandlersParams) {
  // Script line persistence helpers
  const persistActiveLineKeyframe = useCallback(
    async (nextState: ScriptLineBlockingState | null) => {
      if (!canEdit || selectedSceneId === null || !activeScriptLine) return;
      const targetLineId = activeScriptLine.id;
      const targetSceneId = selectedSceneId;

      setScriptLinesMap((prev) => ({
        ...prev,
        [targetSceneId]: (prev[targetSceneId] ?? []).map((l) =>
          l.id === targetLineId ? { ...l, blockingState: nextState } : l
        ),
      }));

      if (isDemoMode) {
        return;
      }

      setSavingLineKeyframe(true);
      try {
        const res = await saveLineBlocking(
          tenant,
          productionId,
          targetLineId,
          nextState
        );
        if (!res.ok) {
          setSaveToast({
            type: "error",
            text: res.error || "Failed to save blocking keyframe.",
          });
        } else if (res.line) {
          setScriptLinesMap((prev) => ({
            ...prev,
            [targetSceneId]: (prev[targetSceneId] ?? []).map((l) =>
              l.id === targetLineId ? res.line! : l
            ),
          }));
        }
      } finally {
        setSavingLineKeyframe(false);
      }
    },
    [canEdit, isDemoMode, selectedSceneId, activeScriptLine, tenant, productionId]
  );

  const handleImportScript = async (
    rawText: string,
    mode: "replace" | "append"
  ) => {
    if (!canEdit || selectedSceneId === null) return;
    if (isDemoMode) {
      setPasteScriptModalOpen(false);
      setSaveToast({
        type: "error",
        text: "Exit demo mode to import scripts into your production.",
      });
      return;
    }
    setImportingScript(true);
    try {
      const res = await bulkImportSceneScript(
        tenant,
        productionId,
        selectedSceneId,
        rawText,
        mode
      );
      if (!res.ok || !res.lines) {
        throw new Error(res.error || "Failed to import script lines.");
      }
      setScriptLinesMap((prev) => ({
        ...prev,
        [selectedSceneId]: res.lines!,
      }));
      if (mode === "replace") {
        setActiveLineIndex(0);
      }
      setPasteScriptModalOpen(false);
      setSaveToast({
        type: "success",
        text: `Imported ${res.lines.length} script lines.`,
      });
    } finally {
      setImportingScript(false);
    }
  };

  const handleAddScriptLine = async (input: ScriptLineDraftInput) => {
    if (!canEdit || selectedSceneId === null) return;
    if (isDemoMode) {
      const seq = nextIdRef.current++;
      const newLine: SceneScriptLineDto = {
        id: 990000 + seq,
        sceneId: selectedSceneId,
        sortOrder: (scriptLinesMap[selectedSceneId]?.length ?? 0) + 1,
        lineType: input.lineType,
        characterName: input.characterName,
        lineText: input.lineText,
        blockingState: null,
      };
      setScriptLinesMap((prev) => {
        const next = [...(prev[selectedSceneId] ?? []), newLine];
        setActiveLineIndex(next.length - 1);
        return { ...prev, [selectedSceneId]: next };
      });
      return;
    }
    const res = await upsertScriptLine(tenant, productionId, {
      sceneId: selectedSceneId,
      lineType: input.lineType,
      characterName: input.characterName,
      lineText: input.lineText,
    });
    if (!res.ok || !res.line) {
      setSaveToast({
        type: "error",
        text: res.error || "Failed to add script line.",
      });
      return;
    }
    const newLine = res.line;
    setScriptLinesMap((prev) => {
      const next = [...(prev[selectedSceneId] ?? []), newLine];
      setActiveLineIndex(next.length - 1);
      return { ...prev, [selectedSceneId]: next };
    });
  };

  const handleUpdateScriptLine = async (
    lineId: number,
    input: ScriptLineDraftInput
  ) => {
    if (!canEdit || selectedSceneId === null) return;
    if (isDemoMode) {
      setScriptLinesMap((prev) => ({
        ...prev,
        [selectedSceneId]: (prev[selectedSceneId] ?? []).map((l) =>
          l.id === lineId
            ? {
                ...l,
                lineType: input.lineType,
                characterName: input.characterName,
                lineText: input.lineText,
              }
            : l
        ),
      }));
      return;
    }
    const res = await upsertScriptLine(tenant, productionId, {
      id: lineId,
      sceneId: selectedSceneId,
      lineType: input.lineType,
      characterName: input.characterName,
      lineText: input.lineText,
    });
    if (!res.ok || !res.line) {
      setSaveToast({
        type: "error",
        text: res.error || "Failed to update script line.",
      });
      return;
    }
    setScriptLinesMap((prev) => ({
      ...prev,
      [selectedSceneId]: (prev[selectedSceneId] ?? []).map((l) =>
        l.id === lineId ? res.line! : l
      ),
    }));
  };

  const handleDeleteScriptLine = async (lineId: number) => {
    if (!canEdit || selectedSceneId === null) return;
    if (isDemoMode) {
      setScriptLinesMap((prev) => {
        const next = (prev[selectedSceneId] ?? []).filter((l) => l.id !== lineId);
        setActiveLineIndex((curr) => Math.max(0, Math.min(curr, next.length - 1)));
        return { ...prev, [selectedSceneId]: next };
      });
      return;
    }
    const res = await deleteScriptLine(tenant, productionId, lineId);
    if (!res.ok) {
      setSaveToast({
        type: "error",
        text: res.error || "Failed to delete script line.",
      });
      return;
    }
    setScriptLinesMap((prev) => {
      const next = (prev[selectedSceneId] ?? []).filter((l) => l.id !== lineId);
      setActiveLineIndex((curr) => Math.max(0, Math.min(curr, next.length - 1)));
      return { ...prev, [selectedSceneId]: next };
    });
  };


  return {
    persistActiveLineKeyframe,
    handleImportScript,
    handleAddScriptLine,
    handleUpdateScriptLine,
    handleDeleteScriptLine,
  };
}
