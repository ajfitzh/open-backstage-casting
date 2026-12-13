"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ScriptScene,
  ShowScriptDocument,
} from "@/src/types/script";
import { hapticLight } from "@/app/lib/haptics";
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

interface UseScriptColdReadParams {
  activeScript: ShowScriptDocument | null;
  visibleScenes: ScriptScene[];
  selectedCharacterId: string;
  characterById: ReadonlyMap<string, { scriptName?: string }>;
  speechSupported: boolean;
  speechVoices: readonly SpeechSynthesisVoice[];
  editingEnabled: boolean;
  shortcutsBlocked: boolean;
  speakLine: (
    text: string,
    opts?: {
      rate?: number;
      pitch?: number;
      voice?: SpeechSynthesisVoice | null;
      onEnd?: () => void;
      onError?: () => void;
    }
  ) => boolean;
  cancelSpeech: () => void;
  syncActiveTimelineIndex: (index: number) => void;
  onSelectedCharacterChange: (characterId: string) => void;
}

export function useScriptColdRead({
  activeScript,
  visibleScenes,
  selectedCharacterId,
  characterById,
  speechSupported,
  speechVoices,
  editingEnabled,
  shortcutsBlocked,
  speakLine,
  cancelSpeech,
  syncActiveTimelineIndex,
  onSelectedCharacterChange,
}: UseScriptColdReadParams) {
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

  const pauseColdReadSession = useCallback(() => {
    setColdReadState((prev) => pauseColdRead(prev));
  }, []);

  const resetColdReadToIdle = useCallback(() => {
    setColdReadState((prev) => ({
      ...prev,
      status: "idle",
      currentQueueIndex: 0,
      actorRemainingMs: 0,
      actorTotalMs: 0,
      completedTurns: 0,
    }));
  }, []);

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
      resetColdReadToIdle();
      onSelectedCharacterChange(characterId);
    },
    [cancelSpeech, resetColdReadToIdle, onSelectedCharacterChange]
  );

  // Keyboard shortcuts for ColdRead: Space (play/pause or advance on your turn), R (replay cue)
  useEffect(() => {
    if (!coldReadState.enabled || editingEnabled || shortcutsBlocked) {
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
    shortcutsBlocked,
    cancelSpeech,
    handleColdReadReplayCue,
  ]);

  return {
    coldReadState,
    coldReadQueue,
    currentColdReadItem,
    coldReadActiveKey,
    coldReadActiveElementId,
    currentColdReadSpeakerLabel,
    currentColdReadVoice,
    assignedColdReadVoiceCount,
    pauseColdReadSession,
    resetColdReadToIdle,
    handleToggleColdReadEnabled,
    handleColdReadPlayPause,
    handleColdReadAdvanceTurn,
    handleColdReadSkipPrevious,
    handleColdReadSkipNext,
    handleColdReadReplayCue,
    handleColdReadRestart,
    handleColdReadScopeModeChange,
    handleColdReadAdvanceModeChange,
    handleColdReadIncludeStageDirectionsChange,
    handleColdReadSpeechRateChange,
    handleColdReadPacingMultiplierChange,
    handleColdReadCharacterChange,
  };
}
