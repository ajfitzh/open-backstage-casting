"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Layers, Lock } from "lucide-react";
import { hapticLight } from "@/app/lib/haptics";
import {
  LIGHTING_WASH_PRESETS,
  STAGE_ZONE_KEYS,
  buildAiBlockingPrompt,
  buildQLabAppleScript,
  buildTechCueSheetCsv,
  formatLitZonesSummary,
  getActiveMicsForPositions,
  parseAndValidateBlockingJson,
  serializeSceneBlockingJson,
} from "@/app/lib/blocking-export";
import {
  bulkImportSceneScript,
  deleteScriptLine,
  saveLineBlocking,
  saveSceneBlockingAction,
  saveVenueStageProfileAction,
  upsertScriptLine,
} from "@/app/actions/blocking";
import {
  blockingStateToPositions,
  positionsToBlockingState,
  resolveBlockingAtLine,
} from "@/app/lib/blocking-script";
import {
  type MusicXmlSyncState,
  applyMusicXmlTimingsToBeats,
  resolveMusicXmlAssetIdFromSync,
  resolveMusicXmlPlaybackOffsetSec,
} from "@/app/lib/musicxml-sync";
import {
  WebAudioMidiPlayer,
  parseMusicXmlToMidiScore,
} from "@/app/lib/midi-player";
import { analyzeTrafficFlow } from "@/app/lib/traffic-flow";
import dynamic from "next/dynamic";
import BlockingStage2D from "./BlockingStage2D";
import BlockingTeleprompterPanel from "./BlockingTeleprompterPanel";
import BlockingChoreoPanel from "./BlockingChoreoPanel";
import MusicXmlSyncModal from "./MusicXmlSyncModal";
import RigCustomizerModal from "./RigCustomizerModal";
import {
  assignChoreoToActorGroup,
  clampChoreoBpm,
  getMusicalCountNumber,
  type ChoreoDirection,
  type ChoreoMoveId,
  type ChoreoRippleOffset,
} from "@/app/lib/choreo-motion-helpers";
import {
  BlockingCueInspector,
  BlockingInlineInspectorBar,
  useBlockingStageMutations,
} from "./BlockingCueInspector";
import {
  BlockingExportModal,
  useBlockingDemoAndExport,
} from "./BlockingExportModal";
import {
  BlockingCueScrubberStrip,
  BlockingMobileViewTabs,
  BlockingScriptDrawer,
  useBlockingScriptHandlers,
} from "./BlockingScriptDrawer";
import {
  BlockingCanvasSubToolbar,
  BlockingTopToolbar,
  BlockingTransportBar,
  useBlockingPlayback,
} from "./BlockingToolbarAndTransport";
import {
  createSheStoopsDemoFixture,
  THREE_JOLLY_PIGEONS_MUSICXML,
  type BlockingDemoFixture,
} from "./demo-she-stoops";
import type {
  ActorMovementMetric,
  AiModalTab,
  BlockingBeat,
  BlockingBoardClientProps,
  BlockingCastMember,
  BlockingSetPiece,
  CopiedKey,
  FixtureCueOverride,
  MobileBlockingView,
  NormalizedStageCoord,
  PiecePreset,
  PlaybackPacingMode,
  PlaybackSpeed,
  PresignedUploadResponse,
  SaveToastState,
  SceneBlockingData,
  SceneScriptLineDto,
  ScriptLineBlockingState,
  ScriptLineDraftInput,
  ShowMusicalCueOption,
  SidePanelTab,
  StagePercentPosition,
  StageViewMode,
  StageZoneKey,
  VenueLightingRig,
  VenueStageProfile,
} from "./blocking-types";
import {
  DEFAULT_STAGE_CONFIG,
  DEFAULT_STAGE_PRESET_ID,
  areVenueStageProfilesEqual,
  buildSceneTimeline,
  buildStageActorMarkers,
  clamp,
  computeDefaultActorPlacement,
  computeDefaultSetPiecePlacement,
  computeExportStats,
  countScriptKeyframes,
  ensureInitialBeat,
  evaluateSceneMovementMetrics,
  filterCastMembers,
  getActorColor,
  getLightingRigPresetById,
  getNextBeatStartTime,
  getPrevBeatStartTime,
  getStagePresetById,
  interpolateBlockingFrame,
  mergeInitialMicAssignments,
  normalizeAngleDeg,
  normalizedToPercent,
  resolveBeatDurationSec,
  resolveVenueStageProfile,
  roundToTenth,
  sampleTimelineAtTime,
  setPieceToNormalized,
  slugifyFilename,
  stagePresetToVenueProfile,
  venueStageProfileToArchitectureMeters,
} from "./blocking-math";

