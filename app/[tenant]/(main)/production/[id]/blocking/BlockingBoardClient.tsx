"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { CompiledSetTrack } from "@/app/lib/set-piece-track";
import { formatLitZonesSummary } from "@/app/lib/blocking-export";
import { saveSceneBlockingAction } from "@/app/actions/blocking";
import {
  BlockingCueInspector,
  BlockingInlineInspectorBar,
  useBlockingStageMutations,
} from "./BlockingCueInspector";
import { useBlockingDemoAndExport } from "./BlockingExportModal";
import {
  BlockingCueScrubberStrip,
  BlockingMobileViewTabs,
  BlockingScriptDrawer,
  useBlockingScriptHandlers,
} from "./BlockingScriptDrawer";
import {
  BlockingCanvasSubToolbar,
  BlockingTopToolbar,
  useBlockingPlayback,
} from "./BlockingToolbarAndTransport";
import type {
  BlockingBoardClientProps,
  SceneBlockingData,
  SceneScriptLineDto,
  ScriptLineBlockingState,
  VenueLightingRig,
  VenueStageProfile,
} from "./blocking-types";
import { countScriptKeyframes, ensureInitialBeat } from "./blocking-math";
import { useBlockingBoardState } from "./hooks/useBlockingBoardState";
import { useBlockingDerivedSceneState } from "./hooks/useBlockingDerivedSceneState";
import { useBlockingChoreoAndMusic } from "./hooks/useBlockingChoreoAndMusic";
import { BlockingEmptyState } from "./components/BlockingEmptyState";
import { BlockingStageWorkspace } from "./components/BlockingStageWorkspace";
import { BlockingBoardModals } from "./components/BlockingBoardModals";

