"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileDiff, FileUp, Radio } from "lucide-react";
import type {
  CharacterCastAttributionMap,
  ShowScriptDocument,
  ScriptViewMode,
} from "@/src/types/script";
import { buildShowSlug } from "@/app/lib/script-helpers";
import { getTimelineEntryKey } from "@/app/lib/script-rehearsal";
import { hapticLight } from "@/app/lib/haptics";
import {
  computeCueExecutionStates,
  exportCallingScriptCueListCsv,
  getCueAnchorKey,
  getNextCueAfter,
  groupCuesAndWarnsByAnchor,
  sortScriptCuesInOrder,
  type ScriptCueDepartment,
  type ScriptCueFlag,
} from "@/app/lib/script-cue-helpers";
import {
  DEFAULT_OSC_BRIDGE_SETTINGS,
  OSC_BRIDGE_STORAGE_KEY,
  buildOscPingFrame,
  buildOscRelayFrame,
  normalizeOscBridgeSettings,
  validateLocalBridgeWsUrl,
  type OscBridgeSettings,
} from "@/app/lib/osc-bridge-helpers";
import {
  REVISION_COLOR_STYLES,
  diffScriptDocuments,
  type ScriptRevisionColor,
  type ScriptRevisionLineDiff,
  type ScriptRevisionSnapshot,
} from "@/app/lib/script-revision-helpers";
import {
  deleteScriptCueFlagAction,
  updateLiveCaptionAction,
  upsertScriptCueFlagAction,
} from "@/app/actions/show-week";
import {
  notifyAffectedCastRevisionAction,
  publishScriptRevisionAction,
} from "@/app/actions/script-revisions";
import ScriptPendingLicenseCard from "./ScriptPendingLicenseCard";
import ScriptPdfUploadDropzone from "./ScriptPdfUploadDropzone";
import ScriptFullView from "./ScriptFullView";
import ScriptMyLinesView from "./ScriptMyLinesView";
import ScriptReaderHeader from "./ScriptReaderHeader";
import ScriptLineStepper from "./ScriptLineStepper";
import ScriptDraftToolbar from "./ScriptDraftToolbar";
import ScriptCallerBar from "./ScriptCallerBar";
import ScriptCueFlagPopover, {
  type ScriptCuePopoverTarget,
} from "./ScriptCueFlagPopover";
import ScriptOscBridgePopover, {
  type OscBridgeConnectionStatus,
} from "./ScriptOscBridgePopover";
import ScriptRevisionDrawer from "./ScriptRevisionDrawer";
import ScriptMemorizeToolbar from "./ScriptMemorizeToolbar";
import ScriptColdReadToolbar from "./ScriptColdReadToolbar";
import ScriptVocalPracticePlayer from "./ScriptVocalPracticePlayer";
import { exportScriptDocument } from "./downloadScriptDocument";
import { isNativeCapacitor } from "@/app/lib/capacitor-native";
import { extractVocalPracticeTracks } from "@/app/lib/script-vocal-practice";
import {
  createInitialMemorizationState,
  setConcealmentLevel,
  setLineMastery,
  setMemorizationCharacter,
  shouldConcealScriptElement,
  summarizeMemorizationProgress,
  toggleLinePeek,
  toggleRevealAll,
  toggleWordPeek,
  type ConcealmentLevel,
  type LineMasteryStatus,
  type MemorizationSessionState,
} from "@/app/lib/script-memorization";
import {
  advanceColdRead,
  assignVoicesToCharacters,
  buildColdReadQueue,
  clampPacingMultiplier,
  clampSpeechRate,
  computeCharacterPitch,
  createInitialColdReadState,
  estimateActorPauseMs,
  handleColdReadSpaceAction,
  pauseColdRead,
  replayCurrentOrPreviousCue,
  restartColdRead,
  skipColdReadNext,
  skipColdReadPrevious,
  tickActorCountdown,
  toggleColdReadPlayPause,
  type ColdReadAdvanceMode,
  type ColdReadScopeMode,
  type ColdReadSessionState,
} from "@/app/lib/script-coldread";
import { useScriptDraftDocument } from "./useScriptDraftDocument";
import { useScriptDraftLossWarning } from "./useScriptDraftLossWarning";
import { useScriptRehearsalSession } from "./useScriptRehearsalSession";

interface ScriptViewerClientProps {
  tenant?: string;
  showSlug?: string;
  productionId: number | null;
  productionTitle: string;
  script: ShowScriptDocument | null;
  fallbackDriveUrl: string;
  attributionMap: CharacterCastAttributionMap;
  assignedCharacterIds: string[];
  isStaff: boolean;
  initialCueFlags?: ScriptCueFlag[];
  initialRevisions?: ScriptRevisionSnapshot[];
}

