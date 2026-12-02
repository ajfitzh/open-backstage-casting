"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ScriptCharacterLookupMap,
  ShowScriptDocument,
} from "@/src/types/script";
import { hapticLight } from "@/app/lib/haptics";
import {
  buildScriptCharacterNameMap,
  coerceActiveTimelineIndex,
  findNextEligibleTimelineIndex,
  findPreviousEligibleTimelineIndex,
  flattenScriptTimeline,
  getTimelineEntryKey,
  type CharacterVisibilityMode,
  type FrontMatterVisibilityMode,
  type RehearsalEligibilityOptions,
} from "@/app/lib/script-rehearsal";

interface UseScriptTimelineSessionInput {
  script: ShowScriptDocument | null;
  assignedCharacterIds: readonly string[];
  cancelSpeech: () => void;
}

export function useScriptTimelineSession({
  script,
  assignedCharacterIds,
  cancelSpeech,
}: UseScriptTimelineSessionInput) {
  const [activeSceneId, setActiveSceneId] =
    useState("all");
  const [
    activeTimelineIndex,
    setActiveTimelineIndex,
  ] = useState(0);
  const [followPlayback, setFollowPlayback] =
    useState(true);
  const [
    skipSelectedCharacter,
    setSkipSelectedCharacter,
  ] = useState(false);
  const [
    characterVisibilityMode,
    setCharacterVisibilityMode,
  ] = useState<CharacterVisibilityMode>(
    "read_all"
  );
  const [
    frontMatterVisibilityMode,
    setFrontMatterVisibilityMode,
  ] = useState<FrontMatterVisibilityMode>(
    "dim"
  );

  const blockRefs = useRef<
    Map<string, HTMLDivElement>
  >(new Map());

  const defaultCharacterId = useMemo(() => {
    if (assignedCharacterIds.length > 0) {
      return assignedCharacterIds[0];
    }

    return script?.characters?.[0]?.id || "";
  }, [assignedCharacterIds, script]);

  const [
    selectedCharacterId,
    setSelectedCharacterId,
  ] = useState(defaultCharacterId);

  const characterById =
    useMemo<ScriptCharacterLookupMap>(() => {
      const result = new Map<
        string,
        {
          id: string;
          scriptName: string;
          badgeColor: string;
        }
      >();

      for (const character of script?.characters || []) {
        result.set(character.id, character);
      }

      return result;
    }, [script]);

  const characterNameById = useMemo(
    () =>
      buildScriptCharacterNameMap(
        script?.characters || []
      ),
    [script]
  );

  const rehearsalCharacters = useMemo(
    () =>
      (script?.characters || []).map(
        (character) => ({
          id: character.id,
          label: character.scriptName,
        })
      ),
    [script]
  );

  const visibleScenes = useMemo(() => {
    if (!script) return [];

    if (activeSceneId === "all") {
      return script.scenes;
    }

    return script.scenes.filter(
      (scene) => scene.id === activeSceneId
    );
  }, [script, activeSceneId]);

  const rehearsalTimeline = useMemo(
    () => flattenScriptTimeline(visibleScenes),
    [visibleScenes]
  );

  const timelineIndexByKey = useMemo(() => {
    const result = new Map<string, number>();

    for (const entry of rehearsalTimeline) {
      result.set(
        getTimelineEntryKey(
          entry.sceneId,
          entry.element.id
        ),
        entry.timelineIndex
      );
    }

    return result;
  }, [rehearsalTimeline]);

  const safeActiveTimelineIndex =
    rehearsalTimeline.length > 0
      ? Math.max(
          0,
          Math.min(
            activeTimelineIndex,
            rehearsalTimeline.length - 1
          )
        )
      : -1;

  const activeTimelineEntry =
    safeActiveTimelineIndex >= 0
      ? rehearsalTimeline[
          safeActiveTimelineIndex
        ] ?? null
      : null;

  const eligibilityOptions =
    useMemo<RehearsalEligibilityOptions>(
      () => ({
        selectedCharacterId,
        skipSelectedCharacter,
        characterVisibilityMode,
        frontMatterVisibilityMode,
      }),
      [
        selectedCharacterId,
        skipSelectedCharacter,
        characterVisibilityMode,
        frontMatterVisibilityMode,
      ]
    );

  const previousTimelineIndex =
    safeActiveTimelineIndex >= 0
      ? findPreviousEligibleTimelineIndex(
          rehearsalTimeline,
          safeActiveTimelineIndex,
          eligibilityOptions
        )
      : null;

  const nextTimelineIndex =
    safeActiveTimelineIndex >= 0
      ? findNextEligibleTimelineIndex(
          rehearsalTimeline,
          safeActiveTimelineIndex,
          eligibilityOptions
        )
      : null;

  const activeTimelineKey = activeTimelineEntry
    ? getTimelineEntryKey(
        activeTimelineEntry.sceneId,
        activeTimelineEntry.element.id
      )
    : null;

  const selectedCharacter =
    selectedCharacterId
      ? characterById.get(
          selectedCharacterId
        ) || null
      : null;

  useEffect(() => {
    if (!followPlayback || !activeTimelineKey) {
      return;
    }

    blockRefs.current
      .get(activeTimelineKey)
      ?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
  }, [activeTimelineKey, followPlayback]);

  const registerBlockRef = useCallback(
    (
      key: string,
      node: HTMLDivElement | null
    ) => {
      if (node) {
        blockRefs.current.set(key, node);
      } else {
        blockRefs.current.delete(key);
      }
    },
    []
  );

  const selectTimelineIndex = useCallback(
    (index: number) => {
      if (
        index < 0 ||
        index >= rehearsalTimeline.length
      ) {
        return;
      }

      cancelSpeech();
      hapticLight();
      setActiveTimelineIndex(index);
    },
    [cancelSpeech, rehearsalTimeline.length]
  );

  const handlePreviousLine = useCallback(() => {
    if (previousTimelineIndex !== null) {
      selectTimelineIndex(
        previousTimelineIndex
      );
    }
  }, [
    previousTimelineIndex,
    selectTimelineIndex,
  ]);

  const handleNextLine = useCallback(() => {
    if (nextTimelineIndex !== null) {
      selectTimelineIndex(nextTimelineIndex);
    }
  }, [
    nextTimelineIndex,
    selectTimelineIndex,
  ]);

  const handleSceneFilterChange = useCallback(
    (sceneId: string) => {
      cancelSpeech();
      hapticLight();
      setActiveSceneId(sceneId);
      setActiveTimelineIndex(0);
    },
    [cancelSpeech]
  );

  const coerceForOptions = useCallback(
    (
      overrides: Partial<
        RehearsalEligibilityOptions
      >
    ) =>
      coerceActiveTimelineIndex(
        rehearsalTimeline,
        safeActiveTimelineIndex,
        {
          ...eligibilityOptions,
          ...overrides,
        }
      ),
    [
      eligibilityOptions,
      rehearsalTimeline,
      safeActiveTimelineIndex,
    ]
  );

  const handleSelectedCharacterChange =
    useCallback(
      (characterId: string) => {
        cancelSpeech();
        hapticLight();

        const nextIndex = coerceForOptions({
          selectedCharacterId: characterId,
        });

        setSelectedCharacterId(characterId);

        if (nextIndex !== null) {
          setActiveTimelineIndex(nextIndex);
        }
      },
      [cancelSpeech, coerceForOptions]
    );

  const handleCharacterVisibilityModeChange =
    useCallback(
      (mode: CharacterVisibilityMode) => {
        cancelSpeech();

        const nextIndex = coerceForOptions({
          characterVisibilityMode: mode,
        });

        setCharacterVisibilityMode(mode);

        if (nextIndex !== null) {
          setActiveTimelineIndex(nextIndex);
        }
      },
      [cancelSpeech, coerceForOptions]
    );

  const handleFrontMatterVisibilityModeChange =
    useCallback(
      (mode: FrontMatterVisibilityMode) => {
        cancelSpeech();

        const nextIndex = coerceForOptions({
          frontMatterVisibilityMode: mode,
        });

        setFrontMatterVisibilityMode(mode);

        if (nextIndex !== null) {
          setActiveTimelineIndex(nextIndex);
        }
      },
      [cancelSpeech, coerceForOptions]
    );

  const handleSkipSelectedCharacterChange =
    useCallback(
      (enabled: boolean) => {
        cancelSpeech();

        const nextIndex = coerceForOptions({
          skipSelectedCharacter: enabled,
        });

        setSkipSelectedCharacter(enabled);

        if (nextIndex !== null) {
          setActiveTimelineIndex(nextIndex);
        }
      },
      [cancelSpeech, coerceForOptions]
    );

  return {
    state: {
      activeSceneId,
      activeTimelineEntry,
      characterById,
      characterNameById,
      characterVisibilityMode,
      eligibilityOptions,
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
      timelineIndexByKey,
      visibleScenes,
    },
    actions: {
      handleCharacterVisibilityModeChange,
      handleFrontMatterVisibilityModeChange,
      handleNextLine,
      handlePreviousLine,
      handleSceneFilterChange,
      handleSelectedCharacterChange,
      handleSkipSelectedCharacterChange,
      registerBlockRef,
      selectTimelineIndex,
      setActiveTimelineIndex,
      setFollowPlayback,
    },
  };
}