export default function BlockingBoardClient({
  tenant,
  productionId,
  productionTitle,
  showSlug,
  showMusicalCues = [],
  venue = null,
  initialScenes,
  cast,
  canEdit,
  canSaveVenueDefaults = false,
  highlightedPersonIds,
  blockingFocusBanner = null,
  focusedStudentName = null,
  showCallerData = null,
  initialSceneId = null,
  initialViewMode = "2d",
  initialBeatIndex = 0,
  initialActiveLineIndex = 0,
  initialPlayheadSec = 0,
}: BlockingBoardClientProps) {
  const s = useBlockingBoardState({
    productionTitle,
    venue,
    initialScenes,
    cast,
    canEdit,
    highlightedPersonIds,
    initialSceneId,
    initialViewMode,
    initialBeatIndex,
    initialActiveLineIndex,
    initialPlayheadSec,
  });

  const savedRealStateRef = useRef<{
    sceneDataMap: Record<number, SceneBlockingData>;
    scriptLinesMap: Record<number, SceneScriptLineDto[]>;
    sharedMicAssignments: Record<string, number>;
    selectedSceneId: number | null;
    beatIndex: number;
    activeLineIndex: number;
    stageProfileDraft: Omit<VenueStageProfile, "defaultLightingRig">;
    venueDefaultRig: VenueLightingRig;
  } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const [setTrackModalOpen, setSetTrackModalOpen] = useState(false);
  const nextIdRef = useRef(1);
  const scriptDragDirtyRef = useRef<ScriptLineBlockingState | null>(null);
  const playheadRef = useRef(Math.max(0, initialPlayheadSec));
  const manualStopAtSecRef = useRef<number | null>(null);
  const choreoBeatRef = useRef<number>(0);

  const d = useBlockingDerivedSceneState({
    activeScenes: s.activeScenes,
    activeCast: s.activeCast,
    castById: s.castById,
    selectedSceneId: s.selectedSceneId,
    sceneDataMap: s.sceneDataMap,
    scriptLinesMap: s.scriptLinesMap,
    dirtySceneIds: s.dirtySceneIds,
    beatIndex: s.beatIndex,
    playheadSec: s.playheadSec,
    isPlaying: s.isPlaying,
    isScrubbingTimeline: s.isScrubbingTimeline,
    activeLineIndex: s.activeLineIndex,
    stageProfileDraft: s.stageProfileDraft,
    venueDefaultRig: s.venueDefaultRig,
    savedVenueProfile: s.savedVenueProfile,
    initialVenueProfile: s.initialVenueProfile,
    sharedMicAssignments: s.sharedMicAssignments,
    castSearch: s.castSearch,
    selectedPieceId: s.selectedPieceId,
    selectedActorId: s.selectedActorId,
  });

  const playback = useBlockingPlayback({
    canEdit,
    beats: d.beats,
    currentBeat: d.currentBeat,
    safeBeatIndex: d.safeBeatIndex,
    currentScriptLines: d.currentScriptLines,
    sceneTimeline: d.sceneTimeline,
    sceneMovement: d.sceneMovement,
    clampedPlayheadSec: d.clampedPlayheadSec,
    isContinuousTimelineActive: d.isContinuousTimelineActive,
    timelineSample: d.timelineSample,
    isPlaying: s.isPlaying,
    isMuted: s.isMuted,
    isHoldingCue: s.isHoldingCue,
    pacingMode: s.pacingMode,
    playbackSpeed: s.playbackSpeed,
    warningCursorIndex: s.warningCursorIndex,
    manualCueRunId: s.manualCueRunId,
    saveToast: s.saveToast,
    audioRef,
    playheadRef,
    manualStopAtSecRef,
    setAudioPlayingUrl: s.setAudioPlayingUrl,
    setBeatIndex: s.setBeatIndex,
    setActiveLineIndex: s.setActiveLineIndex,
    setIsPlaying: s.setIsPlaying,
    setIsScrubbingTimeline: s.setIsScrubbingTimeline,
    setIsHoldingCue: s.setIsHoldingCue,
    setPlayheadSec: s.setPlayheadSec,
    setPacingMode: s.setPacingMode,
    setWarningCursorIndex: s.setWarningCursorIndex,
    setManualCueRunId: s.setManualCueRunId,
    setSelectedActorId: s.setSelectedActorId,
    setSelectedPieceId: s.setSelectedPieceId,
    setPanelOpen: s.setPanelOpen,
    setPanelTab: s.setPanelTab,
    setSaveToast: s.setSaveToast,
  });

  const updateCurrentData = useCallback(
    (updater: (prev: SceneBlockingData) => SceneBlockingData) => {
      if (!canEdit || s.selectedSceneId === null) return;
      const targetSceneId = s.selectedSceneId;
      s.setSceneDataMap((prevMap) => {
        const existing = prevMap[targetSceneId];
        if (!existing) return prevMap;
        return {
          ...prevMap,
          [targetSceneId]: updater(existing),
        };
      });
      if (!s.isDemoMode) {
        s.setDirtySceneIds((prev) => ({ ...prev, [targetSceneId]: true }));
      }
    },
    [canEdit, s]
  );

  const handleSave = useCallback(async () => {
    if (!canEdit || s.selectedSceneId === null || !d.currentData || s.saving) return;
    if (s.isDemoMode) {
      s.setSaveToast({
        type: "success",
        text: "Demo mode is in-memory only — database was not modified",
      });
      return;
    }
    const targetSceneId = s.selectedSceneId;
    s.setSaving(true);
    s.setSaveToast(null);
    const payload: SceneBlockingData = {
      ...d.currentData,
      micAssignments: d.effectiveMicAssignments,
    };
    const result = await saveSceneBlockingAction(
      tenant,
      productionId,
      targetSceneId,
      payload
    );
    s.setSaving(false);

    if (result.ok) {
      if (result.blockingData) {
        s.setSceneDataMap((prev) => ({
          ...prev,
          [targetSceneId]: ensureInitialBeat(result.blockingData!),
        }));
      }
      s.setDirtySceneIds((prev) => ({ ...prev, [targetSceneId]: false }));
      s.setSaveToast({ type: "success", text: "Blocking saved" });
    } else {
      s.setSaveToast({ type: "error", text: result.error || "Save failed" });
    }
  }, [canEdit, s, d.currentData, d.effectiveMicAssignments, tenant, productionId]);

  // Keyboard shortcut Cmd/Ctrl + S
  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canEdit, handleSave]);

  const handleSceneChange = (nextSceneId: number) => {
    s.setIsPlaying(false);
    playback.stopAudio();
    s.setSelectedSceneId(nextSceneId);
    s.setBeatIndex(0);
    playheadRef.current = 0;
    s.setPlayheadSec(0);
    s.setIsScrubbingTimeline(false);
    s.setIsHoldingCue(false);
    manualStopAtSecRef.current = null;
    s.setWarningCursorIndex(0);
    s.setActiveLineIndex(0);
    s.setSelectedActorId(null);
    s.setSelectedPieceId(null);
    scriptDragDirtyRef.current = null;
  };

  const demoAndExport = useBlockingDemoAndExport({
    tenant,
    productionId,
    canEdit,
    isDemoMode: s.isDemoMode,
    initialScenes,
    activeScenes: s.activeScenes,
    activeCast: s.activeCast,
    activeProductionTitle: s.activeProductionTitle,
    castById: s.castById,
    currentScene: d.currentScene,
    currentData: d.currentData,
    activeVenueRig: d.activeVenueRig,
    baselineVenueProfile: d.baselineVenueProfile,
    effectiveMicAssignments: d.effectiveMicAssignments,
    sceneDataMap: s.sceneDataMap,
    scriptLinesMap: s.scriptLinesMap,
    sharedMicAssignments: s.sharedMicAssignments,
    selectedSceneId: s.selectedSceneId,
    beatIndex: s.beatIndex,
    activeLineIndex: s.activeLineIndex,
    stageProfileDraft: s.stageProfileDraft,
    venueDefaultRig: s.venueDefaultRig,
    jsonImportText: s.jsonImportText,
    applyingImport: s.applyingImport,
    savedRealStateRef,
    playheadRef,
    manualStopAtSecRef,
    scriptDragDirtyRef,
    stopAudio: playback.stopAudio,
    setIsPlaying: s.setIsPlaying,
    setDemoFixture: s.setDemoFixture,
    setSceneDataMap: s.setSceneDataMap,
    setScriptLinesMap: s.setScriptLinesMap,
    setSharedMicAssignments: s.setSharedMicAssignments,
    setSelectedSceneId: s.setSelectedSceneId,
    setBeatIndex: s.setBeatIndex,
    setPlayheadSec: s.setPlayheadSec,
    setIsScrubbingTimeline: s.setIsScrubbingTimeline,
    setIsHoldingCue: s.setIsHoldingCue,
    setWarningCursorIndex: s.setWarningCursorIndex,
    setActiveLineIndex: s.setActiveLineIndex,
    setSelectedActorId: s.setSelectedActorId,
    setSelectedPieceId: s.setSelectedPieceId,
    setStageProfileDraft: s.setStageProfileDraft,
    setVenueDefaultRig: s.setVenueDefaultRig,
    setSaveToast: s.setSaveToast,
    setCopiedKey: s.setCopiedKey,
    setJsonImportText: s.setJsonImportText,
    setAiModalOpen: s.setAiModalOpen,
    setDirtySceneIds: s.setDirtySceneIds,
    setApplyingImport: s.setApplyingImport,
  });

  const scriptHandlers = useBlockingScriptHandlers({
    canEdit,
    isDemoMode: s.isDemoMode,
    selectedSceneId: s.selectedSceneId,
    activeScriptLine: d.activeScriptLine,
    tenant,
    productionId,
    scriptLinesMap: s.scriptLinesMap,
    nextIdRef,
    setScriptLinesMap: s.setScriptLinesMap,
    setSavingLineKeyframe: s.setSavingLineKeyframe,
    setSaveToast: s.setSaveToast,
    setPasteScriptModalOpen: s.setPasteScriptModalOpen,
    setImportingScript: s.setImportingScript,
    setActiveLineIndex: s.setActiveLineIndex,
  });

  const mutations = useBlockingStageMutations({
    tenant,
    productionId,
    canEdit,
    canSaveVenueDefaults,
    isDemoMode: s.isDemoMode,
    venue,
    selectedSceneId: s.selectedSceneId,
    currentData: d.currentData,
    currentBeat: d.currentBeat,
    beats: d.beats,
    safeBeatIndex: d.safeBeatIndex,
    hasScriptLines: d.hasScriptLines,
    activeScriptLine: d.activeScriptLine,
    activePositions: d.activePositions,
    resolvedScriptBlocking: d.resolvedScriptBlocking,
    defaultSceneBlockingState: d.defaultSceneBlockingState,
    activeCast: s.activeCast,
    castById: s.castById,
    selectedActorId: s.selectedActorId,
    selectedPieceId: s.selectedPieceId,
    sharedMicAssignments: s.sharedMicAssignments,
    savingVenueProfile: s.savingVenueProfile,
    isContinuousTimelineActive: d.isContinuousTimelineActive,
    timelineSample: d.timelineSample,
    sceneTimeline: d.sceneTimeline,
    playheadRef,
    setPlayheadSec: s.setPlayheadSec,
    setIsScrubbingTimeline: s.setIsScrubbingTimeline,
    setSceneDataMap: s.setSceneDataMap,
    activeWashColor: s.activeWashColor,
    audioPlayingUrl: s.audioPlayingUrl,
    isMuted: s.isMuted,
    activeVenueRig: d.activeVenueRig,
    currentVenueStageProfile: d.currentVenueStageProfile,
    nextIdRef,
    audioRef,
    scriptDragDirtyRef,
    stopAudio: playback.stopAudio,
    updateCurrentData,
    persistActiveLineKeyframe: scriptHandlers.persistActiveLineKeyframe,
    setIsPlaying: s.setIsPlaying,
    setBeatIndex: s.setBeatIndex,
    setSelectedActorId: s.setSelectedActorId,
    setSelectedPieceId: s.setSelectedPieceId,
    setSharedMicAssignments: s.setSharedMicAssignments,
    setUploadingAudio: s.setUploadingAudio,
    setAudioPlayingUrl: s.setAudioPlayingUrl,
    setSaveToast: s.setSaveToast,
    setScriptLinesMap: s.setScriptLinesMap,
    setStageProfileDraft: s.setStageProfileDraft,
    setVenueDefaultRig: s.setVenueDefaultRig,
    setSavedVenueProfile: s.setSavedVenueProfile,
    setSavingVenueProfile: s.setSavingVenueProfile,
  });

  const choreo = useBlockingChoreoAndMusic({
    tenant,
    productionId,
    showSlug,
    showMusicalCues,
    isDemoMode: s.isDemoMode,
    canEdit,
    currentData: d.currentData,
    beats: d.beats,
    currentBeat: d.currentBeat,
    safeBeatIndex: d.safeBeatIndex,
    sceneTimeline: d.sceneTimeline,
    clampedPlayheadSec: d.clampedPlayheadSec,
    timelineSample: d.timelineSample,
    isContinuousTimelineActive: d.isContinuousTimelineActive,
    interpolatedBeatFrame: d.interpolatedBeatFrame,
    displayPositions: d.displayPositions,
    previousPositions: d.previousPositions,
    castById: s.castById,
    effectiveMicAssignments: d.effectiveMicAssignments,
    highlightedSet: s.highlightedSet,
    selectedActorId: s.selectedActorId,
    actorOpacities: d.actorOpacities,
    activeActorMovements: d.activeActorMovements,
    isPlaying: s.isPlaying,
    isMuted: s.isMuted,
    isScrubbingTimeline: s.isScrubbingTimeline,
    playbackSpeed: s.playbackSpeed,
    playheadRef,
    manualStopAtSecRef,
    choreoBeatRef,
    togglePlayPause: playback.togglePlayPause,
    stopAudio: playback.stopAudio,
    selectBeatAndSyncScript: playback.selectBeatAndSyncScript,
    updateCurrentData,
    updateCurrentBeat: mutations.updateCurrentBeat,
    setIsPlaying: s.setIsPlaying,
    setIsHoldingCue: s.setIsHoldingCue,
    setIsScrubbingTimeline: s.setIsScrubbingTimeline,
    setPlayheadSec: s.setPlayheadSec,
    setSaveToast: s.setSaveToast,
  });

  const handleJumpToNextCollision = useCallback(() => {
    if (d.trafficAnalysis.collisions.length === 0) return;
    const idx = s.collisionCursorIndex % d.trafficAnalysis.collisions.length;
    const target = d.trafficAnalysis.collisions[idx];
    s.setCollisionCursorIndex((prev) => (prev + 1) % d.trafficAnalysis.collisions.length);
    s.setShowTrafficHeatmap(true);
    playback.jumpToBeat(target.fromBeatIndex);
  }, [d.trafficAnalysis.collisions, s, playback]);

  const handleApplySetTrack = useCallback(
    (compiled: CompiledSetTrack) => {
      const nextWidth = compiled.stageConfig.widthFt;
      const nextDepth = compiled.stageConfig.depthFt;
      s.setStageProfileDraft((prev) => ({
        ...prev,
        widthFeet: nextWidth,
        depthFeet: nextDepth,
      }));
      s.setSceneDataMap((prev) => {
        const next = { ...prev };
        for (const importedScene of compiled.scenes) {
          const targetScene =
            (importedScene.sceneId !== undefined
              ? s.activeScenes.find((sc) => sc.id === importedScene.sceneId)
              : undefined) ||
            (importedScene.sceneName
              ? s.activeScenes.find(
                  (sc) =>
                    sc.name.trim().toLowerCase() ===
                    importedScene.sceneName!.trim().toLowerCase()
                )
              : undefined) ||
            (s.selectedSceneId !== null
              ? s.activeScenes.find((sc) => sc.id === s.selectedSceneId)
              : undefined);
          if (!targetScene) continue;
          const existing = next[targetScene.id] ?? prev[targetScene.id];
          if (!existing) continue;
          const nextBeats = existing.beats.map((beat) => {
            const match = importedScene.beatOverrides.find(
              (ov) =>
                (ov.beatId && ov.beatId === beat.id) ||
                (ov.beatOrder !== undefined && ov.beatOrder === beat.order)
            );
            if (!match) return beat;
            return {
              ...beat,
              setPieceStates: {
                ...(beat.setPieceStates ?? {}),
                ...match.setPieceStates,
              },
            };
          });
          next[targetScene.id] = {
            ...existing,
            stageConfig: {
              ...(existing.stageConfig ?? {
                widthFt: nextWidth,
                depthFt: nextDepth,
                showGrid: true,
                showApron: true,
              }),
              ...compiled.stageConfig,
            },
            setPieces: importedScene.setPieces,
            beats: nextBeats,
          };
          s.setDirtySceneIds((dirtyPrev) => ({
            ...dirtyPrev,
            [targetScene.id]: true,
          }));
        }
        return next;
      });
      s.setSaveToast({
        type: "success",
        text: `Imported ${compiled.pieceCount} set piece(s) across ${compiled.scenes.length} scene(s).`,
      });
    },
    [s]
  );

  if (s.activeScenes.length === 0 || !d.currentData || !d.currentScene || !d.currentBeat) {
    return (
      <BlockingEmptyState
        canEdit={canEdit}
        activeProductionTitle={s.activeProductionTitle}
        handleLoadSheStoopsDemo={demoAndExport.handleLoadSheStoopsDemo}
      />
    );
  }

  const onStageEntries = Object.entries(d.displayPositions);
  const myHighlightedInScene = onStageEntries.some(([pid]) => s.highlightedSet.has(pid));
  const litZonesSummary = formatLitZonesSummary(d.currentBeat.lightingZones);
  const scriptKeyframeCount = countScriptKeyframes(d.currentScriptLines);

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] max-w-[100vw] overflow-x-hidden bg-zinc-950 text-zinc-100 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:pb-4">
      {/* Hidden shared audio player for Virtual Tech Demo */}
      <audio
        ref={audioRef}
        muted={s.isMuted}
        onEnded={() => s.setAudioPlayingUrl(null)}
        onPause={() => s.setAudioPlayingUrl(null)}
        className="hidden"
      />

      <BlockingTopToolbar
        tenant={tenant}
        productionId={productionId}
        productionTitle={productionTitle}
        activeProductionTitle={s.activeProductionTitle}
        isDemoMode={s.isDemoMode}
        venue={venue}
        selectedSceneId={s.selectedSceneId}
        handleSceneChange={handleSceneChange}
        activeScenes={s.activeScenes}
        sceneDataMap={s.sceneDataMap}
        canEdit={canEdit}
        handleExitDemo={demoAndExport.handleExitDemo}
        handleLoadSheStoopsDemo={demoAndExport.handleLoadSheStoopsDemo}
        safeBeatIndex={d.safeBeatIndex}
        beats={d.beats}
        jumpToBeat={playback.jumpToBeat}
        pacingMode={s.pacingMode}
        advanceManualCue={playback.advanceManualCue}
        togglePlayPause={choreo.handleTogglePlayPause}
        currentBeat={d.currentBeat}
        isPlaying={s.isPlaying}
        isHoldingCue={s.isHoldingCue}
        readThroughOpen={s.readThroughOpen}
        setReadThroughOpen={s.setReadThroughOpen}
        isMuted={s.isMuted}
        setIsMuted={s.setIsMuted}
        stopAudio={playback.stopAudio}
        audioPlayingUrl={s.audioPlayingUrl}
        handleAddBeat={mutations.handleAddBeat}
        handleDeleteBeat={mutations.handleDeleteBeat}
        showCallerData={showCallerData}
        setPasteScriptModalOpen={s.setPasteScriptModalOpen}
        setAiModalTab={s.setAiModalTab}
        setAiModalOpen={s.setAiModalOpen}
        setExportModalOpen={s.setExportModalOpen}
        setMusicXmlModalOpen={s.setMusicXmlModalOpen}
        updateCurrentData={updateCurrentData}
        currentData={d.currentData}
        handleSave={handleSave}
        saving={s.saving}
        isDirty={d.isDirty}
        panelOpen={s.panelOpen}
        setPanelOpen={s.setPanelOpen}
        saveToast={s.saveToast}
      />

      <BlockingMobileViewTabs
        mobileView={s.mobileView}
        setMobileView={s.setMobileView}
        currentScriptLines={d.currentScriptLines}
        scriptKeyframeCount={scriptKeyframeCount}
      />

      {/* MAIN WORKSPACE: Left Script Split (lg+) + Stage Canvas + Collapsible Side/Bottom Panel */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 max-w-full">
        <BlockingScriptDrawer
          mobileView={s.mobileView}
          currentScene={d.currentScene}
          currentScriptLines={d.currentScriptLines}
          safeLineIndex={d.safeLineIndex}
          canEdit={canEdit}
          setIsPlaying={s.setIsPlaying}
          setIsScrubbingTimeline={s.setIsScrubbingTimeline}
          setActiveLineIndex={s.setActiveLineIndex}
          setMobileView={s.setMobileView}
          pasteScriptModalOpen={s.pasteScriptModalOpen}
          setPasteScriptModalOpen={s.setPasteScriptModalOpen}
          importingScript={s.importingScript}
          handleImportScript={scriptHandlers.handleImportScript}
          handleAddScriptLine={scriptHandlers.handleAddScriptLine}
          handleUpdateScriptLine={scriptHandlers.handleUpdateScriptLine}
          handleDeleteScriptLine={scriptHandlers.handleDeleteScriptLine}
        />

        {/* STAGE COLUMN */}
        <div
          className={`${
            s.mobileView === "stage" ? "flex" : "hidden"
          } lg:flex flex-1 flex-col p-3 sm:p-4 min-w-0 gap-3`}
        >
          <BlockingCanvasSubToolbar
            currentBeat={d.currentBeat}
            safeBeatIndex={d.safeBeatIndex}
            sceneMovement={d.sceneMovement}
            handleJumpToNextFastCross={playback.handleJumpToNextFastCross}
            toggleBeatAudioPreview={mutations.toggleBeatAudioPreview}
            audioPlayingUrl={s.audioPlayingUrl}
            stageViewMode={s.stageViewMode}
            setStageViewMode={s.setStageViewMode}
            stageProfileDraft={s.stageProfileDraft}
            handleSelectStagePreset={mutations.handleSelectStagePreset}
            canEdit={canEdit}
            handleStageDimensionChange={mutations.handleStageDimensionChange}
            activeVenueRig={d.activeVenueRig}
            handleSelectLightingRigPreset={mutations.handleSelectLightingRigPreset}
            setRigModalOpen={s.setRigModalOpen}
            canSaveVenueDefaults={canSaveVenueDefaults}
            venue={venue}
            hasVenueProfileChanges={d.hasVenueProfileChanges}
            handleSaveVenueDefaults={mutations.handleSaveVenueDefaults}
            isDemoMode={s.isDemoMode}
            savingVenueProfile={s.savingVenueProfile}
            updateCurrentData={updateCurrentData}
            stageConfig={d.stageConfig}
            showFiveFootGrid={s.showFiveFootGrid}
            setShowFiveFootGrid={s.setShowFiveFootGrid}
            addSetPiece={mutations.addSetPiece}
            onOpenSetTrackImport={() => setSetTrackModalOpen(true)}
            blockingFocusBanner={blockingFocusBanner}
            myHighlightedInScene={myHighlightedInScene}
            focusedStudentName={focusedStudentName}
            showTrafficHeatmap={s.showTrafficHeatmap}
            setShowTrafficHeatmap={s.setShowTrafficHeatmap}
            trafficAnalysis={d.trafficAnalysis}
            handleJumpToNextCollision={handleJumpToNextCollision}
          />

          <BlockingStageWorkspace
            readThroughOpen={s.readThroughOpen}
            setReadThroughOpen={s.setReadThroughOpen}
            stageViewMode={s.stageViewMode}
            setStageViewMode={s.setStageViewMode}
            initialViewMode={initialViewMode}
            initialBeatIndex={initialBeatIndex}
            stageConfig={d.stageConfig}
            stageArchitectureMeters={d.stageArchitectureMeters}
            activeStageLabel={d.activeStageLabel}
            showFiveFootGrid={s.showFiveFootGrid}
            showTrafficHeatmap={s.showTrafficHeatmap}
            trafficAnalysis={d.trafficAnalysis}
            safeBeatIndex={d.safeBeatIndex}
            interpolatedBeatFrame={d.interpolatedBeatFrame}
            currentBeat={d.currentBeat}
            activePlaybackBeat={choreo.activePlaybackBeat}
            activeVenueRig={d.activeVenueRig}
            normalizedSetPieces={d.normalizedSetPieces}
            stageActors={choreo.stageActors}
            selectedActorId={s.selectedActorId}
            selectedPieceId={s.selectedPieceId}
            canEdit={canEdit}
            isPlaying={s.isPlaying}
            isContinuousTimelineActive={d.isContinuousTimelineActive}
            choreoBeatRef={choreoBeatRef}
            effectiveChoreoPlaying={choreo.effectiveChoreoPlaying}
            activeBeatBpm={choreo.activeBeatBpm}
            choreoActiveCount={choreo.choreoActiveCount}
            selectedChoreoActorIds={choreo.selectedChoreoActorIds}
            setSelectedChoreoActorIds={choreo.setSelectedChoreoActorIds}
            isMuted={s.isMuted}
            setIsMuted={s.setIsMuted}
            activeMusicXmlSync={choreo.activeMusicXmlSync}
            beats={d.beats}
            pacingMode={s.pacingMode}
            sceneTimeline={d.sceneTimeline}
            isHoldingCue={s.isHoldingCue}
            playbackSpeed={s.playbackSpeed}
            setPlaybackSpeed={s.setPlaybackSpeed}
            timelineSample={d.timelineSample}
            clampedPlayheadSec={d.clampedPlayheadSec}
            setIsPlaying={s.setIsPlaying}
            stopAudio={playback.stopAudio}
            setIsHoldingCue={s.setIsHoldingCue}
            manualStopAtSecRef={manualStopAtSecRef}
            setIsScrubbingTimeline={s.setIsScrubbingTimeline}
            playheadRef={playheadRef}
            setPlayheadSec={s.setPlayheadSec}
            selectBeatAndSyncScript={playback.selectBeatAndSyncScript}
            sceneMovement={d.sceneMovement}
            jumpToBeat={playback.jumpToBeat}
            advanceManualCue={playback.advanceManualCue}
            resetPlayhead={playback.resetPlayhead}
            handleChangePacingMode={playback.handleChangePacingMode}
            handleSelectActor={mutations.handleSelectActor}
            handleSelectPiece={mutations.handleSelectPiece}
            handleClearStageSelection={mutations.handleClearStageSelection}
            handleMoveActor={mutations.handleMoveActor}
            handleRotateActor={mutations.handleRotateActor}
            handleMovePiece={mutations.handleMovePiece}
            handleMoveFixtureFocus={mutations.handleMoveFixtureFocus}
            handleActorDragEnd={mutations.handleActorDragEnd}
            handleActorRotateEnd={mutations.handleActorRotateEnd}
            handlePieceDragEnd={mutations.handlePieceDragEnd}
            handleFixtureFocusDragEnd={mutations.handleFixtureFocusDragEnd}
            handleDropActor={mutations.handleDropActor}
            handleTogglePlayPause={choreo.handleTogglePlayPause}
            handleToggleChoreoPlay={choreo.handleToggleChoreoPlay}
            handleToggleChoreoActorId={choreo.handleToggleChoreoActorId}
            handleApplyBulkChoreo={choreo.handleApplyBulkChoreo}
            updateCurrentBeat={mutations.updateCurrentBeat}
            musicXmlSync={d.currentData.musicXmlSync}
          />

          <BlockingCueScrubberStrip
            hasScriptLines={d.hasScriptLines}
            resolvedScriptBlocking={d.resolvedScriptBlocking}
            currentScriptLines={d.currentScriptLines}
            safeLineIndex={d.safeLineIndex}
            canEdit={canEdit}
            savingLineKeyframe={s.savingLineKeyframe}
            setIsPlaying={s.setIsPlaying}
            setIsScrubbingTimeline={s.setIsScrubbingTimeline}
            setActiveLineIndex={s.setActiveLineIndex}
            persistActiveLineKeyframe={scriptHandlers.persistActiveLineKeyframe}
            activeMics={d.activeMics}
            highlightedSet={s.highlightedSet}
          />

          <BlockingInlineInspectorBar
            canEdit={canEdit}
            selectedPiece={d.selectedPiece}
            selectedActor={d.selectedActor}
            selectedActorId={s.selectedActorId}
            highlightedSet={s.highlightedSet}
            effectiveMicAssignments={d.effectiveMicAssignments}
            activePositions={d.activePositions}
            hasScriptLines={d.hasScriptLines}
            updateSelectedPiece={mutations.updateSelectedPiece}
            deleteSelectedPiece={mutations.deleteSelectedPiece}
            removeActorFromBeat={mutations.removeActorFromBeat}
          />
        </div>

        <BlockingCueInspector
          panelOpen={s.panelOpen}
          panelTab={s.panelTab}
          setPanelTab={s.setPanelTab}
          canEdit={canEdit}
          onStageEntries={onStageEntries}
          activeCast={s.activeCast}
          castSearch={s.castSearch}
          setCastSearch={s.setCastSearch}
          filteredCast={d.filteredCast}
          activePositions={d.activePositions}
          highlightedSet={s.highlightedSet}
          effectiveMicAssignments={d.effectiveMicAssignments}
          setSelectedActorId={s.setSelectedActorId}
          setSelectedPieceId={s.setSelectedPieceId}
          placeActorOnStage={mutations.placeActorOnStage}
          handleMicChange={mutations.handleMicChange}
          removeActorFromBeat={mutations.removeActorFromBeat}
          currentBeat={d.currentBeat}
          updateCurrentBeat={mutations.updateCurrentBeat}
          activeBeatDurationEstimate={d.activeBeatDurationEstimate}
          sceneMovement={d.sceneMovement}
          safeBeatIndex={d.safeBeatIndex}
          activeWashColor={s.activeWashColor}
          setActiveWashColor={s.setActiveWashColor}
          applyWashToAllZones={mutations.applyWashToAllZones}
          toggleLightingZone={mutations.toggleLightingZone}
          audioFileInputRef={audioFileInputRef}
          handleAudioFileUpload={mutations.handleAudioFileUpload}
          uploadingAudio={s.uploadingAudio}
          toggleBeatAudioPreview={mutations.toggleBeatAudioPreview}
          audioPlayingUrl={s.audioPlayingUrl}
          stopAudio={playback.stopAudio}
          litZonesSummary={litZonesSummary}
        />
      </div>

      <BlockingBoardModals
        tenant={tenant}
        showSlug={showSlug}
        productionTitle={productionTitle}
        isDemoMode={s.isDemoMode}
        showMusicalCues={showMusicalCues}
        exportModalOpen={s.exportModalOpen}
        setExportModalOpen={s.setExportModalOpen}
        activeProductionTitle={s.activeProductionTitle}
        exportStats={demoAndExport.exportStats}
        handleDownloadCsv={demoAndExport.handleDownloadCsv}
        handleDownloadQLabScript={demoAndExport.handleDownloadQLabScript}
        aiModalOpen={s.aiModalOpen}
        setAiModalOpen={s.setAiModalOpen}
        canEdit={canEdit}
        currentScene={d.currentScene}
        aiModalTab={s.aiModalTab}
        setAiModalTab={s.setAiModalTab}
        activeCast={s.activeCast}
        currentData={d.currentData}
        aiPromptText={demoAndExport.aiPromptText}
        handleCopyPrompt={demoAndExport.handleCopyPrompt}
        copiedKey={s.copiedKey}
        beats={d.beats}
        handleCopyCurrentSceneJson={demoAndExport.handleCopyCurrentSceneJson}
        jsonImportText={s.jsonImportText}
        setJsonImportText={s.setJsonImportText}
        jsonValidation={demoAndExport.jsonValidation}
        applyingImport={s.applyingImport}
        handleApplyImportedJson={demoAndExport.handleApplyImportedJson}
        musicXmlModalOpen={s.musicXmlModalOpen}
        setMusicXmlModalOpen={s.setMusicXmlModalOpen}
        handleSaveMusicXmlSync={choreo.handleSaveMusicXmlSync}
        handleClearMusicXmlSync={choreo.handleClearMusicXmlSync}
        handleJumpToMusicTimestamp={choreo.handleJumpToMusicTimestamp}
        rigModalOpen={s.rigModalOpen}
        setRigModalOpen={s.setRigModalOpen}
        activeVenueRig={d.activeVenueRig}
        currentBeat={d.currentBeat}
        safeBeatIndex={d.safeBeatIndex}
        handleUpdateVenueRig={mutations.handleUpdateVenueRig}
        handleSelectLightingRigPreset={mutations.handleSelectLightingRigPreset}
        handleUpsertFixtureOverride={mutations.handleUpsertFixtureOverride}
        handleClearFixtureOverride={mutations.handleClearFixtureOverride}
        setTrackModalOpen={setTrackModalOpen}
        setSetTrackModalOpen={setSetTrackModalOpen}
        handleApplySetTrack={handleApplySetTrack}
      />
    </div>
  );
}
