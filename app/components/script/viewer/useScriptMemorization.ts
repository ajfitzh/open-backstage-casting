"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ScriptScene } from "@/src/types/script";
import { hapticLight } from "@/app/lib/haptics";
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

interface UseScriptMemorizationParams {
  visibleScenes: ScriptScene[];
  selectedCharacterId: string;
  editingEnabled: boolean;
  activeTimelineEntry: { element: ScriptScene["elements"][number] } | null;
  nextTimelineIndex: number | null;
  onNextLine: () => void;
}

export function useScriptMemorization({
  visibleScenes,
  selectedCharacterId,
  editingEnabled,
  activeTimelineEntry,
  nextTimelineIndex,
  onNextLine,
}: UseScriptMemorizationParams) {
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
          onNextLine();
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
    onNextLine,
  ]);

  return {
    effectiveMemorizationState,
    memorizationProgress,
    handleToggleMemorizeEnabled,
    handleMemorizeLevelChange,
    handleMemorizePartialPercentChange,
    handleToggleMemorizeRevealAll,
    handleToggleMemorizeLinePeek,
    handleToggleMemorizeWordPeek,
    handleSetMemorizeLineMastery,
  };
}