const BlockingStage3D = dynamic(() => import("./BlockingStage3D"), {
  ssr: false,
  loading: () => (
    <div className="relative w-full min-h-[58vh] h-[58vh] md:h-auto md:aspect-[100/65] md:min-h-[320px] bg-zinc-950 border border-zinc-800 rounded-2xl flex items-center justify-center text-xs text-zinc-400 shadow-xl">
      Loading 3D Stage...
    </div>
  ),
});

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
  const initialVenueProfile = useMemo(
    () => resolveVenueStageProfile(venue),
    [venue]
  );

  const [demoFixture, setDemoFixture] = useState<BlockingDemoFixture | null>(null);
  const isDemoMode = demoFixture !== null;
  const activeScenes = demoFixture ? demoFixture.scenes : initialScenes;
  const activeCast = demoFixture ? demoFixture.cast : cast;
  const activeProductionTitle = demoFixture
    ? demoFixture.productionTitle
    : productionTitle;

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

  const highlightedSet = useMemo(
    () =>
      isDemoMode
        ? new Set<string>()
        : new Set(highlightedPersonIds.map((id) => String(id))),
    [isDemoMode, highlightedPersonIds]
  );

  const castById = useMemo(() => {
    const map = new Map<string, BlockingCastMember>();
    for (const member of activeCast) {
      map.set(String(member.personId), member);
    }
    return map;
  }, [activeCast]);

  // Merge any existing mic assignments across scenes so the mic plot is shared seamlessly
  const [sharedMicAssignments, setSharedMicAssignments] = useState<
    Record<string, number>
  >(() => mergeInitialMicAssignments(initialScenes));

  const [sceneDataMap, setSceneDataMap] = useState<Record<number, SceneBlockingData>>(
    () => {
      const map: Record<number, SceneBlockingData> = {};
      for (const scene of initialScenes) {
        map[scene.id] = ensureInitialBeat(scene.blockingData);
      }
      return map;
    }
  );

  const [scriptLinesMap, setScriptLinesMap] = useState<
    Record<number, SceneScriptLineDto[]>
  >(() => {
    const map: Record<number, SceneScriptLineDto[]> = {};
    for (const scene of initialScenes) {
      map[scene.id] = scene.scriptLines ?? [];
    }
    return map;
  });

  const resolvedInitialSceneId =
    initialSceneId !== null && initialScenes.some((s) => s.id === initialSceneId)
      ? initialSceneId
      : initialScenes[0]?.id ?? null;

  const [selectedSceneId, setSelectedSceneId] = useState<number | null>(
    resolvedInitialSceneId
  );
  const [beatIndex, setBeatIndex] = useState(Math.max(0, initialBeatIndex));
  const [playheadSec, setPlayheadSec] = useState(Math.max(0, initialPlayheadSec));
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);
  const [pacingMode, setPacingMode] = useState<PlaybackPacingMode>("auto");
  const [isHoldingCue, setIsHoldingCue] = useState(false);
  const [manualCueRunId, setManualCueRunId] = useState(0);
  const [readThroughOpen, setReadThroughOpen] = useState(false);
  const [isScrubbingTimeline, setIsScrubbingTimeline] = useState(false);
  const [warningCursorIndex, setWarningCursorIndex] = useState(0);
  const [stageViewMode, setStageViewMode] = useState<StageViewMode>(initialViewMode);
  const [savedVenueProfile, setSavedVenueProfile] =
    useState<VenueStageProfile | null>(() => venue?.stageProfile ?? null);
  const [stageProfileDraft, setStageProfileDraft] = useState<
    Omit<VenueStageProfile, "defaultLightingRig">
  >(() => ({
    stagePresetId: initialVenueProfile.stagePresetId,
    widthFeet: initialVenueProfile.widthFeet,
    depthFeet: initialVenueProfile.depthFeet,
    apronFeet: initialVenueProfile.apronFeet,
    wingWidthFeet: initialVenueProfile.wingWidthFeet,
    prosceniumHeightFeet: initialVenueProfile.prosceniumHeightFeet,
    deckElevationFeet: initialVenueProfile.deckElevationFeet,
  }));
  const [venueDefaultRig, setVenueDefaultRig] = useState<VenueLightingRig>(
    () => initialVenueProfile.defaultLightingRig
  );
  const [savingVenueProfile, setSavingVenueProfile] = useState(false);
  const [rigModalOpen, setRigModalOpen] = useState(false);
  const [showFiveFootGrid, setShowFiveFootGrid] = useState(false);
  const [showTrafficHeatmap, setShowTrafficHeatmap] = useState(false);
  const [collisionCursorIndex, setCollisionCursorIndex] = useState(0);
  const [activeLineIndex, setActiveLineIndex] = useState(
    Math.max(0, initialActiveLineIndex)
  );
  const [mobileView, setMobileView] = useState<MobileBlockingView>("stage");
  const [pasteScriptModalOpen, setPasteScriptModalOpen] = useState(false);
  const [importingScript, setImportingScript] = useState(false);
  const [savingLineKeyframe, setSavingLineKeyframe] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [audioPlayingUrl, setAudioPlayingUrl] = useState<string | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [activeWashColor, setActiveWashColor] = useState<string>(
    LIGHTING_WASH_PRESETS[0].color
  );
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [musicXmlModalOpen, setMusicXmlModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiModalTab, setAiModalTab] = useState<AiModalTab>("prompt");
  const [jsonImportText, setJsonImportText] = useState("");
  const [copiedKey, setCopiedKey] = useState<CopiedKey>(null);
  const [applyingImport, setApplyingImport] = useState(false);

  const [dirtySceneIds, setDirtySceneIds] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [saveToast, setSaveToast] = useState<SaveToastState | null>(null);

  const [selectedActorId, setSelectedActorId] = useState<string | null>(null);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);

  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<SidePanelTab>(canEdit ? "cast" : "notes");
  const [castSearch, setCastSearch] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const nextIdRef = useRef(1);
  const scriptDragDirtyRef = useRef<ScriptLineBlockingState | null>(null);
  const playheadRef = useRef(Math.max(0, initialPlayheadSec));
  const manualStopAtSecRef = useRef<number | null>(null);

  const currentScene = useMemo(
    () => activeScenes.find((s) => s.id === selectedSceneId) ?? null,
    [activeScenes, selectedSceneId]
  );

  const currentData: SceneBlockingData | null = useMemo(() => {
    if (selectedSceneId === null) return null;
    return sceneDataMap[selectedSceneId] ?? null;
  }, [sceneDataMap, selectedSceneId]);

  const beats = useMemo(() => currentData?.beats ?? [], [currentData]);
  const safeBeatIndex = beats.length > 0 ? clamp(beatIndex, 0, beats.length - 1) : 0;
  const currentBeat: BlockingBeat | null = beats[safeBeatIndex] ?? null;
  const prevBeat: BlockingBeat | null =
    safeBeatIndex > 0 ? beats[safeBeatIndex - 1] ?? null : null;

  const rawStageConfig = currentData?.stageConfig ?? DEFAULT_STAGE_CONFIG;
  const stageConfig = useMemo(
    () => ({
      ...rawStageConfig,
      widthFt: stageProfileDraft.widthFeet,
      depthFt: stageProfileDraft.depthFeet,
    }),
    [rawStageConfig, stageProfileDraft.widthFeet, stageProfileDraft.depthFeet]
  );

  const sceneMovement = useMemo(
    () => evaluateSceneMovementMetrics(beats, stageConfig, castById),
    [beats, stageConfig, castById]
  );
  const sceneTimeline = sceneMovement.timeline;
  const clampedPlayheadSec = clamp(playheadSec, 0, sceneTimeline.totalDurationSec);

  const timelineSample = useMemo(
    () => sampleTimelineAtTime(sceneTimeline, clampedPlayheadSec),
    [sceneTimeline, clampedPlayheadSec]
  );

  const isContinuousTimelineActive =
    beats.length > 1 &&
    (isPlaying ||
      isScrubbingTimeline ||
      (timelineSample.progress > 0.001 &&
        timelineSample.beatIndex !== timelineSample.nextBeatIndex));

  const interpolatedBeatFrame = useMemo(() => {
    if (!isContinuousTimelineActive || beats.length <= 1) return null;
    return interpolateBlockingFrame(
      beats[timelineSample.beatIndex] ?? null,
      beats[timelineSample.nextBeatIndex] ?? null,
      timelineSample.progress
    );
  }, [isContinuousTimelineActive, beats, timelineSample]);

  const activeBeatDurationEstimate = useMemo(
    () =>
      resolveBeatDurationSec(
        currentBeat
          ? {
              durationSec: null,
              cueLine: currentBeat.cueLine,
              notes: currentBeat.notes,
            }
          : null
      ),
    [currentBeat]
  );

  const currentScriptLines = useMemo(() => {
    if (selectedSceneId === null) return [];
    return scriptLinesMap[selectedSceneId] ?? [];
  }, [scriptLinesMap, selectedSceneId]);

  const hasScriptLines = currentScriptLines.length > 0;
  const safeLineIndex = hasScriptLines
    ? clamp(activeLineIndex, 0, currentScriptLines.length - 1)
    : 0;
  const activeScriptLine = hasScriptLines
    ? currentScriptLines[safeLineIndex] ?? null
    : null;

  const defaultSceneBlockingState = useMemo(() => {
    if (!currentBeat || Object.keys(currentBeat.positions).length === 0) {
      return null;
    }
    return positionsToBlockingState(
      currentBeat.positions,
      castById,
      getActorColor
    );
  }, [currentBeat, castById]);

  const resolvedScriptBlocking = useMemo(() => {
    if (!hasScriptLines) return null;
    return resolveBlockingAtLine(
      currentScriptLines,
      safeLineIndex,
      defaultSceneBlockingState
    );
  }, [hasScriptLines, currentScriptLines, safeLineIndex, defaultSceneBlockingState]);

  const activePositions = useMemo(() => {
    if (hasScriptLines && resolvedScriptBlocking) {
      return blockingStateToPositions(resolvedScriptBlocking.blockingState);
    }
    return currentBeat?.positions ?? {};
  }, [hasScriptLines, resolvedScriptBlocking, currentBeat]);

  const displayPositions = useMemo(
    () => (interpolatedBeatFrame ? interpolatedBeatFrame.positions : activePositions),
    [interpolatedBeatFrame, activePositions]
  );

  const previousPositions = useMemo(() => {
    if (hasScriptLines && resolvedScriptBlocking) {
      if (!resolvedScriptBlocking.isKeyframeOnThisLine) return null;
      return resolvedScriptBlocking.previousBlockingState
        ? blockingStateToPositions(resolvedScriptBlocking.previousBlockingState)
        : null;
    }
    return prevBeat?.positions ?? null;
  }, [hasScriptLines, resolvedScriptBlocking, prevBeat]);

  const activeStagePreset = useMemo(
    () => getStagePresetById(stageProfileDraft.stagePresetId),
    [stageProfileDraft.stagePresetId]
  );

  const stageArchitectureMeters = useMemo(
    () => venueStageProfileToArchitectureMeters(stageProfileDraft),
    [stageProfileDraft]
  );

  const activeStageLabel = useMemo(() => {
    const presetBaseName = activeStagePreset.label.split(" (")[0] ?? activeStagePreset.label;
    const isExactPreset =
      Math.abs(stageProfileDraft.widthFeet - activeStagePreset.widthFt) < 0.05 &&
      Math.abs(stageProfileDraft.depthFeet - activeStagePreset.depthFt) < 0.05;
    return isExactPreset
      ? activeStagePreset.label
      : `${presetBaseName} (${stageProfileDraft.widthFeet}' × ${stageProfileDraft.depthFeet}')`;
  }, [activeStagePreset, stageProfileDraft.widthFeet, stageProfileDraft.depthFeet]);

  const activeVenueRig = useMemo<VenueLightingRig>(
    () => currentData?.rigConfig ?? venueDefaultRig,
    [currentData?.rigConfig, venueDefaultRig]
  );

  const baselineVenueProfile = useMemo<VenueStageProfile>(
    () => savedVenueProfile ?? initialVenueProfile,
    [savedVenueProfile, initialVenueProfile]
  );

  const currentVenueStageProfile = useMemo<VenueStageProfile>(
    () => ({
      ...stageProfileDraft,
      defaultLightingRig: activeVenueRig,
    }),
    [stageProfileDraft, activeVenueRig]
  );

  const hasVenueProfileChanges = useMemo(
    () => !areVenueStageProfilesEqual(currentVenueStageProfile, baselineVenueProfile),
    [currentVenueStageProfile, baselineVenueProfile]
  );

  const effectiveMicAssignments = useMemo(
    () => ({
      ...sharedMicAssignments,
      ...(currentData?.micAssignments || {}),
    }),
    [sharedMicAssignments, currentData]
  );

  const activeMics = useMemo(
    () =>
      getActiveMicsForPositions(
        displayPositions,
        effectiveMicAssignments,
        castById
      ),
    [
      displayPositions,
      effectiveMicAssignments,
      castById,
    ]
  );

  const isDirty = selectedSceneId !== null && Boolean(dirtySceneIds[selectedSceneId]);

  const {
    stopAudio,
    selectBeatAndSyncScript,
    resetPlayhead,
    jumpToBeat,
    togglePlayPause,
    advanceManualCue,
    handleChangePacingMode,
    handleJumpToNextFastCross,
  } = useBlockingPlayback({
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
  });

  const updateCurrentData = useCallback(
    (updater: (prev: SceneBlockingData) => SceneBlockingData) => {
      if (!canEdit || selectedSceneId === null) return;
      setSceneDataMap((prevMap) => {
        const existing = prevMap[selectedSceneId];
        if (!existing) return prevMap;
        return {
          ...prevMap,
          [selectedSceneId]: updater(existing),
        };
      });
      if (!isDemoMode) {
        setDirtySceneIds((prev) => ({ ...prev, [selectedSceneId]: true }));
      }
    },
    [canEdit, isDemoMode, selectedSceneId]
  );

  const handleSave = useCallback(async () => {
    if (!canEdit || selectedSceneId === null || !currentData || saving) return;
    if (isDemoMode) {
      setSaveToast({
        type: "success",
        text: "Demo mode is in-memory only — database was not modified",
      });
      return;
    }
    setSaving(true);
    setSaveToast(null);
    const payload: SceneBlockingData = {
      ...currentData,
      micAssignments: effectiveMicAssignments,
    };
    const result = await saveSceneBlockingAction(
      tenant,
      productionId,
      selectedSceneId,
      payload
    );
    setSaving(false);

    if (result.ok) {
      if (result.blockingData) {
        setSceneDataMap((prev) => ({
          ...prev,
          [selectedSceneId]: ensureInitialBeat(result.blockingData!),
        }));
      }
      setDirtySceneIds((prev) => ({ ...prev, [selectedSceneId]: false }));
      setSaveToast({ type: "success", text: "Blocking saved" });
    } else {
      setSaveToast({ type: "error", text: result.error || "Save failed" });
    }
  }, [
    canEdit,
    isDemoMode,
    selectedSceneId,
    currentData,
    effectiveMicAssignments,
    saving,
    tenant,
    productionId,
  ]);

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
    setIsPlaying(false);
    stopAudio();
    setSelectedSceneId(nextSceneId);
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
    scriptDragDirtyRef.current = null;
  };



  const {
    handleLoadSheStoopsDemo,
    handleExitDemo,
    exportStats,
    handleDownloadCsv,
    handleDownloadQLabScript,
    aiPromptText,
    jsonValidation,
    handleCopyPrompt,
    handleCopyCurrentSceneJson,
    handleApplyImportedJson,
  } = useBlockingDemoAndExport({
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
  });

  const {
    persistActiveLineKeyframe,
    handleImportScript,
    handleAddScriptLine,
    handleUpdateScriptLine,
    handleDeleteScriptLine,
  } = useBlockingScriptHandlers({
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
  });

  const {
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
  } = useBlockingStageMutations({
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
  });


  const filteredCast = useMemo(
    () => filterCastMembers(activeCast, castSearch),
    [activeCast, castSearch]
  );

  const selectedPiece = useMemo(
    () => currentData?.setPieces.find((p) => p.id === selectedPieceId) ?? null,
    [currentData, selectedPieceId]
  );

  const selectedActor = useMemo(
    () => (selectedActorId ? castById.get(selectedActorId) ?? null : null),
    [selectedActorId, castById]
  );

  const normalizedSetPieces = useMemo(
    () => (currentData?.setPieces ?? []).map(setPieceToNormalized),
    [currentData]
  );

  const actorOpacities = useMemo(() => {
    if (!interpolatedBeatFrame) return null;
    const map: Record<string, number> = {};
    for (const [personId, pose] of Object.entries(interpolatedBeatFrame.actors)) {
      map[personId] = pose.opacity;
    }
    return map;
  }, [interpolatedBeatFrame]);

  const activeActorMovements = useMemo<Record<string, ActorMovementMetric>>(() => {
    if (isContinuousTimelineActive) {
      return sceneMovement.outgoingByBeat[timelineSample.beatIndex] ?? {};
    }
    const incoming = sceneMovement.incomingByBeat[safeBeatIndex] ?? {};
    const outgoing = sceneMovement.outgoingByBeat[safeBeatIndex] ?? {};
    const merged: Record<string, ActorMovementMetric> = { ...incoming };
    const tierRank: Record<ActorMovementMetric["paceTier"], number> = {
      stationary: 0,
      normal: 1,
      brisk: 2,
      sprint: 3,
    };
    for (const [personId, outMetric] of Object.entries(outgoing)) {
      const existing = merged[personId];
      if (!existing || tierRank[outMetric.paceTier] > tierRank[existing.paceTier]) {
        merged[personId] = outMetric;
      }
    }
    return merged;
  }, [
    isContinuousTimelineActive,
    sceneMovement.outgoingByBeat,
    sceneMovement.incomingByBeat,
    timelineSample.beatIndex,
    safeBeatIndex,
  ]);

  // Milestone D4: Procedural Ensemble Choreography, BPM Clock & Synced MusicXML Audio
  const [choreoIsPlaying, setChoreoIsPlaying] = useState(false);
  const [choreoActiveCount, setChoreoActiveCount] = useState<1 | 2 | 3 | 4>(1);
  const [selectedChoreoActorIds, setSelectedChoreoActorIds] = useState<string[]>([]);
  const choreoBeatRef = useRef<number>(0);
  const activePlaybackBeat = isContinuousTimelineActive
    ? (beats[timelineSample.beatIndex] ?? currentBeat)
    : currentBeat;
  const activeBeatBpm = clampChoreoBpm(activePlaybackBeat?.bpm);
  const effectiveChoreoPlaying = choreoIsPlaying || isPlaying;

  // Synced Web Audio MusicXML player (pre-loaded whenever the active scene has a MusicXML sync)
  const midiPlayerRef = useRef<WebAudioMidiPlayer | null>(null);
  const [loadedMusicScoreKey, setLoadedMusicScoreKey] = useState<string | null>(null);
  const activeMusicXmlSync = currentData?.musicXmlSync ?? null;
  const activeMusicAssetId = useMemo(
    () => resolveMusicXmlAssetIdFromSync(activeMusicXmlSync, showMusicalCues),
    [activeMusicXmlSync, showMusicalCues]
  );
  const expectedMusicScoreKey =
    activeMusicXmlSync && activeMusicAssetId
      ? `${isDemoMode ? "demo" : tenant}:${showSlug || productionId}:${activeMusicAssetId}`
      : null;
  const activeMusicScoreReady =
    expectedMusicScoreKey !== null && loadedMusicScoreKey === expectedMusicScoreKey;

  // Dispose WebAudioMidiPlayer cleanly on unmount
  useEffect(() => {
    return () => {
      midiPlayerRef.current?.dispose();
      midiPlayerRef.current = null;
    };
  }, []);

  // Pre-load & parse the active scene's MusicXML score so audio starts instantly on Play
  useEffect(() => {
    if (!activeMusicXmlSync || !activeMusicAssetId || !expectedMusicScoreKey) {
      midiPlayerRef.current?.stop();
      return;
    }

    let cancelled = false;

    const loadXmlIntoPlayer = (xmlText: string) => {
      if (cancelled) return;
      const parsedScore = parseMusicXmlToMidiScore(xmlText);
      if (parsedScore.notes.length === 0) return;
      if (!midiPlayerRef.current) {
        midiPlayerRef.current = new WebAudioMidiPlayer();
      }
      midiPlayerRef.current.load(parsedScore, false);
      setLoadedMusicScoreKey(expectedMusicScoreKey);
    };

    // Fast path: inline XML (demo fixture or pre-attached cue)
    const inlineCue = showMusicalCues.find(
      (c) => c.assetId === activeMusicAssetId && c.inlineXml
    );
    const inlineXml =
      inlineCue?.inlineXml ??
      (isDemoMode && activeMusicAssetId === "three-jolly-pigeons"
        ? THREE_JOLLY_PIGEONS_MUSICXML
        : null);

    if (inlineXml) {
      void Promise.resolve(inlineXml).then((xmlText) => loadXmlIntoPlayer(xmlText));
      return () => {
        cancelled = true;
        midiPlayerRef.current?.pause();
      };
    }

    if (!showSlug) {
      return () => {
        cancelled = true;
      };
    }

    const url = `/api/shows/${encodeURIComponent(showSlug)}/music/${encodeURIComponent(
      activeMusicAssetId
    )}?tenant=${encodeURIComponent(tenant)}`;

    fetch(url, { credentials: "same-origin" })
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((xmlText) => loadXmlIntoPlayer(xmlText))
      .catch(() => {
        // Non-fatal: blocking playback still works silently if score fetch fails
      });

    return () => {
      cancelled = true;
      midiPlayerRef.current?.pause();
    };
  }, [
    activeMusicXmlSync,
    activeMusicAssetId,
    expectedMusicScoreKey,
    isDemoMode,
    tenant,
    showSlug,
    showMusicalCues,
  ]);

  // Synchronously unlock Web Audio on Spacebar shortcuts as well as button clicks
  useEffect(() => {
    const unlockOnSpace = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        if (!midiPlayerRef.current) {
          midiPlayerRef.current = new WebAudioMidiPlayer();
        }
        midiPlayerRef.current.unlock();
      }
    };
    window.addEventListener("keydown", unlockOnSpace, true);
    return () => window.removeEventListener("keydown", unlockOnSpace, true);
  }, []);

  const handleTogglePlayPause = useCallback(() => {
    if (!midiPlayerRef.current) {
      midiPlayerRef.current = new WebAudioMidiPlayer();
    }
    midiPlayerRef.current.unlock();
    togglePlayPause();
  }, [togglePlayPause]);

  const handleToggleChoreoPlay = useCallback(() => {
    if (!midiPlayerRef.current) {
      midiPlayerRef.current = new WebAudioMidiPlayer();
    }
    midiPlayerRef.current.unlock();
    if (isPlaying) {
      togglePlayPause();
      setChoreoIsPlaying(false);
      return;
    }
    setChoreoIsPlaying((prev) => !prev);
  }, [isPlaying, togglePlayPause]);

  // Keep WebAudioMidiPlayer locked to timeline playhead / Play BPM + mute + speed
  useEffect(() => {
    const player = midiPlayerRef.current;
    if (!player || !activeMusicScoreReady || !activeMusicXmlSync) return;

    const beatHasDirectAudio = Boolean(activePlaybackBeat?.audioUrl?.trim());
    const shouldPlayMusic =
      effectiveChoreoPlaying && !isMuted && !isScrubbingTimeline && !beatHasDirectAudio;

    if (!shouldPlayMusic) {
      if (player.getIsPlaying()) {
        player.pause();
      }
      return;
    }

    const targetRate = isPlaying ? playbackSpeed : 1;
    player.setPlaybackRate(targetRate);

    const referenceSec = isPlaying
      ? clampedPlayheadSec
      : (sceneTimeline.beats[safeBeatIndex]?.startTimeSec ?? clampedPlayheadSec);

    const scoreOffsetSec = resolveMusicXmlPlaybackOffsetSec(
      sceneTimeline.beats,
      activeMusicXmlSync,
      referenceSec
    );

    if (scoreOffsetSec === null) {
      if (player.getIsPlaying()) {
        player.pause();
      }
      return;
    }

    if (!player.getIsPlaying()) {
      void player.play(scoreOffsetSec);
    } else if (isPlaying && Math.abs(player.getPositionSec() - scoreOffsetSec) > 0.38) {
      player.seek(scoreOffsetSec);
    }
  }, [
    activeMusicScoreReady,
    activeMusicXmlSync,
    effectiveChoreoPlaying,
    isPlaying,
    isMuted,
    isScrubbingTimeline,
    playbackSpeed,
    clampedPlayheadSec,
    safeBeatIndex,
    sceneTimeline.beats,
    activePlaybackBeat?.audioUrl,
  ]);

  useEffect(() => {
    if (!effectiveChoreoPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let lastCount: 1 | 2 | 3 | 4 = getMusicalCountNumber(choreoBeatRef.current);
    const speedMultiplier = isPlaying ? playbackSpeed : 1;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      choreoBeatRef.current += dtSec * ((activeBeatBpm * speedMultiplier) / 60);
      const nextCount = getMusicalCountNumber(choreoBeatRef.current);
      if (nextCount !== lastCount) {
        lastCount = nextCount;
        setChoreoActiveCount(nextCount);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [effectiveChoreoPlaying, activeBeatBpm, isPlaying, playbackSpeed]);

  const handleToggleChoreoActorId = useCallback((personId: string) => {
    setSelectedChoreoActorIds((prev) =>
      prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId]
    );
  }, []);

  const handleApplyBulkChoreo = useCallback(
    (options: {
      move: ChoreoMoveId;
      direction: ChoreoDirection;
      rippleStep: ChoreoRippleOffset;
    }) => {
      if (!currentBeat || selectedChoreoActorIds.length === 0) return;
      const nextPositions = assignChoreoToActorGroup(
        currentBeat.positions,
        selectedChoreoActorIds,
        options
      );
      updateCurrentBeat({ positions: nextPositions });
    },
    [currentBeat, selectedChoreoActorIds, updateCurrentBeat]
  );

  const stageActors = useMemo(() => {
    const markers = buildStageActorMarkers({
      activePositions: displayPositions,
      previousPositions: isContinuousTimelineActive ? null : previousPositions,
      castById,
      effectiveMicAssignments,
      highlightedSet,
      selectedActorId,
      canEdit,
      facingAngles: interpolatedBeatFrame?.facingAngles ?? null,
      actorOpacities,
      actorMovements: activeActorMovements,
    });
    const beatPositions = activePlaybackBeat?.positions;
    if (!beatPositions) return markers;
    return markers.map((marker) => {
      const pos = beatPositions[marker.personId];
      if (!pos) return marker;
      return {
        ...marker,
        choreoMove: pos.choreoMove,
        choreoDirection: pos.choreoDirection,
        choreoRippleOffset: pos.choreoRippleOffset,
      };
    });
  }, [
    displayPositions,
    isContinuousTimelineActive,
    previousPositions,
    castById,
    effectiveMicAssignments,
    highlightedSet,
    selectedActorId,
    canEdit,
    interpolatedBeatFrame,
    actorOpacities,
    activeActorMovements,
    activePlaybackBeat?.positions,
  ]);

  const handleSaveMusicXmlSync = useCallback(
    (nextSync: MusicXmlSyncState, syncBeatDurations: boolean) => {
      const syncedBpm = clampChoreoBpm(nextSync.defaultTempoBpm);
      const mappedBeatIds = new Set(nextSync.mappings.map((m) => m.beatId));
      updateCurrentData((prev) => {
        const timedBeats = syncBeatDurations
          ? applyMusicXmlTimingsToBeats(prev.beats, nextSync, nextSync.mappings)
          : prev.beats;
        const beatsWithBpm = timedBeats.map((beat) =>
          mappedBeatIds.has(beat.id) ? { ...beat, bpm: syncedBpm } : beat
        );
        return {
          ...prev,
          musicXmlSync: nextSync,
          beats: beatsWithBpm,
        };
      });
      setSaveToast({
        type: "success",
        text: syncBeatDurations
          ? `Synced ${nextSync.measures.length} measures (${syncedBpm} BPM) and beat durations from ${nextSync.title}.`
          : `Saved MusicXML measure mappings (${syncedBpm} BPM) for ${nextSync.title}.`,
      });
    },
    [updateCurrentData]
  );

  const handleClearMusicXmlSync = useCallback(() => {
    updateCurrentData((prev) => {
      const next = { ...prev };
      delete next.musicXmlSync;
      return next;
    });
    setSaveToast({
      type: "success",
      text: "Cleared MusicXML score sync for this scene.",
    });
  }, [updateCurrentData]);

  const handleJumpToMusicTimestamp = useCallback(
    (timeSec: number) => {
      const clamped = clamp(timeSec, 0, Math.max(0, sceneTimeline.totalDurationSec));
      setIsPlaying(false);
      stopAudio();
      setIsHoldingCue(false);
      manualStopAtSecRef.current = null;
      setIsScrubbingTimeline(true);
      playheadRef.current = clamped;
      setPlayheadSec(clamped);
      const sample = sampleTimelineAtTime(sceneTimeline, clamped);
      selectBeatAndSyncScript(sample.beatIndex);
    },
    [
      sceneTimeline,
      stopAudio,
      setIsPlaying,
      setIsHoldingCue,
      manualStopAtSecRef,
      setIsScrubbingTimeline,
      playheadRef,
      setPlayheadSec,
      selectBeatAndSyncScript,
    ]
  );

  const trafficAnalysis = useMemo(() => {
    const actorNames: Record<string, string> = {};
    for (const member of activeCast) {
      actorNames[String(member.personId)] = member.roleName
        ? `${member.roleName} (${member.name})`
        : member.name;
    }
    return analyzeTrafficFlow(beats, stageArchitectureMeters, { actorNames });
  }, [beats, stageArchitectureMeters, activeCast]);

  const handleJumpToNextCollision = useCallback(() => {
    if (trafficAnalysis.collisions.length === 0) return;
    const idx = collisionCursorIndex % trafficAnalysis.collisions.length;
    const target = trafficAnalysis.collisions[idx];
    setCollisionCursorIndex((prev) => (prev + 1) % trafficAnalysis.collisions.length);
    setShowTrafficHeatmap(true);
    jumpToBeat(target.fromBeatIndex);
  }, [trafficAnalysis.collisions, collisionCursorIndex, jumpToBeat]);

  if (activeScenes.length === 0 || !currentData || !currentScene || !currentBeat) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
          {canEdit ? <Layers className="w-7 h-7" /> : <Lock className="w-7 h-7" />}
        </div>
        <h1 className="text-xl font-bold text-white mb-2">
          {canEdit ? "No Scenes Found for Blocking" : "No Shared Blocking Diagrams Yet"}
        </h1>
        <p className="text-sm text-zinc-400 max-w-md mx-auto">
          {canEdit
            ? `Add scenes to ${activeProductionTitle} in the Show Hub before plotting blocking beats.`
            : `The creative team for ${activeProductionTitle} hasn't shared any blocking diagrams with the cast yet. Check back after rehearsal!`}
        </p>
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={handleLoadSheStoopsDemo}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-400/40 transition"
          >
            <BookOpen className="w-4 h-4 text-indigo-300" />
            Load Demo: She Stoops to Conquer
          </button>
        </div>
      </div>
    );
  }

  const onStageEntries = Object.entries(displayPositions);
  const myHighlightedInScene = onStageEntries.some(([pid]) =>
    highlightedSet.has(pid)
  );
  const litZonesSummary = formatLitZonesSummary(currentBeat.lightingZones);
  const scriptKeyframeCount = countScriptKeyframes(currentScriptLines);

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)] max-w-[100vw] overflow-x-hidden bg-zinc-950 text-zinc-100 pb-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:pb-4">
      {/* Hidden shared audio player for Virtual Tech Demo */}
      <audio
        ref={audioRef}
        muted={isMuted}
        onEnded={() => setAudioPlayingUrl(null)}
        onPause={() => setAudioPlayingUrl(null)}
        className="hidden"
      />

      <BlockingTopToolbar
        tenant={tenant}
        productionId={productionId}
        productionTitle={productionTitle}
        activeProductionTitle={activeProductionTitle}
        isDemoMode={isDemoMode}
        venue={venue}
        selectedSceneId={selectedSceneId}
        handleSceneChange={handleSceneChange}
        activeScenes={activeScenes}
        sceneDataMap={sceneDataMap}
        canEdit={canEdit}
        handleExitDemo={handleExitDemo}
        handleLoadSheStoopsDemo={handleLoadSheStoopsDemo}
        safeBeatIndex={safeBeatIndex}
        beats={beats}
        jumpToBeat={jumpToBeat}
        pacingMode={pacingMode}
        advanceManualCue={advanceManualCue}
        togglePlayPause={handleTogglePlayPause}
        currentBeat={currentBeat}
        isPlaying={isPlaying}
        isHoldingCue={isHoldingCue}
        readThroughOpen={readThroughOpen}
        setReadThroughOpen={setReadThroughOpen}
        isMuted={isMuted}
        setIsMuted={setIsMuted}
        stopAudio={stopAudio}
        audioPlayingUrl={audioPlayingUrl}
        handleAddBeat={handleAddBeat}
        handleDeleteBeat={handleDeleteBeat}
        showCallerData={showCallerData}
        setPasteScriptModalOpen={setPasteScriptModalOpen}
        setAiModalTab={setAiModalTab}
        setAiModalOpen={setAiModalOpen}
        setExportModalOpen={setExportModalOpen}
        setMusicXmlModalOpen={setMusicXmlModalOpen}
        updateCurrentData={updateCurrentData}
        currentData={currentData}
        handleSave={handleSave}
        saving={saving}
        isDirty={isDirty}
        panelOpen={panelOpen}
        setPanelOpen={setPanelOpen}
        saveToast={saveToast}
      />

      <BlockingMobileViewTabs
        mobileView={mobileView}
        setMobileView={setMobileView}
        currentScriptLines={currentScriptLines}
        scriptKeyframeCount={scriptKeyframeCount}
      />

      {/* MAIN WORKSPACE: Left Script Split (lg+) + Stage Canvas + Collapsible Side/Bottom Panel */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 max-w-full">
        <BlockingScriptDrawer
          mobileView={mobileView}
          currentScene={currentScene}
          currentScriptLines={currentScriptLines}
          safeLineIndex={safeLineIndex}
          canEdit={canEdit}
          setIsPlaying={setIsPlaying}
          setIsScrubbingTimeline={setIsScrubbingTimeline}
          setActiveLineIndex={setActiveLineIndex}
          setMobileView={setMobileView}
          pasteScriptModalOpen={pasteScriptModalOpen}
          setPasteScriptModalOpen={setPasteScriptModalOpen}
          importingScript={importingScript}
          handleImportScript={handleImportScript}
          handleAddScriptLine={handleAddScriptLine}
          handleUpdateScriptLine={handleUpdateScriptLine}
          handleDeleteScriptLine={handleDeleteScriptLine}
        />

        {/* STAGE COLUMN */}
        <div
          className={`${
            mobileView === "stage" ? "flex" : "hidden"
          } lg:flex flex-1 flex-col p-3 sm:p-4 min-w-0 gap-3`}
        >
          <BlockingCanvasSubToolbar
            currentBeat={currentBeat}
            safeBeatIndex={safeBeatIndex}
            sceneMovement={sceneMovement}
            handleJumpToNextFastCross={handleJumpToNextFastCross}
            toggleBeatAudioPreview={toggleBeatAudioPreview}
            audioPlayingUrl={audioPlayingUrl}
            stageViewMode={stageViewMode}
            setStageViewMode={setStageViewMode}
            stageProfileDraft={stageProfileDraft}
            handleSelectStagePreset={handleSelectStagePreset}
            canEdit={canEdit}
            handleStageDimensionChange={handleStageDimensionChange}
            activeVenueRig={activeVenueRig}
            handleSelectLightingRigPreset={handleSelectLightingRigPreset}
            setRigModalOpen={setRigModalOpen}
            canSaveVenueDefaults={canSaveVenueDefaults}
            venue={venue}
            hasVenueProfileChanges={hasVenueProfileChanges}
            handleSaveVenueDefaults={handleSaveVenueDefaults}
            isDemoMode={isDemoMode}
            savingVenueProfile={savingVenueProfile}
            updateCurrentData={updateCurrentData}
            stageConfig={stageConfig}
            showFiveFootGrid={showFiveFootGrid}
            setShowFiveFootGrid={setShowFiveFootGrid}
            addSetPiece={addSetPiece}
            blockingFocusBanner={blockingFocusBanner}
            myHighlightedInScene={myHighlightedInScene}
            focusedStudentName={focusedStudentName}
            showTrafficHeatmap={showTrafficHeatmap}
            setShowTrafficHeatmap={setShowTrafficHeatmap}
            trafficAnalysis={trafficAnalysis}
            handleJumpToNextCollision={handleJumpToNextCollision}
          />

          {/* STAGE CANVAS + TRANSPORT BAR + OPTIONAL SIDE-BY-SIDE TELEPROMPTER */}
          <div
            className={
              readThroughOpen
                ? "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px] gap-3 items-start"
                : "flex flex-col gap-3"
            }
          >
            <div className="flex flex-col gap-3 min-w-0">
              {/* 2D TOP-DOWN OR 3D PROSCENIUM STAGE CANVAS */}
              {stageViewMode === "3d" ? (
                <BlockingStage3D
                  stageConfig={stageConfig}
                  stageArchitecture={stageArchitectureMeters}
                  stagePresetLabel={activeStageLabel}
                  showFiveFootGrid={showFiveFootGrid}
                  showTrafficHeatmap={showTrafficHeatmap}
                  trafficAnalysis={trafficAnalysis}
                  activeBeatIndex={safeBeatIndex}
                  lightingZones={
                    interpolatedBeatFrame
                      ? interpolatedBeatFrame.lightingZones
                      : currentBeat.lightingZones
                  }
                  venueRig={activeVenueRig}
                  fixtureOverrides={currentBeat.fixtureOverrides}
                  setPieces={normalizedSetPieces}
                  actors={stageActors}
                  selectedActorId={selectedActorId}
                  selectedPieceId={selectedPieceId}
                  canEdit={canEdit}
                  isPlaying={isPlaying}
                  isScrubbing={isContinuousTimelineActive}
                  choreoBeatRef={choreoBeatRef}
                  choreoIsPlaying={effectiveChoreoPlaying}
                  choreoBpm={activeBeatBpm}
                  selectedActorIds={selectedChoreoActorIds}
                  onSelectActor={handleSelectActor}
                  onSelectPiece={handleSelectPiece}
                  onClearSelection={handleClearStageSelection}
                  onMoveActor={handleMoveActor}
                  onRotateActor={handleRotateActor}
                  onMovePiece={handleMovePiece}
                  onMoveFixtureFocus={handleMoveFixtureFocus}
                  onActorDragEnd={handleActorDragEnd}
                  onActorRotateEnd={handleActorRotateEnd}
                  onPieceDragEnd={handlePieceDragEnd}
                  onFixtureFocusDragEnd={handleFixtureFocusDragEnd}
                  onSwitchTo2D={() => setStageViewMode("2d")}
                  onTogglePlayPause={handleTogglePlayPause}
                  onRestart={() => jumpToBeat(initialBeatIndex)}
                  isMuted={isMuted}
                  onToggleMute={() => setIsMuted((m) => !m)}
                  activeBeatLabel={activePlaybackBeat?.label || currentBeat.label}
                  activeBeatCount={choreoActiveCount}
                  hasSyncedMusic={Boolean(activeMusicXmlSync)}
                />
              ) : (
                <BlockingStage2D
                  stageConfig={stageConfig}
                  stageDimensionsMeters={stageArchitectureMeters}
                  showFiveFootGrid={showFiveFootGrid}
                  showTrafficHeatmap={showTrafficHeatmap}
                  trafficAnalysis={trafficAnalysis}
                  activeBeatIndex={safeBeatIndex}
                  isScrubbing={isContinuousTimelineActive}
                  lightingZones={
                    interpolatedBeatFrame
                      ? interpolatedBeatFrame.lightingZones
                      : currentBeat.lightingZones
                  }
                  setPieces={normalizedSetPieces}
                  actors={stageActors}
                  selectedPieceId={selectedPieceId}
                  canEdit={canEdit}
                  isPlaying={isPlaying}
                  onSelectActor={handleSelectActor}
                  onSelectPiece={handleSelectPiece}
                  onClearSelection={handleClearStageSelection}
                  onMoveActor={handleMoveActor}
                  onMovePiece={handleMovePiece}
                  onActorDragEnd={handleActorDragEnd}
                  onPieceDragEnd={handlePieceDragEnd}
                  onDropActor={handleDropActor}
                />
              )}

              <BlockingChoreoPanel
                currentBeat={activePlaybackBeat ?? currentBeat}
                stageActors={stageActors}
                canEdit={canEdit}
                choreoIsPlaying={effectiveChoreoPlaying}
                activeCount={choreoActiveCount}
                selectedActorIds={selectedChoreoActorIds}
                onToggleChoreoPlay={handleToggleChoreoPlay}
                onChangeBeatBpm={(bpm) => updateCurrentBeat({ bpm: clampChoreoBpm(bpm) })}
                onChangeBeatCountNotes={(countNotes) => updateCurrentBeat({ countNotes })}
                onChangeBeatReferenceVideoUrl={(referenceVideoUrl) =>
                  updateCurrentBeat({ referenceVideoUrl })
                }
                onToggleSelectActorId={handleToggleChoreoActorId}
                onSelectAllActors={() =>
                  setSelectedChoreoActorIds(stageActors.map((a) => a.personId))
                }
                onClearSelectedActors={() => setSelectedChoreoActorIds([])}
                onApplyBulkChoreo={handleApplyBulkChoreo}
                defaultExpanded={initialViewMode === "3d"}
              />

              <BlockingTransportBar
                beats={beats}
                pacingMode={pacingMode}
                advanceManualCue={advanceManualCue}
                togglePlayPause={handleTogglePlayPause}
                sceneTimeline={sceneTimeline}
                isHoldingCue={isHoldingCue}
                isPlaying={isPlaying}
                resetPlayhead={resetPlayhead}
                handleChangePacingMode={handleChangePacingMode}
                playbackSpeed={playbackSpeed}
                setPlaybackSpeed={setPlaybackSpeed}
                readThroughOpen={readThroughOpen}
                setReadThroughOpen={setReadThroughOpen}
                isContinuousTimelineActive={isContinuousTimelineActive}
                timelineSample={timelineSample}
                safeBeatIndex={safeBeatIndex}
                clampedPlayheadSec={clampedPlayheadSec}
                setIsPlaying={setIsPlaying}
                stopAudio={stopAudio}
                setIsHoldingCue={setIsHoldingCue}
                manualStopAtSecRef={manualStopAtSecRef}
                setIsScrubbingTimeline={setIsScrubbingTimeline}
                playheadRef={playheadRef}
                setPlayheadSec={setPlayheadSec}
                selectBeatAndSyncScript={selectBeatAndSyncScript}
                sceneMovement={sceneMovement}
                jumpToBeat={jumpToBeat}
                musicXmlSync={currentData.musicXmlSync}
              />
            </div>

            {readThroughOpen && (
              <BlockingTeleprompterPanel
                beats={beats}
                timeline={sceneTimeline}
                activeBeatIndex={
                  isContinuousTimelineActive
                    ? timelineSample.beatIndex
                    : safeBeatIndex
                }
                beatProgress={
                  isContinuousTimelineActive
                    ? timelineSample.progress
                    : sceneTimeline.totalDurationSec > 0 &&
                      clampedPlayheadSec >= sceneTimeline.totalDurationSec - 0.01
                    ? 1
                    : 0
                }
                playheadSec={clampedPlayheadSec}
                movementMetrics={sceneMovement}
                pacingMode={pacingMode}
                isPlaying={isPlaying}
                isHoldingCue={isHoldingCue}
                onJumpToBeat={jumpToBeat}
                onAdvanceManualCue={advanceManualCue}
                onClose={() => setReadThroughOpen(false)}
              />
            )}
          </div>

          <BlockingCueScrubberStrip
            hasScriptLines={hasScriptLines}
            resolvedScriptBlocking={resolvedScriptBlocking}
            currentScriptLines={currentScriptLines}
            safeLineIndex={safeLineIndex}
            canEdit={canEdit}
            savingLineKeyframe={savingLineKeyframe}
            setIsPlaying={setIsPlaying}
            setIsScrubbingTimeline={setIsScrubbingTimeline}
            setActiveLineIndex={setActiveLineIndex}
            persistActiveLineKeyframe={persistActiveLineKeyframe}
            activeMics={activeMics}
            highlightedSet={highlightedSet}
          />

          <BlockingInlineInspectorBar
            canEdit={canEdit}
            selectedPiece={selectedPiece}
            selectedActor={selectedActor}
            selectedActorId={selectedActorId}
            highlightedSet={highlightedSet}
            effectiveMicAssignments={effectiveMicAssignments}
            activePositions={activePositions}
            hasScriptLines={hasScriptLines}
            updateSelectedPiece={updateSelectedPiece}
            deleteSelectedPiece={deleteSelectedPiece}
            removeActorFromBeat={removeActorFromBeat}
          />
        </div>

        <BlockingCueInspector
          panelOpen={panelOpen}
          panelTab={panelTab}
          setPanelTab={setPanelTab}
          canEdit={canEdit}
          onStageEntries={onStageEntries}
          activeCast={activeCast}
          castSearch={castSearch}
          setCastSearch={setCastSearch}
          filteredCast={filteredCast}
          activePositions={activePositions}
          highlightedSet={highlightedSet}
          effectiveMicAssignments={effectiveMicAssignments}
          setSelectedActorId={setSelectedActorId}
          setSelectedPieceId={setSelectedPieceId}
          placeActorOnStage={placeActorOnStage}
          handleMicChange={handleMicChange}
          removeActorFromBeat={removeActorFromBeat}
          currentBeat={currentBeat}
          updateCurrentBeat={updateCurrentBeat}
          activeBeatDurationEstimate={activeBeatDurationEstimate}
          sceneMovement={sceneMovement}
          safeBeatIndex={safeBeatIndex}
          activeWashColor={activeWashColor}
          setActiveWashColor={setActiveWashColor}
          applyWashToAllZones={applyWashToAllZones}
          toggleLightingZone={toggleLightingZone}
          audioFileInputRef={audioFileInputRef}
          handleAudioFileUpload={handleAudioFileUpload}
          uploadingAudio={uploadingAudio}
          toggleBeatAudioPreview={toggleBeatAudioPreview}
          audioPlayingUrl={audioPlayingUrl}
          stopAudio={stopAudio}
          litZonesSummary={litZonesSummary}
        />
      </div>

      <BlockingExportModal
        exportModalOpen={exportModalOpen}
        setExportModalOpen={setExportModalOpen}
        activeProductionTitle={activeProductionTitle}
        exportStats={exportStats}
        handleDownloadCsv={handleDownloadCsv}
        handleDownloadQLabScript={handleDownloadQLabScript}
        aiModalOpen={aiModalOpen}
        setAiModalOpen={setAiModalOpen}
        canEdit={canEdit}
        currentScene={currentScene}
        aiModalTab={aiModalTab}
        setAiModalTab={setAiModalTab}
        activeCast={activeCast}
        currentData={currentData}
        aiPromptText={aiPromptText}
        handleCopyPrompt={handleCopyPrompt}
        copiedKey={copiedKey}
        beats={beats}
        handleCopyCurrentSceneJson={handleCopyCurrentSceneJson}
        jsonImportText={jsonImportText}
        setJsonImportText={setJsonImportText}
        jsonValidation={jsonValidation}
        applyingImport={applyingImport}
        handleApplyImportedJson={handleApplyImportedJson}
      />

      {/* MUSICXML SCORE SYNC MODAL */}
      <MusicXmlSyncModal
        open={musicXmlModalOpen}
        onClose={() => setMusicXmlModalOpen(false)}
        canEdit={canEdit}
        sceneName={currentScene?.name ?? "Active Scene"}
        beats={beats}
        musicXmlSync={currentData.musicXmlSync}
        tenant={tenant}
        showSlug={showSlug}
        showMusicalCues={(() => {
          const isSheStoops =
            Boolean(demoFixture) ||
            productionTitle.toLowerCase().includes("she stoops");
          const hasPigeons = showMusicalCues.some(
            (c) => c.assetId === "three-jolly-pigeons"
          );
          if (!isSheStoops || hasPigeons) return showMusicalCues;
          const fallbackCue: ShowMusicalCueOption = {
            assetId: "three-jolly-pigeons",
            title: "The Three Jolly Pigeons (Toroddle, Toroddle, Toroll!)",
            defaultBpm: 120,
            originalKey: "G Major",
            sceneId: "act1-sc2",
            sceneTitle: "Act I, Scene 2: The Three Pigeons Alehouse",
            inlineXml: THREE_JOLLY_PIGEONS_MUSICXML,
          };
          return [fallbackCue, ...showMusicalCues];
        })()}
        onSaveSync={handleSaveMusicXmlSync}
        onClearSync={handleClearMusicXmlSync}
        onJumpToTimestampSec={handleJumpToMusicTimestamp}
      />

      {/* CUSTOMIZE VENUE LIGHTING RIG MODAL */}
      {canEdit && (
        <RigCustomizerModal
          open={rigModalOpen}
          onClose={() => setRigModalOpen(false)}
          rig={activeVenueRig}
          activeBeatLabel={currentBeat.label || `Beat ${safeBeatIndex + 1}`}
          fixtureOverrides={currentBeat.fixtureOverrides ?? []}
          onChangeRig={handleUpdateVenueRig}
          onSelectPreset={handleSelectLightingRigPreset}
          onUpsertFixtureOverride={handleUpsertFixtureOverride}
          onClearFixtureOverride={handleClearFixtureOverride}
        />
      )}
    </div>
  );
}