export default function ScriptViewerClient({
  tenant,
  showSlug,
  productionId,
  productionTitle,
  script,
  fallbackDriveUrl,
  attributionMap,
  assignedCharacterIds,
  isStaff,
  initialCueFlags = [],
  initialRevisions = [],
}: ScriptViewerClientProps) {
  const resolvedShowSlug =
    showSlug || buildShowSlug({ id: productionId, title: productionTitle });
  const [viewMode, setViewMode] =
    useState<ScriptViewMode>("full");
  const [
    editingEnabled,
    setEditingEnabled,
  ] = useState(false);
  const [callerModeEnabled, setCallerModeEnabled] = useState(false);
  const [captionSyncEnabled, setCaptionSyncEnabled] = useState(false);
  const [captionBlackout, setCaptionBlackout] = useState(false);
  const [oscSettings, setOscSettings] = useState<OscBridgeSettings>(() => {
    if (!isStaff || typeof window === "undefined") {
      return DEFAULT_OSC_BRIDGE_SETTINGS;
    }
    try {
      const raw = window.localStorage.getItem(OSC_BRIDGE_STORAGE_KEY);
      if (raw) {
        return normalizeOscBridgeSettings(JSON.parse(raw));
      }
    } catch {
      // Ignore malformed localStorage
    }
    return DEFAULT_OSC_BRIDGE_SETTINGS;
  });
  const [oscWsState, setOscWsState] = useState<{
    url: string;
    status: OscBridgeConnectionStatus;
  } | null>(null);
  const [oscPopoverOpen, setOscPopoverOpen] = useState(false);
  const [oscLastAck, setOscLastAck] = useState<string | null>(null);
  const oscWsRef = useRef<WebSocket | null>(null);
  const [revisions, setRevisions] =
    useState<ScriptRevisionSnapshot[]>(initialRevisions);
  const [revisionDiffEnabled, setRevisionDiffEnabled] = useState(false);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string>(
    initialRevisions[0]?.id || "live_draft"
  );
  const [revisionDrawerOpen, setRevisionDrawerOpen] = useState(false);
  const [pdfImportOpen, setPdfImportOpen] = useState(false);
  const [cueFlags, setCueFlags] = useState<ScriptCueFlag[]>(initialCueFlags);
  const [firedCueIds, setFiredCueIds] = useState<Set<string>>(() => new Set());
  const [standbyCueId, setStandbyCueId] = useState<string | null>(null);
  const [cuePopoverTarget, setCuePopoverTarget] =
    useState<ScriptCuePopoverTarget | null>(null);
  const [cueSaving, setCueSaving] = useState(false);
  const [cueError, setCueError] = useState<string | null>(null);
  const [
    exportNotice,
    setExportNotice,
  ] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const draft =
    useScriptDraftDocument(script);

  const activeScript = draft.document;
  useScriptDraftLossWarning(
    draft.isDirty
  );
  const {
    state: {
      activeSceneId,
      activeTimelineEntry,
      autoAdvance,
      characterById,
      characterVisibilityMode,
      followPlayback,
      frontMatterVisibilityMode,
      nextTimelineIndex,
      previousTimelineIndex,
      rehearsalCharacters,
      rehearsalTimeline,
      safeActiveTimelineIndex,
      selectedCharacter,
      selectedCharacterId,
      skipSelectedCharacter,
      speechSpeaking,
      speechSupported,
      speechVoices,
      timelineIndexByKey,
      visibleScenes,
    },
    actions: {
      cancelSpeech,
      handleCharacterVisibilityModeChange,
      handleFrontMatterVisibilityModeChange,
      handleNextLine,
      handlePreviousLine,
      handleReadLine,
      handleSceneFilterChange,
      handleSelectedCharacterChange,
      handleSkipSelectedCharacterChange,
      registerBlockRef,
      selectTimelineIndex,
      setAutoAdvance,
      setFollowPlayback,
      speakLine,
      syncActiveTimelineIndex,
    },
  } = useScriptRehearsalSession({
    script: activeScript,
    assignedCharacterIds,
  });

  // --- E1: Blackout / Peekaboo Line-Memorization Mode ---
  const [memorizationState, setMemorizationState] =
    useState<MemorizationSessionState>(() =>
      createInitialMemorizationState(selectedCharacterId)
    );

  const effectiveMemorizationState = useMemo(
    () =>
      memorizationState.characterId === selectedCharacterId
        ? memorizationState
        : setMemorizationCharacter(memorizationState, selectedCharacterId),
    [memorizationState, selectedCharacterId]
  );

  const memorizationTargetElementIds = useMemo(() => {
    const ids: string[] = [];
    for (const scene of visibleScenes) {
      for (const element of scene.elements) {
        if (
          shouldConcealScriptElement(
            element,
            effectiveMemorizationState.characterId
          )
        ) {
          ids.push(element.id);
        }
      }
    }
    return ids;
  }, [visibleScenes, effectiveMemorizationState.characterId]);

  const memorizationProgress = useMemo(
    () =>
      summarizeMemorizationProgress(
        memorizationTargetElementIds,
        effectiveMemorizationState.masteryByLineId
      ),
    [memorizationTargetElementIds, effectiveMemorizationState.masteryByLineId]
  );

  const handleToggleMemorizeEnabled = useCallback(() => {
    hapticLight();
    setMemorizationState((prev) => {
      const synced = setMemorizationCharacter(prev, selectedCharacterId);
      const nextEnabled = !synced.enabled;
      return {
        ...synced,
        enabled: nextEnabled,
        level:
          nextEnabled && synced.level === "visible"
            ? "first-letter"
            : synced.level,
        revealAll: false,
      };
    });
  }, [selectedCharacterId]);

  const handleMemorizeLevelChange = useCallback(
    (level: ConcealmentLevel) => {
      hapticLight();
      setMemorizationState((prev) =>
        setConcealmentLevel(
          setMemorizationCharacter(prev, selectedCharacterId),
          level
        )
      );
    },
    [selectedCharacterId]
  );

  const handleMemorizePartialPercentChange = useCallback((percent: number) => {
    hapticLight();
    setMemorizationState((prev) => ({
      ...prev,
      partialHidePercent: percent,
      peekedWordIndicesByLine: {},
    }));
  }, []);

  const handleToggleMemorizeRevealAll = useCallback(() => {
    hapticLight();
    setMemorizationState((prev) => toggleRevealAll(prev));
  }, []);

  const handleToggleMemorizeLinePeek = useCallback((elementId: string) => {
    hapticLight();
    setMemorizationState((prev) => toggleLinePeek(prev, elementId));
  }, []);

  const handleToggleMemorizeWordPeek = useCallback(
    (elementId: string, wordIndex: number) => {
      hapticLight();
      setMemorizationState((prev) => toggleWordPeek(prev, elementId, wordIndex));
    },
    []
  );

  const handleSetMemorizeLineMastery = useCallback(
    (elementId: string, status: LineMasteryStatus) => {
      hapticLight();
      setMemorizationState((prev) => setLineMastery(prev, elementId, status));
    },
    []
  );

  useEffect(() => {
    if (!effectiveMemorizationState.enabled || editingEnabled) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "p" || event.key === "P") {
        if (
          activeTimelineEntry &&
          shouldConcealScriptElement(
            activeTimelineEntry.element,
            effectiveMemorizationState.characterId
          )
        ) {
          event.preventDefault();
          handleToggleMemorizeLinePeek(activeTimelineEntry.element.id);
        }
      } else if (event.key === "n" || event.key === "N") {
        if (nextTimelineIndex !== null) {
          event.preventDefault();
          handleNextLine();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    effectiveMemorizationState.enabled,
    effectiveMemorizationState.characterId,
    editingEnabled,
    activeTimelineEntry,
    nextTimelineIndex,
    handleToggleMemorizeLinePeek,
    handleNextLine,
  ]);

  // --- E2: ColdRead TTS Scene Partner Mode ---
  const [coldReadState, setColdReadState] = useState<ColdReadSessionState>(() =>
    createInitialColdReadState()
  );
  const [coldReadReplayToken, setColdReadReplayToken] = useState(0);

  const coldReadQueue = useMemo(
    () =>
      buildColdReadQueue(visibleScenes, {
        selectedCharacterId,
        scopeMode: coldReadState.scopeMode,
        includeStageDirections: coldReadState.includeStageDirections,
        pacingMultiplier: coldReadState.pacingMultiplier,
      }),
    [
      visibleScenes,
      selectedCharacterId,
      coldReadState.scopeMode,
      coldReadState.includeStageDirections,
      coldReadState.pacingMultiplier,
    ]
  );

  const coldReadQueueRef = useRef(coldReadQueue);
  useEffect(() => {
    coldReadQueueRef.current = coldReadQueue;
  }, [coldReadQueue]);

  const coldReadVoiceMap = useMemo(
    () =>
      assignVoicesToCharacters(
        (activeScript?.characters ?? []).map((c) => c.id),
        speechVoices
      ),
    [activeScript?.characters, speechVoices]
  );

  const assignedColdReadVoiceCount = useMemo(() => {
    const uris = new Set<string>();
    for (const voice of Object.values(coldReadVoiceMap)) {
      if (voice?.voiceURI) uris.add(voice.voiceURI);
    }
    return uris.size;
  }, [coldReadVoiceMap]);

  const currentColdReadItem =
    coldReadState.currentQueueIndex >= 0
      ? coldReadQueue[coldReadState.currentQueueIndex] ?? null
      : null;

  const coldReadActiveKey =
    coldReadState.enabled && currentColdReadItem
      ? currentColdReadItem.timelineKey
      : null;

  const coldReadActiveElementId =
    coldReadState.enabled && currentColdReadItem
      ? currentColdReadItem.elementId
      : null;

  const currentColdReadSpeakerLabel = useMemo(() => {
    if (!currentColdReadItem) return null;
    const names = currentColdReadItem.characterIds
      .map((id) => characterById.get(id)?.scriptName || id)
      .filter(Boolean);
    return names.length > 0 ? names.join(" & ") : null;
  }, [currentColdReadItem, characterById]);

  const currentColdReadVoice = useMemo(() => {
    if (!currentColdReadItem?.primaryCharacterId) return null;
    return coldReadVoiceMap[currentColdReadItem.primaryCharacterId] ?? null;
  }, [currentColdReadItem, coldReadVoiceMap]);

  // Keep active timeline index synced for highlight & auto-scroll in Full Script view
  useEffect(() => {
    if (!coldReadState.enabled || !currentColdReadItem) return;
    if (
      coldReadState.status === "speaking_cue" ||
      coldReadState.status === "waiting_for_actor"
    ) {
      syncActiveTimelineIndex(currentColdReadItem.timelineIndex);
    }
  }, [
    coldReadState.enabled,
    coldReadState.status,
    currentColdReadItem,
    syncActiveTimelineIndex,
  ]);

  // Speak cue / stage direction lines via Web Speech API (with silent fallback when unsupported)
  useEffect(() => {
    if (
      !coldReadState.enabled ||
      coldReadState.status !== "speaking_cue" ||
      !currentColdReadItem
    ) {
      return;
    }

    let cancelled = false;
    let fallbackTimer: number | null = null;

    const advanceIfActive = () => {
      if (cancelled) return;
      setColdReadState((prev) =>
        advanceColdRead(prev, coldReadQueueRef.current)
      );
    };

    if (speechSupported) {
      const voice = currentColdReadItem.primaryCharacterId
        ? coldReadVoiceMap[currentColdReadItem.primaryCharacterId] ?? null
        : null;
      const pitch = computeCharacterPitch(
        currentColdReadItem.primaryCharacterId
      );

      const started = speakLine(currentColdReadItem.speechText, {
        rate: coldReadState.speechRate,
        pitch,
        voice,
        onEnd: advanceIfActive,
        onError: () => {
          if (cancelled) return;
          setColdReadState((prev) => pauseColdRead(prev));
        },
      });

      if (!started) {
        fallbackTimer = window.setTimeout(advanceIfActive, 600);
      }
    } else {
      const silentDurationMs = estimateActorPauseMs(
        currentColdReadItem.speechText,
        {
          pacingMultiplier: 1 / Math.max(0.5, coldReadState.speechRate),
          minPauseMs: 1200,
          maxPauseMs: 8000,
        }
      );
      fallbackTimer = window.setTimeout(advanceIfActive, silentDurationMs);
    }

    return () => {
      cancelled = true;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
      cancelSpeech();
    };
  }, [
    coldReadState.enabled,
    coldReadState.status,
    coldReadState.currentQueueIndex,
    coldReadState.speechRate,
    coldReadReplayToken,
    currentColdReadItem,
    speechSupported,
    coldReadVoiceMap,
    speakLine,
    cancelSpeech,
  ]);

  // Actor turn auto-countdown timer
  useEffect(() => {
    if (
      !coldReadState.enabled ||
      coldReadState.status !== "waiting_for_actor" ||
      coldReadState.advanceMode !== "auto_timer"
    ) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setColdReadState((prev) =>
        tickActorCountdown(prev, coldReadQueueRef.current, 100)
      );
    }, 100);

    return () => window.clearInterval(intervalId);
  }, [
    coldReadState.enabled,
    coldReadState.status,
    coldReadState.advanceMode,
  ]);

  const handleToggleColdReadEnabled = useCallback(() => {
    hapticLight();
    cancelSpeech();
    setColdReadState((prev) => ({
      ...prev,
      enabled: !prev.enabled,
      status: "idle",
      currentQueueIndex: 0,
      actorRemainingMs: 0,
      actorTotalMs: 0,
      completedTurns: 0,
    }));
  }, [cancelSpeech]);

  const handleColdReadPlayPause = useCallback(() => {
    hapticLight();
    setColdReadState((prev) => {
      if (
        prev.status === "speaking_cue" ||
        prev.status === "waiting_for_actor"
      ) {
        cancelSpeech();
      }
      return toggleColdReadPlayPause(prev, coldReadQueueRef.current);
    });
  }, [cancelSpeech]);

  const handleColdReadAdvanceTurn = useCallback(() => {
    hapticLight();
    cancelSpeech();
    setColdReadState((prev) => advanceColdRead(prev, coldReadQueueRef.current));
  }, [cancelSpeech]);

  const handleColdReadSkipPrevious = useCallback(() => {
    hapticLight();
    cancelSpeech();
    setColdReadState((prev) =>
      skipColdReadPrevious(prev, coldReadQueueRef.current)
    );
  }, [cancelSpeech]);

  const handleColdReadSkipNext = useCallback(() => {
    hapticLight();
    cancelSpeech();
    setColdReadState((prev) =>
      skipColdReadNext(prev, coldReadQueueRef.current)
    );
  }, [cancelSpeech]);

  const handleColdReadReplayCue = useCallback(() => {
    hapticLight();
    cancelSpeech();
    setColdReadReplayToken((t) => t + 1);
    setColdReadState((prev) =>
      replayCurrentOrPreviousCue(prev, coldReadQueueRef.current)
    );
  }, [cancelSpeech]);

  const handleColdReadRestart = useCallback(() => {
    hapticLight();
    cancelSpeech();
    setColdReadReplayToken((t) => t + 1);
    setColdReadState((prev) => restartColdRead(prev, coldReadQueueRef.current));
  }, [cancelSpeech]);

  const handleColdReadScopeModeChange = useCallback(
    (scopeMode: ColdReadScopeMode) => {
      hapticLight();
      cancelSpeech();
      setColdReadState((prev) => ({
        ...prev,
        scopeMode,
        status: "idle",
        currentQueueIndex: 0,
        actorRemainingMs: 0,
        actorTotalMs: 0,
      }));
    },
    [cancelSpeech]
  );

  const handleColdReadAdvanceModeChange = useCallback(
    (advanceMode: ColdReadAdvanceMode) => {
      hapticLight();
      setColdReadState((prev) => ({
        ...prev,
        advanceMode,
      }));
    },
    []
  );

  const handleColdReadIncludeStageDirectionsChange = useCallback(
    (includeStageDirections: boolean) => {
      hapticLight();
      cancelSpeech();
      setColdReadState((prev) => ({
        ...prev,
        includeStageDirections,
        status: "idle",
        currentQueueIndex: 0,
        actorRemainingMs: 0,
        actorTotalMs: 0,
      }));
    },
    [cancelSpeech]
  );

  const handleColdReadSpeechRateChange = useCallback((rate: number) => {
    setColdReadState((prev) => ({
      ...prev,
      speechRate: clampSpeechRate(rate),
    }));
  }, []);

  const handleColdReadPacingMultiplierChange = useCallback(
    (multiplier: number) => {
      setColdReadState((prev) => ({
        ...prev,
        pacingMultiplier: clampPacingMultiplier(multiplier),
      }));
    },
    []
  );

  const handleColdReadCharacterChange = useCallback(
    (characterId: string) => {
      cancelSpeech();
      setColdReadState((prev) => ({
        ...prev,
        status: "idle",
        currentQueueIndex: 0,
        actorRemainingMs: 0,
        actorTotalMs: 0,
        completedTurns: 0,
      }));
      handleSelectedCharacterChange(characterId);
    },
    [cancelSpeech, handleSelectedCharacterChange]
  );

  // Keyboard shortcuts for ColdRead: Space (play/pause or advance on your turn), R (replay cue)
  useEffect(() => {
    if (
      !coldReadState.enabled ||
      editingEnabled ||
      cuePopoverTarget ||
      oscPopoverOpen
    ) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          tag === "BUTTON" ||
          tag === "A" ||
          target.isContentEditable
        ) {
          return;
        }
      }

      if (event.code === "Space") {
        event.preventDefault();
        hapticLight();
        setColdReadState((prev) => {
          if (
            prev.status === "speaking_cue" ||
            prev.status === "waiting_for_actor"
          ) {
            cancelSpeech();
          }
          return handleColdReadSpaceAction(prev, coldReadQueueRef.current);
        });
      } else if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        handleColdReadReplayCue();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    coldReadState.enabled,
    editingEnabled,
    cuePopoverTarget,
    oscPopoverOpen,
    cancelSpeech,
    handleColdReadReplayCue,
  ]);

  // --- E3: Vocal Practice Player (A-B Measure Looping & Playback Speed) ---
  const vocalPracticeTracks = useMemo(
    () => extractVocalPracticeTracks(visibleScenes),
    [visibleScenes]
  );

  const isPendingLicense =
    !activeScript ||
    activeScript.licenseStatus ===
      "pending";

  const resolvedDriveUrl = (
    activeScript?.fallbackDriveUrl ||
    fallbackDriveUrl ||
    ""
  ).trim();

  const toggleViewMode = (
    mode: ScriptViewMode
  ) => {
    cancelSpeech();

    if (mode !== "full") {
      draft.stopEditing();
      setEditingEnabled(false);
    }

    hapticLight();
    setViewMode(mode);
  };

  const toggleEditing = () => {
    cancelSpeech();
    setColdReadState((prev) => pauseColdRead(prev));
    hapticLight();

    setEditingEnabled((previous) => {
      const next = !previous;

      if (!next) {
        draft.stopEditing();
      }

      return next;
    });
  };

  const handleResetDraft = () => {
    if (!draft.isDirty) return;

    const confirmed = window.confirm(
      "Discard all local script edits and restore the loaded script?"
    );

    if (!confirmed) return;

    cancelSpeech();
    setColdReadState((prev) => pauseColdRead(prev));
    draft.reset();
    setEditingEnabled(false);
  };

  const handleExportDraft = async () => {
    if (!activeScript) return;

    setExportNotice(null);

    try {
      const result =
        await exportScriptDocument(
          activeScript,
          {
            preferClipboardFallback:
              isNativeCapacitor(),
          }
        );

      if (result.method === "share") {
        setExportNotice({
          type: "success",
          text:
            "Script JSON opened in the share sheet.",
        });
      } else if (
        result.method === "clipboard"
      ) {
        setExportNotice({
          type: "success",
          text:
            "Script JSON copied to the clipboard. Paste it into a .json file to save it.",
        });
      } else if (
        result.method === "download"
      ) {
        setExportNotice({
          type: "success",
          text:
            "Script JSON download started.",
        });
      } else {
        setExportNotice({
          type: "success",
          text: "Export cancelled.",
        });
      }
    } catch {
      setExportNotice({
        type: "error",
        text:
          "Script export failed. Try again or use another browser.",
      });
    }
  };

  const handleSaveElement = (
    sceneId: string,
    elementId: string,
    patch: Parameters<
      typeof draft.updateElement
    >[2]
  ) => {
    draft.updateElement(
      sceneId,
      elementId,
      patch
    );

    draft.stopEditing();
  };

  // --- A4: Inline Script Cue Margin Flags & Show Caller Mode ---
  const visibleSceneIds = useMemo(
    () => new Set(visibleScenes.map((s) => s.id)),
    [visibleScenes]
  );

  const visibleSceneOrder = useMemo(
    () => visibleScenes.map((s) => s.id),
    [visibleScenes]
  );

  const sortedAllCues = useMemo(
    () =>
      sortScriptCuesInOrder(
        cueFlags,
        (activeScript?.scenes ?? []).map((s) => s.id)
      ),
    [cueFlags, activeScript]
  );

  const sortedVisibleCues = useMemo(
    () =>
      sortScriptCuesInOrder(
        cueFlags.filter((c) => visibleSceneIds.has(c.sceneId)),
        visibleSceneOrder
      ),
    [cueFlags, visibleSceneIds, visibleSceneOrder]
  );

  const { goByAnchor, warnByAnchor } = useMemo(
    () => groupCuesAndWarnsByAnchor(sortedVisibleCues),
    [sortedVisibleCues]
  );

  const cueStatesById = useMemo(
    () => computeCueExecutionStates(sortedVisibleCues, firedCueIds, standbyCueId),
    [sortedVisibleCues, firedCueIds, standbyCueId]
  );

  const standbyCue = useMemo(
    () =>
      sortedVisibleCues.find((c) => cueStatesById[c.id] === "standby") ?? null,
    [sortedVisibleCues, cueStatesById]
  );

  const nextCue = useMemo(
    () => (standbyCue ? getNextCueAfter(sortedVisibleCues, standbyCue.id) : null),
    [sortedVisibleCues, standbyCue]
  );

  const firedVisibleCount = useMemo(
    () => sortedVisibleCues.filter((c) => firedCueIds.has(c.id)).length,
    [sortedVisibleCues, firedCueIds]
  );

  const scrollToCue = useCallback((cue: ScriptCueFlag) => {
    if (typeof document === "undefined") return;
    const anchor = getCueAnchorKey(cue.sceneId, cue.lineIndex);
    const el = document.querySelector<HTMLElement>(
      `[data-cue-anchor="${anchor}"]`
    );
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, []);

  const pushCaptionForSceneLine = useCallback(
    (sceneId: string, lineIndex: number) => {
      if (!isStaff || !tenant || !productionId || !activeScript) return;
      const scene = activeScript.scenes.find((s) => s.id === sceneId);
      const element = scene?.elements[lineIndex];
      if (!element) return;

      const speakerNames = (element.characterIds ?? [])
        .map((id) => characterById.get(id)?.scriptName || id)
        .filter(Boolean);
      const speaker = speakerNames.length > 0 ? speakerNames.join(" & ") : null;

      setCaptionBlackout(false);
      void updateLiveCaptionAction({
        tenant,
        productionId,
        caption: {
          sceneId,
          lineIndex,
          speaker,
          text: element.text || "",
          isBlackout: false,
        },
      });
    },
    [isStaff, tenant, productionId, activeScript, characterById]
  );

  const handleToggleCaptionBlackout = useCallback(() => {
    if (!isStaff || !tenant || !productionId) return;
    hapticLight();
    const nextBlackout = !captionBlackout;
    setCaptionBlackout(nextBlackout);
    if (nextBlackout) {
      void updateLiveCaptionAction({
        tenant,
        productionId,
        caption: {
          sceneId: activeTimelineEntry?.sceneId ?? null,
          lineIndex: activeTimelineEntry?.elementIndex ?? null,
          speaker: null,
          text: "",
          isBlackout: true,
        },
      });
    } else if (activeTimelineEntry) {
      pushCaptionForSceneLine(
        activeTimelineEntry.sceneId,
        activeTimelineEntry.elementIndex
      );
    }
  }, [
    isStaff,
    tenant,
    productionId,
    captionBlackout,
    activeTimelineEntry,
    pushCaptionForSceneLine,
  ]);

  const handleSelectTimelineIndexWithCaption = useCallback(
    (index: number) => {
      selectTimelineIndex(index);
      if (isStaff && callerModeEnabled && captionSyncEnabled) {
        const entry = rehearsalTimeline[index];
        if (entry) {
          pushCaptionForSceneLine(entry.sceneId, entry.elementIndex);
        }
      }
    },
    [
      selectTimelineIndex,
      isStaff,
      callerModeEnabled,
      captionSyncEnabled,
      rehearsalTimeline,
      pushCaptionForSceneLine,
    ]
  );

  // --- A6: Local OSC Companion Relay Bridge ---
  const oscBridgeActive = isStaff && callerModeEnabled && oscSettings.enabled;
  const oscUrlCheck = useMemo(
    () => validateLocalBridgeWsUrl(oscSettings.wsUrl),
    [oscSettings.wsUrl]
  );

  const oscStatus: OscBridgeConnectionStatus = !oscBridgeActive
    ? "disconnected"
    : !oscUrlCheck.valid || !oscUrlCheck.normalizedUrl
      ? "error"
      : oscWsState?.url === oscUrlCheck.normalizedUrl
        ? oscWsState.status
        : "connecting";

  useEffect(() => {
    if (!oscBridgeActive) {
      if (oscWsRef.current) {
        oscWsRef.current.close();
        oscWsRef.current = null;
      }
      return;
    }

    if (!oscUrlCheck.valid || !oscUrlCheck.normalizedUrl) {
      return;
    }

    const normalizedUrl = oscUrlCheck.normalizedUrl;
    let cancelled = false;
    const ws = new WebSocket(normalizedUrl);
    oscWsRef.current = ws;

    ws.onopen = () => {
      if (cancelled) return;
      setOscWsState({ url: normalizedUrl, status: "connected" });
      setOscLastAck(`Connected to ${normalizedUrl}`);
    };

    ws.onmessage = (event) => {
      if (cancelled) return;
      try {
        const msg = JSON.parse(String(event.data));
        if (msg.type === "pong") {
          setOscLastAck(`Pong received (${new Date().toLocaleTimeString()})`);
        } else if (msg.type === "ack") {
          setOscLastAck(
            msg.ok
              ? `Sent ${String(msg.target || "").toUpperCase()} ${msg.address} -> ${msg.host}:${msg.port}`
              : `OSC error: ${msg.error || "delivery failed"}`
          );
        } else if (msg.type === "error") {
          setOscLastAck(`Bridge error: ${msg.error || "unknown error"}`);
        }
      } catch {
        // Ignore non-JSON frames
      }
    };

    ws.onerror = () => {
      if (cancelled) return;
      setOscWsState({ url: normalizedUrl, status: "error" });
      setOscLastAck(`Unable to reach ${normalizedUrl} (is npm run booth:osc-bridge running?)`);
    };

    ws.onclose = () => {
      if (cancelled) return;
      if (oscWsRef.current === ws) {
        oscWsRef.current = null;
      }
      setOscWsState((prev) => ({
        url: normalizedUrl,
        status: prev?.url === normalizedUrl && prev.status === "error" ? "error" : "disconnected",
      }));
    };

    return () => {
      cancelled = true;
      ws.close();
      if (oscWsRef.current === ws) {
        oscWsRef.current = null;
      }
    };
  }, [oscBridgeActive, oscUrlCheck.valid, oscUrlCheck.normalizedUrl]);

  const handleSaveOscSettings = useCallback((next: OscBridgeSettings) => {
    setOscSettings(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(OSC_BRIDGE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
    }
    setOscPopoverOpen(false);
  }, []);

  const handleTestOscPing = useCallback(() => {
    const ws = oscWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(buildOscPingFrame(oscSettings)));
  }, [oscSettings]);

  const dispatchOscCue = useCallback(
    (cue: ScriptCueFlag) => {
      const ws = oscWsRef.current;
      if (!oscSettings.enabled || !ws || ws.readyState !== WebSocket.OPEN) return;
      const frame = buildOscRelayFrame(cue, oscSettings);
      if (!frame) return;
      ws.send(JSON.stringify(frame));
    },
    [oscSettings]
  );

  const handleFireGo = useCallback(() => {
    if (!standbyCue) return;
    hapticLight();
    if (captionSyncEnabled) {
      pushCaptionForSceneLine(standbyCue.sceneId, standbyCue.lineIndex);
    }
    dispatchOscCue(standbyCue);
    const after = getNextCueAfter(sortedVisibleCues, standbyCue.id);
    setFiredCueIds((prev) => {
      const next = new Set(prev);
      next.add(standbyCue.id);
      return next;
    });
    setStandbyCueId(after?.id ?? null);
    if (after) {
      scrollToCue(after);
    }
  }, [
    standbyCue,
    captionSyncEnabled,
    pushCaptionForSceneLine,
    dispatchOscCue,
    sortedVisibleCues,
    scrollToCue,
  ]);

  const handleResetFiredCues = useCallback(() => {
    setFiredCueIds(new Set());
    const first = sortedVisibleCues[0] ?? null;
    setStandbyCueId(first?.id ?? null);
    if (first) {
      scrollToCue(first);
    }
  }, [sortedVisibleCues, scrollToCue]);

  const handleExportCueCsv = useCallback(() => {
    if (!activeScript || sortedAllCues.length === 0) return;
    const csv = exportCallingScriptCueListCsv(sortedAllCues, activeScript.scenes);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${resolvedShowSlug || "script"}-calling-cues.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [activeScript, sortedAllCues, resolvedShowSlug]);

  const handleSaveCueFlag = useCallback(
    async (payload: {
      id?: string;
      sceneId: string;
      lineIndex: number;
      department: ScriptCueDepartment;
      cueNumber: string;
      label: string;
      warnOffsetLines: number;
      autoFollowSec: number | null;
    }) => {
      setCueError(null);
      if (!tenant || !productionId) {
        const localCue: ScriptCueFlag = {
          id: payload.id || `cue_local_${Date.now()}`,
          sceneId: payload.sceneId,
          lineIndex: payload.lineIndex,
          department: payload.department,
          cueNumber: payload.cueNumber,
          label: payload.label,
          warnOffsetLines: payload.warnOffsetLines,
          ...(payload.autoFollowSec != null
            ? { autoFollowSec: payload.autoFollowSec }
            : {}),
        };
        setCueFlags((prev) => {
          const exists = prev.some((c) => c.id === localCue.id);
          return exists
            ? prev.map((c) => (c.id === localCue.id ? localCue : c))
            : [...prev, localCue];
        });
        setCuePopoverTarget(null);
        return;
      }

      setCueSaving(true);
      try {
        const res = await upsertScriptCueFlagAction({
          tenant,
          productionId,
          cue: payload,
        });
        if (!res.success || !res.cues) {
          setCueError(res.error || "Failed to save cue flag.");
          return;
        }
        setCueFlags(res.cues);
        setCuePopoverTarget(null);
      } catch {
        setCueError("Failed to save cue flag.");
      } finally {
        setCueSaving(false);
      }
    },
    [tenant, productionId]
  );

  const handleDeleteCueFlag = useCallback(
    async (cueId: string) => {
      setCueError(null);
      if (!tenant || !productionId) {
        setCueFlags((prev) => prev.filter((c) => c.id !== cueId));
        setCuePopoverTarget(null);
        return;
      }

      setCueSaving(true);
      try {
        const res = await deleteScriptCueFlagAction({
          tenant,
          productionId,
          cueId,
        });
        if (!res.success || !res.cues) {
          setCueError(res.error || "Failed to delete cue flag.");
          return;
        }
        setCueFlags(res.cues);
        setCuePopoverTarget(null);
      } catch {
        setCueError("Failed to delete cue flag.");
      } finally {
        setCueSaving(false);
      }
    },
    [tenant, productionId]
  );

  useEffect(() => {
    if (
      !isStaff ||
      !callerModeEnabled ||
      coldReadState.enabled ||
      viewMode !== "full" ||
      cuePopoverTarget ||
      oscPopoverOpen
    ) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          tag === "BUTTON" ||
          tag === "A" ||
          target.isContentEditable
        ) {
          return;
        }
      }

      event.preventDefault();
      handleFireGo();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isStaff,
    callerModeEnabled,
    coldReadState.enabled,
    viewMode,
    cuePopoverTarget,
    oscPopoverOpen,
    handleFireGo,
  ]);

  // --- B4: Script Revision Diffing & Cut Pages ---
  const characterNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of activeScript?.characters ?? []) {
      map[c.id] = c.scriptName || c.id;
    }
    return map;
  }, [activeScript]);

  const pendingDraftDiff = useMemo(() => {
    if (!script || !activeScript) {
      return {
        lineDiffs: [] as ScriptRevisionLineDiff[],
        affectedCharacterIds: [] as string[],
        summary: {
          addedCount: 0,
          modifiedCount: 0,
          cutCount: 0,
          affectedSceneCount: 0,
        },
      };
    }
    return diffScriptDocuments(script, activeScript);
  }, [script, activeScript]);

  const activeRevisionSnapshot = useMemo(
    () => revisions.find((r) => r.id === selectedRevisionId) ?? null,
    [revisions, selectedRevisionId]
  );

  const activeRevisionColor: ScriptRevisionColor =
    selectedRevisionId === "live_draft"
      ? "Blue"
      : activeRevisionSnapshot?.colorCode ?? "Blue";

  const { diffsByElementKey, cutLinesBySceneId } = useMemo(() => {
    const sourceDiffs =
      selectedRevisionId === "live_draft"
        ? pendingDraftDiff.lineDiffs
        : activeRevisionSnapshot?.lineDiffs ?? [];
    const byKey = new Map<string, ScriptRevisionLineDiff>();
    const cutsByScene = new Map<string, ScriptRevisionLineDiff[]>();
    for (const d of sourceDiffs) {
      if (d.changeType === "cut") {
        const list = cutsByScene.get(d.sceneId) ?? [];
        list.push(d);
        cutsByScene.set(d.sceneId, list);
      } else {
        byKey.set(getTimelineEntryKey(d.sceneId, d.elementId), d);
      }
    }
    return { diffsByElementKey: byKey, cutLinesBySceneId: cutsByScene };
  }, [selectedRevisionId, pendingDraftDiff.lineDiffs, activeRevisionSnapshot]);

  const handlePublishRevision = useCallback(
    async (payload: {
      versionLabel: string;
      colorCode: ScriptRevisionColor;
      notes: string;
    }) => {
      if (pendingDraftDiff.lineDiffs.length === 0) {
        return { ok: false, error: "No draft changes to publish." };
      }

      if (!tenant || !productionId) {
        const localRev: ScriptRevisionSnapshot = {
          id: `rev_local_${Date.now()}`,
          versionNumber: revisions.length + 1,
          versionLabel: payload.versionLabel,
          colorCode: payload.colorCode,
          notes: payload.notes,
          createdAt: new Date().toISOString(),
          createdBy: "Stage Management",
          lineDiffs: pendingDraftDiff.lineDiffs,
          affectedCharacterIds: pendingDraftDiff.affectedCharacterIds,
        };
        setRevisions((prev) => [localRev, ...prev]);
        setSelectedRevisionId(localRev.id);
        setRevisionDiffEnabled(true);
        return { ok: true };
      }

      const res = await publishScriptRevisionAction({
        tenant,
        productionId,
        versionLabel: payload.versionLabel,
        colorCode: payload.colorCode,
        notes: payload.notes,
        lineDiffs: pendingDraftDiff.lineDiffs,
        affectedCharacterIds: pendingDraftDiff.affectedCharacterIds,
      });
      if (!res.success || !res.revisions || !res.revision) {
        return { ok: false, error: res.error || "Failed to publish revision." };
      }
      setRevisions(res.revisions);
      setSelectedRevisionId(res.revision.id);
      setRevisionDiffEnabled(true);
      return { ok: true };
    },
    [pendingDraftDiff, tenant, productionId, revisions.length]
  );

  const handleNotifyAffectedCast = useCallback(
    async (revisionId: string) => {
      if (!tenant || !productionId) {
        return { ok: false, error: "Save production in Postgres to email cast." };
      }
      const res = await notifyAffectedCastRevisionAction({
        tenant,
        productionId,
        revisionId,
        characterNameMap,
      });
      if (!res.success) {
        return { ok: false, error: res.error || "Failed to send notifications." };
      }
      return { ok: true, recipientCount: res.recipientCount };
    },
    [tenant, productionId, characterNameMap]
  );

  // Pending license / missing script fallback state
  if (
    isPendingLicense ||
    !activeScript
  ) {
    return (
      <ScriptPendingLicenseCard
        tenant={tenant}
        productionId={productionId}
        productionTitle={productionTitle}
        resolvedDriveUrl={resolvedDriveUrl}
        isStaff={isStaff}
      />
    );
  }

  return (
    <div
      ref={(node) => {
        // Ref callbacks run only after the client has attached this component.
        // Playwright uses this marker instead of guessing at hydration timing.
        if (node) {
          node.dataset.hydrated = "true";
        }
      }}
      data-testid="script-viewer-root"
      className={`min-h-screen bg-zinc-950 text-white p-4 sm:p-6 ${
        isStaff && callerModeEnabled && viewMode === "full"
          ? "pb-[calc(env(safe-area-inset-bottom)+8rem)]"
          : "pb-[calc(env(safe-area-inset-bottom)+5.5rem)]"
      }`}
    >
      <div className="max-w-4xl mx-auto space-y-5">
        <ScriptReaderHeader
          productionId={productionId}
          productionTitle={productionTitle}
          script={activeScript}
          viewMode={viewMode}
          activeSceneId={activeSceneId}
          onViewModeChange={toggleViewMode}
          onSceneChange={(sceneId) => {
            draft.stopEditing();
            setColdReadState((prev) => ({
              ...prev,
              status: "idle",
              currentQueueIndex: 0,
              actorRemainingMs: 0,
              actorTotalMs: 0,
              completedTurns: 0,
            }));
            handleSceneFilterChange(
              sceneId
            );
          }}
          draftToolbar={
            isStaff ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-950/70 border border-white/10 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-xs">
                    <Radio
                      size={14}
                      className={
                        callerModeEnabled
                          ? "text-emerald-400 animate-pulse"
                          : "text-zinc-500"
                      }
                    />
                    <span className="font-black uppercase tracking-wider text-zinc-200">
                      Show Caller Mode
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      {sortedAllCues.length} cue{sortedAllCues.length === 1 ? "" : "s"} plotted
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="script-revision-diff-toggle"
                      aria-pressed={revisionDiffEnabled}
                      onClick={() => {
                        hapticLight();
                        setRevisionDiffEnabled((prev) => !prev);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
                        revisionDiffEnabled
                          ? REVISION_COLOR_STYLES[activeRevisionColor].badgeClass
                          : "bg-zinc-900 border-white/10 text-zinc-300 hover:text-white"
                      }`}
                    >
                      <FileDiff size={12} />
                      {revisionDiffEnabled
                        ? activeRevisionSnapshot?.versionLabel || "Live Draft Diff"
                        : "Revision Diff"}
                    </button>

                    {revisionDiffEnabled && revisions.length > 0 && (
                      <select
                        value={selectedRevisionId}
                        onChange={(e) => setSelectedRevisionId(e.target.value)}
                        aria-label="Select script revision"
                        className="rounded-xl bg-zinc-900 border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white"
                      >
                        <option value="live_draft">
                          Live Draft ({pendingDraftDiff.lineDiffs.length} edits)
                        </option>
                        {revisions.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.versionLabel}
                          </option>
                        ))}
                      </select>
                    )}

                    {tenant && productionId ? (
                      <button
                        type="button"
                        data-testid="script-import-pdf-btn"
                        aria-pressed={pdfImportOpen}
                        onClick={() => setPdfImportOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border bg-zinc-900 border-white/10 text-emerald-200 hover:border-emerald-400/40 transition-all"
                      >
                        <FileUp size={12} />
                        Import PDF
                      </button>
                    ) : null}

                    <button
                      type="button"
                      data-testid="script-cut-pages-btn"
                      onClick={() => setRevisionDrawerOpen(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border bg-zinc-900 border-white/10 text-sky-200 hover:border-sky-400/40 transition-all"
                    >
                      Cut Pages ({revisions.length})
                    </button>

                    <button
                      type="button"
                      data-testid="script-caller-mode-toggle"
                      aria-pressed={callerModeEnabled}
                      onClick={() => {
                        hapticLight();
                        if (viewMode !== "full") {
                          setViewMode("full");
                        }
                        setCallerModeEnabled((prev) => !prev);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
                        callerModeEnabled
                          ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 shadow-sm"
                          : "bg-zinc-900 border-white/10 text-zinc-300 hover:text-white hover:border-white/25"
                      }`}
                    >
                      {callerModeEnabled ? "Calling Live" : "Enable Caller Mode"}
                    </button>
                  </div>
                </div>

                <ScriptDraftToolbar
                  editingEnabled={
                    editingEnabled
                  }
                  isDirty={draft.isDirty}
                  canUndo={draft.canUndo}
                  exportNotice={
                    exportNotice
                  }
                  onToggleEditing={
                    toggleEditing
                  }
                  onUndo={() => {
                    cancelSpeech();
                    draft.undo();
                  }}
                  onReset={
                    handleResetDraft
                  }
                  onExport={
                    handleExportDraft
                  }
                />
              </div>
            ) : null
          }
          memorizeToolbar={
            <ScriptMemorizeToolbar
              state={effectiveMemorizationState}
              characters={activeScript.characters}
              progress={memorizationProgress}
              onToggleEnabled={handleToggleMemorizeEnabled}
              onCharacterChange={handleColdReadCharacterChange}
              onLevelChange={handleMemorizeLevelChange}
              onPartialPercentChange={handleMemorizePartialPercentChange}
              onToggleRevealAll={handleToggleMemorizeRevealAll}
            />
          }
          coldReadToolbar={
            <ScriptColdReadToolbar
              state={coldReadState}
              queueLength={coldReadQueue.length}
              currentItem={currentColdReadItem}
              currentSpeakerLabel={currentColdReadSpeakerLabel}
              currentVoiceName={currentColdReadVoice?.name ?? null}
              assignedVoiceCount={assignedColdReadVoiceCount}
              speechSupported={speechSupported}
              characters={activeScript.characters}
              selectedCharacterId={selectedCharacterId}
              onToggleEnabled={handleToggleColdReadEnabled}
              onCharacterChange={handleColdReadCharacterChange}
              onPlayPause={handleColdReadPlayPause}
              onAdvanceTurn={handleColdReadAdvanceTurn}
              onSkipPrevious={handleColdReadSkipPrevious}
              onSkipNext={handleColdReadSkipNext}
              onReplayCue={handleColdReadReplayCue}
              onRestart={handleColdReadRestart}
              onScopeModeChange={handleColdReadScopeModeChange}
              onAdvanceModeChange={handleColdReadAdvanceModeChange}
              onIncludeStageDirectionsChange={
                handleColdReadIncludeStageDirectionsChange
              }
              onSpeechRateChange={handleColdReadSpeechRateChange}
              onPacingMultiplierChange={handleColdReadPacingMultiplierChange}
            />
          }
          vocalPracticeToolbar={
            <ScriptVocalPracticePlayer
              showSlug={resolvedShowSlug}
              tracks={vocalPracticeTracks}
            />
          }
          rehearsalStepper={
            viewMode === "full" ? (
              <ScriptLineStepper
                activePosition={
                  safeActiveTimelineIndex >= 0
                    ? safeActiveTimelineIndex + 1
                    : 0
                }
                total={rehearsalTimeline.length}
                canPrevious={
                  previousTimelineIndex !== null
                }
                canNext={
                  nextTimelineIndex !== null
                }
                followPlayback={followPlayback}
                autoAdvance={autoAdvance}
                skipSelectedCharacter={
                  skipSelectedCharacter
                }
                speechSupported={
                  speechSupported
                }
                speechSpeaking={
                  speechSpeaking
                }
                canRead={Boolean(
                  activeTimelineEntry
                )}
                characters={
                  rehearsalCharacters
                }
                selectedCharacterId={
                  selectedCharacterId
                }
                characterVisibilityMode={
                  characterVisibilityMode
                }
                frontMatterVisibilityMode={
                  frontMatterVisibilityMode
                }
                onPrevious={
                  handlePreviousLine
                }
                onNext={handleNextLine}
                onRead={handleReadLine}
                onStop={cancelSpeech}
                onCharacterChange={
                  handleColdReadCharacterChange
                }
                onCharacterVisibilityModeChange={
                  handleCharacterVisibilityModeChange
                }
                onFrontMatterVisibilityModeChange={
                  handleFrontMatterVisibilityModeChange
                }
                onFollowPlaybackChange={
                  setFollowPlayback
                }
                onAutoAdvanceChange={
                  setAutoAdvance
                }
                onSkipSelectedCharacterChange={
                  handleSkipSelectedCharacterChange
                }
              />
            ) : null
          }
        />

        {isStaff && pdfImportOpen && tenant && productionId ? (
          <ScriptPdfUploadDropzone
            tenant={tenant}
            productionId={productionId}
            productionTitle={productionTitle}
            isReplaceMode
            onClose={() => setPdfImportOpen(false)}
          />
        ) : null}

        <ScriptMyLinesView
          active={viewMode === "my_lines"}
          scenes={visibleScenes}
          characters={
            activeScript.characters
          }
          assignedCharacterIds={
            assignedCharacterIds
          }
          selectedCharacterId={
            selectedCharacterId
          }
          characterById={characterById}
          attributionMap={attributionMap}
          onCharacterChange={
            handleColdReadCharacterChange
          }
          memorizationState={effectiveMemorizationState}
          onToggleLinePeek={handleToggleMemorizeLinePeek}
          onToggleWordPeek={handleToggleMemorizeWordPeek}
          onSetLineMastery={handleSetMemorizeLineMastery}
          coldReadActiveElementId={coldReadActiveElementId}
          coldReadStatus={coldReadState.status}
        />

        {/* VIEW 1: FULL SCRIPT */}
        {viewMode === "full" && (
          <ScriptFullView
            scenes={visibleScenes}
            timelineIndexByKey={timelineIndexByKey}
            activeTimelineIndex={
              safeActiveTimelineIndex
            }
            selectedCharacterId={
              selectedCharacterId
            }
            characterVisibilityMode={
              characterVisibilityMode
            }
            frontMatterVisibilityMode={
              frontMatterVisibilityMode
            }
            characterById={characterById}
            attributionMap={attributionMap}
            showSlug={resolvedShowSlug}
            hiddenCharacterLabel={
              selectedCharacter?.scriptName ||
              "selected character"
            }
            editingEnabled={
              isStaff && editingEnabled
            }
            editingBlock={
              draft.editingBlock
            }
            characters={
              activeScript.characters
            }
            callerModeEnabled={
              isStaff && callerModeEnabled
            }
            goCuesByAnchor={goByAnchor}
            warnMarkersByAnchor={warnByAnchor}
            cueStatesById={cueStatesById}
            revisionDiffEnabled={revisionDiffEnabled}
            activeRevisionColor={activeRevisionColor}
            diffsByElementKey={diffsByElementKey}
            cutLinesBySceneId={cutLinesBySceneId}
            memorizationState={effectiveMemorizationState}
            onToggleLinePeek={handleToggleMemorizeLinePeek}
            onToggleWordPeek={handleToggleMemorizeWordPeek}
            onSetLineMastery={handleSetMemorizeLineMastery}
            coldReadActiveKey={coldReadActiveKey}
            coldReadStatus={coldReadState.status}
            coldReadActorRemainingMs={coldReadState.actorRemainingMs}
            coldReadAdvanceMode={coldReadState.advanceMode}
            onColdReadAdvance={handleColdReadAdvanceTurn}
            onOpenCueEditor={
              isStaff
                ? (target) => {
                    setCueError(null);
                    setCuePopoverTarget(target);
                  }
                : undefined
            }
            onStartEditing={
              draft.startEditing
            }
            onSaveElement={
              handleSaveElement
            }
            onCancelEditing={
              draft.stopEditing
            }
            registerBlockRef={registerBlockRef}
            selectTimelineIndex={
              handleSelectTimelineIndexWithCaption
            }
          />
        )}

      </div>

      {isStaff && callerModeEnabled && viewMode === "full" && (
        <ScriptCallerBar
          totalCues={sortedVisibleCues.length}
          firedCount={firedVisibleCount}
          standbyCue={standbyCue}
          nextCue={nextCue}
          captionSyncEnabled={captionSyncEnabled}
          captionBlackout={captionBlackout}
          captionsHref={
            tenant && productionId
              ? `/${tenant}/production/${productionId}/captions`
              : null
          }
          oscBridgeEnabled={oscSettings.enabled}
          oscBridgeStatus={oscStatus}
          onOpenOscBridge={() => setOscPopoverOpen(true)}
          onToggleCaptionSync={
            tenant && productionId
              ? () => {
                  hapticLight();
                  setCaptionSyncEnabled((prev) => {
                    const next = !prev;
                    if (next && activeTimelineEntry) {
                      pushCaptionForSceneLine(
                        activeTimelineEntry.sceneId,
                        activeTimelineEntry.elementIndex
                      );
                    }
                    return next;
                  });
                }
              : undefined
          }
          onToggleCaptionBlackout={
            tenant && productionId ? handleToggleCaptionBlackout : undefined
          }
          onFireGo={handleFireGo}
          onResetFired={handleResetFiredCues}
          onJumpToCue={scrollToCue}
          onExportCsv={handleExportCueCsv}
        />
      )}

      {isStaff && cuePopoverTarget && (
        <ScriptCueFlagPopover
          target={cuePopoverTarget}
          saving={cueSaving}
          error={cueError}
          onSave={handleSaveCueFlag}
          onDelete={handleDeleteCueFlag}
          onClose={() => {
            if (!cueSaving) {
              setCuePopoverTarget(null);
              setCueError(null);
            }
          }}
        />
      )}

      {isStaff && oscPopoverOpen && (
        <ScriptOscBridgePopover
          settings={oscSettings}
          status={oscStatus}
          lastAckMessage={oscLastAck}
          onSaveSettings={handleSaveOscSettings}
          onTestPing={handleTestOscPing}
          onClose={() => setOscPopoverOpen(false)}
        />
      )}

      {isStaff && revisionDrawerOpen && (
        <ScriptRevisionDrawer
          revisions={revisions}
          pendingDiff={pendingDraftDiff}
          characterNameMap={characterNameMap}
          canPersist={Boolean(tenant && productionId)}
          onPublishRevision={handlePublishRevision}
          onNotifyAffectedCast={handleNotifyAffectedCast}
          onSelectRevision={(revId) => {
            setSelectedRevisionId(revId);
            setRevisionDiffEnabled(true);
          }}
          onClose={() => setRevisionDrawerOpen(false)}
        />
      )}
    </div>
  );
}
