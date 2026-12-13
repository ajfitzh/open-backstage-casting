"use client";

import { useMemo, useState } from "react";
import { LIGHTING_WASH_PRESETS } from "@/app/lib/blocking-export";
import type { BlockingDemoFixture } from "../demo-she-stoops";
import type {
  AiModalTab,
  BlockingBoardClientProps,
  BlockingCastMember,
  CopiedKey,
  MobileBlockingView,
  PlaybackPacingMode,
  PlaybackSpeed,
  SaveToastState,
  SceneBlockingData,
  SceneScriptLineDto,
  SidePanelTab,
  StageViewMode,
  VenueLightingRig,
  VenueStageProfile,
} from "../blocking-types";
import {
  ensureInitialBeat,
  mergeInitialMicAssignments,
  resolveVenueStageProfile,
} from "../blocking-math";

export interface UseBlockingBoardStateParams {
  productionTitle: string;
  venue: BlockingBoardClientProps["venue"];
  initialScenes: BlockingBoardClientProps["initialScenes"];
  cast: BlockingCastMember[];
  canEdit: boolean;
  highlightedPersonIds: number[];
  initialSceneId: number | null;
  initialViewMode: StageViewMode;
  initialBeatIndex: number;
  initialActiveLineIndex: number;
  initialPlayheadSec: number;
}

export function useBlockingBoardState({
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
}: UseBlockingBoardStateParams) {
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

  return {
    initialVenueProfile,
    demoFixture,
    setDemoFixture,
    isDemoMode,
    activeScenes,
    activeCast,
    activeProductionTitle,
    highlightedSet,
    castById,
    sharedMicAssignments,
    setSharedMicAssignments,
    sceneDataMap,
    setSceneDataMap,
    scriptLinesMap,
    setScriptLinesMap,
    selectedSceneId,
    setSelectedSceneId,
    beatIndex,
    setBeatIndex,
    playheadSec,
    setPlayheadSec,
    playbackSpeed,
    setPlaybackSpeed,
    pacingMode,
    setPacingMode,
    isHoldingCue,
    setIsHoldingCue,
    manualCueRunId,
    setManualCueRunId,
    readThroughOpen,
    setReadThroughOpen,
    isScrubbingTimeline,
    setIsScrubbingTimeline,
    warningCursorIndex,
    setWarningCursorIndex,
    stageViewMode,
    setStageViewMode,
    savedVenueProfile,
    setSavedVenueProfile,
    stageProfileDraft,
    setStageProfileDraft,
    venueDefaultRig,
    setVenueDefaultRig,
    savingVenueProfile,
    setSavingVenueProfile,
    rigModalOpen,
    setRigModalOpen,
    showFiveFootGrid,
    setShowFiveFootGrid,
    showTrafficHeatmap,
    setShowTrafficHeatmap,
    collisionCursorIndex,
    setCollisionCursorIndex,
    activeLineIndex,
    setActiveLineIndex,
    mobileView,
    setMobileView,
    pasteScriptModalOpen,
    setPasteScriptModalOpen,
    importingScript,
    setImportingScript,
    savingLineKeyframe,
    setSavingLineKeyframe,
    isPlaying,
    setIsPlaying,
    isMuted,
    setIsMuted,
    audioPlayingUrl,
    setAudioPlayingUrl,
    uploadingAudio,
    setUploadingAudio,
    activeWashColor,
    setActiveWashColor,
    exportModalOpen,
    setExportModalOpen,
    musicXmlModalOpen,
    setMusicXmlModalOpen,
    aiModalOpen,
    setAiModalOpen,
    aiModalTab,
    setAiModalTab,
    jsonImportText,
    setJsonImportText,
    copiedKey,
    setCopiedKey,
    applyingImport,
    setApplyingImport,
    dirtySceneIds,
    setDirtySceneIds,
    saving,
    setSaving,
    saveToast,
    setSaveToast,
    selectedActorId,
    setSelectedActorId,
    selectedPieceId,
    setSelectedPieceId,
    panelOpen,
    setPanelOpen,
    panelTab,
    setPanelTab,
    castSearch,
    setCastSearch,
  };
}
