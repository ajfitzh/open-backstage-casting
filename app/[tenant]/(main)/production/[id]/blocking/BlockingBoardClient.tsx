"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Play,
  Pause,
  Square,
  Save,
  Share2,
  Grid3X3,
  Trash2,
  RotateCw,
  Users,
  FileText,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Sparkles,
  Check,
  AlertCircle,
  AlertTriangle,
  Clock,
  Eye,
  Lock,
  Box,
  Layers,
  X,
  Volume2,
  VolumeX,
  Mic,
  Lightbulb,
  Download,
  Upload,
  FileSpreadsheet,
  Terminal,
  Music,
  Copy,
  Code2,
  Ruler,
  BookOpen,
  SlidersHorizontal,
  MapPin,
  ScrollText,
  RotateCcw,
  SkipForward,
} from "lucide-react";
import { hapticLight } from "@/app/lib/haptics";
import {
  LIGHTING_WASH_PRESETS,
  STAGE_ZONE_KEYS,
  buildAiBlockingPrompt,
  buildQLabAppleScript,
  buildTechCueSheetCsv,
  extractAudioFilename,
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
import dynamic from "next/dynamic";
import ShowCallerDrawer from "@/app/components/show-week/ShowCallerDrawer";
import PasteScriptModal from "./PasteScriptModal";
import ScriptPanel from "./ScriptPanel";
import CueScrubberBar from "./CueScrubberBar";
import BlockingStage2D from "./BlockingStage2D";
import BlockingTeleprompterPanel from "./BlockingTeleprompterPanel";
import RigCustomizerModal from "./RigCustomizerModal";
import {
  createSheStoopsDemoFixture,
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
  LIGHTING_RIG_PRESETS,
  MIC_CHANNELS,
  PIECE_COLORS,
  PIECE_PRESETS,
  STAGE_DIMENSION_PRESETS,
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
  formatTimecodeMMSS,
  getActorColor,
  getInitials,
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
    <div className="relative w-full aspect-[100/65] min-h-[320px] bg-zinc-950 border border-zinc-800 rounded-2xl flex items-center justify-center text-xs text-zinc-400 shadow-xl">
      Loading 3D Stage...
    </div>
  ),
});

function triggerTextDownload(filename: string, content: string, mimeType: string) {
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

export default function BlockingBoardClient({
  tenant,
  productionId,
  productionTitle,
  venue = null,
  initialScenes,
  cast,
  canEdit,
  canSaveVenueDefaults = false,
  highlightedPersonIds,
  blockingFocusBanner = null,
  focusedStudentName = null,
  showCallerData = null,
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

  const [selectedSceneId, setSelectedSceneId] = useState<number | null>(
    initialScenes[0]?.id ?? null
  );
  const [beatIndex, setBeatIndex] = useState(0);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);
  const [pacingMode, setPacingMode] = useState<PlaybackPacingMode>("auto");
  const [isHoldingCue, setIsHoldingCue] = useState(false);
  const [manualCueRunId, setManualCueRunId] = useState(0);
  const [readThroughOpen, setReadThroughOpen] = useState(false);
  const [isScrubbingTimeline, setIsScrubbingTimeline] = useState(false);
  const [warningCursorIndex, setWarningCursorIndex] = useState(0);
  const [stageViewMode, setStageViewMode] = useState<StageViewMode>("2d");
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
  const [activeLineIndex, setActiveLineIndex] = useState(0);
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
  const playheadRef = useRef(0);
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

  const stageActors = useMemo(
    () =>
      buildStageActorMarkers({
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
      }),
    [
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
    ]
  );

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

      {/* MAIN WORKSPACE: Left Script Split (lg+) + Stage Canvas + Collapsible Side/Bottom Panel */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 max-w-full">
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

        {/* STAGE COLUMN */}
        <div
          className={`${
            mobileView === "stage" ? "flex" : "hidden"
          } lg:flex flex-1 flex-col p-3 sm:p-4 min-w-0 gap-3`}
        >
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
                />
              ) : (
                <BlockingStage2D
                  stageConfig={stageConfig}
                  stageDimensionsMeters={stageArchitectureMeters}
                  showFiveFootGrid={showFiveFootGrid}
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
        </div>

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
      </div>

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

      {/* PASTE SCRIPT MODAL */}
      <PasteScriptModal
        open={pasteScriptModalOpen}
        sceneName={currentScene?.name || "Scene"}
        existingLineCount={currentScriptLines.length}
        importing={importingScript}
        onClose={() => setPasteScriptModalOpen(false)}
        onImport={handleImportScript}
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
