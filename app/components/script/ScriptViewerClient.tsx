"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CharacterCastAttributionMap,
  ShowScriptDocument,
  ScriptViewMode,
} from "@/src/types/script";
import { buildShowSlug } from "@/app/lib/script-helpers";
import { hapticLight } from "@/app/lib/haptics";
import ScriptPendingLicenseCard from "./ScriptPendingLicenseCard";
import ScriptFullView from "./ScriptFullView";
import ScriptMyLinesView from "./ScriptMyLinesView";
import ScriptReaderHeader from "./ScriptReaderHeader";
import ScriptLineStepper from "./ScriptLineStepper";
import { useScriptSpeech } from "./useScriptSpeech";
import {
  buildScriptCharacterNameMap,
  coerceActiveTimelineIndex,
  findNextEligibleTimelineIndex,
  findPreviousEligibleTimelineIndex,
  flattenScriptTimeline,
  getScriptElementSpeechText,
  getTimelineEntryKey,
  isTimelineEntryEligible,
  type CharacterVisibilityMode,
  type FrontMatterVisibilityMode,
} from "@/app/lib/script-rehearsal";

interface ScriptViewerClientProps {
  showSlug?: string;
  productionId: number | null;
  productionTitle: string;
  script: ShowScriptDocument | null;
  fallbackDriveUrl: string;
  attributionMap: CharacterCastAttributionMap;
  assignedCharacterIds: string[];
  isStaff: boolean;
}

export default function ScriptViewerClient({
  showSlug,
  productionId,
  productionTitle,
  script,
  fallbackDriveUrl,
  attributionMap,
  assignedCharacterIds,
  isStaff,
}: ScriptViewerClientProps) {
  const resolvedShowSlug =
    showSlug || buildShowSlug({ id: productionId, title: productionTitle });
  const [viewMode, setViewMode] = useState<ScriptViewMode>("full");
  const [activeSceneId, setActiveSceneId] = useState<string>("all");
  const [activeTimelineIndex, setActiveTimelineIndex] = useState(0);
  const [followPlayback, setFollowPlayback] = useState(true);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [skipSelectedCharacter, setSkipSelectedCharacter] = useState(false);
  const [characterVisibilityMode, setCharacterVisibilityMode] =
    useState<CharacterVisibilityMode>("read_all");
  const [frontMatterVisibilityMode, setFrontMatterVisibilityMode] =
    useState<FrontMatterVisibilityMode>("dim");
  const blockRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const {
    supported: speechSupported,
    speaking: speechSpeaking,
    speak: speakLine,
    cancel: cancelSpeech,
  } = useScriptSpeech();

  // Default character for "My Lines": auto-select logged-in Cast member's assigned role,
  // falling back to the first character in the script.
  const defaultCharacterId = useMemo(() => {
    if (assignedCharacterIds.length > 0) return assignedCharacterIds[0];
    return script?.characters?.[0]?.id || "";
  }, [assignedCharacterIds, script]);

  const [selectedCharacterId, setSelectedCharacterId] = useState<string>(defaultCharacterId);
  const [memorizeMode, setMemorizeMode] = useState<boolean>(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const characterById = useMemo(() => {
    const map = new Map<string, { id: string; scriptName: string; badgeColor: string }>();
    for (const c of script?.characters || []) {
      map.set(c.id, c);
    }
    return map;
  }, [script]);

  const characterNameById = useMemo(
    () => buildScriptCharacterNameMap(script?.characters || []),
    [script]
  );

  const rehearsalCharacters = useMemo(
    () =>
      (script?.characters || []).map((character) => ({
        id: character.id,
        label: character.scriptName,
      })),
    [script]
  );

  const visibleScenes = useMemo(() => {
    if (!script) return [];
    if (activeSceneId === "all") return script.scenes;
    return script.scenes.filter((s) => s.id === activeSceneId);
  }, [script, activeSceneId]);

  const rehearsalTimeline = useMemo(
    () => flattenScriptTimeline(visibleScenes),
    [visibleScenes]
  );

  const timelineIndexByKey = useMemo(() => {
    const result = new Map<string, number>();
    for (const entry of rehearsalTimeline) {
      result.set(
        getTimelineEntryKey(entry.sceneId, entry.element.id),
        entry.timelineIndex
      );
    }
    return result;
  }, [rehearsalTimeline]);

  const safeActiveTimelineIndex =
    rehearsalTimeline.length > 0
      ? Math.max(0, Math.min(activeTimelineIndex, rehearsalTimeline.length - 1))
      : -1;

  const activeTimelineEntry =
    safeActiveTimelineIndex >= 0
      ? rehearsalTimeline[safeActiveTimelineIndex] ?? null
      : null;

  const rehearsalEligibilityOptions = useMemo(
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
          rehearsalEligibilityOptions
        )
      : null;

  const nextTimelineIndex =
    safeActiveTimelineIndex >= 0
      ? findNextEligibleTimelineIndex(
          rehearsalTimeline,
          safeActiveTimelineIndex,
          rehearsalEligibilityOptions
        )
      : null;

  const activeTimelineKey = activeTimelineEntry
    ? getTimelineEntryKey(
        activeTimelineEntry.sceneId,
        activeTimelineEntry.element.id
      )
    : null;

  useEffect(() => {
    if (!followPlayback || !activeTimelineKey) return;

    blockRefs.current.get(activeTimelineKey)?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [activeTimelineKey, followPlayback]);

  const registerBlockRef = useCallback(
    (key: string, node: HTMLDivElement | null) => {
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
      if (index < 0 || index >= rehearsalTimeline.length) return;
      cancelSpeech();
      hapticLight();
      setActiveTimelineIndex(index);
    },
    [cancelSpeech, rehearsalTimeline.length]
  );

  const handlePreviousLine = useCallback(() => {
    if (previousTimelineIndex === null) return;
    selectTimelineIndex(previousTimelineIndex);
  }, [previousTimelineIndex, selectTimelineIndex]);

  const handleNextLine = useCallback(() => {
    if (nextTimelineIndex === null) return;
    selectTimelineIndex(nextTimelineIndex);
  }, [nextTimelineIndex, selectTimelineIndex]);

  const handleSceneFilterChange = useCallback(
    (sceneId: string) => {
      cancelSpeech();
      hapticLight();
      setActiveSceneId(sceneId);
      setActiveTimelineIndex(0);
    },
    [cancelSpeech]
  );

  const handleSelectedCharacterChange = useCallback(
    (characterId: string) => {
      cancelSpeech();
      hapticLight();

      const nextOptions = {
        ...rehearsalEligibilityOptions,
        selectedCharacterId: characterId,
      };
      const nextIndex = coerceActiveTimelineIndex(
        rehearsalTimeline,
        safeActiveTimelineIndex,
        nextOptions
      );

      setSelectedCharacterId(characterId);
      setRevealedIds({});
      if (nextIndex !== null) {
        setActiveTimelineIndex(nextIndex);
      }
    },
    [
      cancelSpeech,
      rehearsalEligibilityOptions,
      rehearsalTimeline,
      safeActiveTimelineIndex,
    ]
  );

  const handleCharacterVisibilityModeChange = useCallback(
    (mode: CharacterVisibilityMode) => {
      cancelSpeech();

      const nextOptions = {
        ...rehearsalEligibilityOptions,
        characterVisibilityMode: mode,
      };
      const nextIndex = coerceActiveTimelineIndex(
        rehearsalTimeline,
        safeActiveTimelineIndex,
        nextOptions
      );

      setCharacterVisibilityMode(mode);
      if (nextIndex !== null) {
        setActiveTimelineIndex(nextIndex);
      }
    },
    [
      cancelSpeech,
      rehearsalEligibilityOptions,
      rehearsalTimeline,
      safeActiveTimelineIndex,
    ]
  );

  const handleFrontMatterVisibilityModeChange = useCallback(
    (mode: FrontMatterVisibilityMode) => {
      cancelSpeech();

      const nextOptions = {
        ...rehearsalEligibilityOptions,
        frontMatterVisibilityMode: mode,
      };
      const nextIndex = coerceActiveTimelineIndex(
        rehearsalTimeline,
        safeActiveTimelineIndex,
        nextOptions
      );

      setFrontMatterVisibilityMode(mode);
      if (nextIndex !== null) {
        setActiveTimelineIndex(nextIndex);
      }
    },
    [
      cancelSpeech,
      rehearsalEligibilityOptions,
      rehearsalTimeline,
      safeActiveTimelineIndex,
    ]
  );

  const handleSkipSelectedCharacterChange = useCallback(
    (enabled: boolean) => {
      cancelSpeech();

      const nextOptions = {
        ...rehearsalEligibilityOptions,
        skipSelectedCharacter: enabled,
      };
      const nextIndex = coerceActiveTimelineIndex(
        rehearsalTimeline,
        safeActiveTimelineIndex,
        nextOptions
      );

      setSkipSelectedCharacter(enabled);
      if (nextIndex !== null) {
        setActiveTimelineIndex(nextIndex);
      }
    },
    [
      cancelSpeech,
      rehearsalEligibilityOptions,
      rehearsalTimeline,
      safeActiveTimelineIndex,
    ]
  );

  const handleReadLine = useCallback(() => {
    if (safeActiveTimelineIndex < 0) return;

    let readIndex = safeActiveTimelineIndex;
    let entry = rehearsalTimeline[readIndex];

    if (!entry) return;

    if (!isTimelineEntryEligible(entry, rehearsalEligibilityOptions)) {
      const nextEligibleIndex = findNextEligibleTimelineIndex(
        rehearsalTimeline,
        readIndex,
        rehearsalEligibilityOptions
      );

      if (nextEligibleIndex === null) return;

      readIndex = nextEligibleIndex;
      entry = rehearsalTimeline[readIndex];
      setActiveTimelineIndex(readIndex);
    }

    const speechText = getScriptElementSpeechText(
      entry.element,
      characterNameById
    );

    if (!speechText) return;

    hapticLight();

    speakLine(speechText, {
      onEnd: () => {
        if (!autoAdvance) return;

        const nextEligibleIndex = findNextEligibleTimelineIndex(
          rehearsalTimeline,
          readIndex,
          rehearsalEligibilityOptions
        );

        if (nextEligibleIndex !== null) {
          setActiveTimelineIndex(nextEligibleIndex);
        }
      },
    });
  }, [
    autoAdvance,
    characterNameById,
    rehearsalEligibilityOptions,
    rehearsalTimeline,
    safeActiveTimelineIndex,
    speakLine,
  ]);

  const selectedCharacter = selectedCharacterId
    ? characterById.get(selectedCharacterId) || null
    : null;

  const isPendingLicense = !script || script.licenseStatus === "pending";
  const resolvedDriveUrl = (script?.fallbackDriveUrl || fallbackDriveUrl || "").trim();

  const toggleViewMode = (mode: ScriptViewMode) => {
    cancelSpeech();
    hapticLight();
    setViewMode(mode);
  };

  const toggleLineReveal = (
    elementId: string
  ) => {
    hapticLight();
    setRevealedIds((previous) => ({
      ...previous,
      [elementId]:
        !previous[elementId],
    }));
  };

  const toggleMemorizeAll = () => {
    hapticLight();
    setMemorizeMode((previous) => {
      setRevealedIds({});
      return !previous;
    });
  };

  const enableMemorizeMode = () => {
    hapticLight();
    setMemorizeMode(true);
    setRevealedIds({});
  };

  // Pending license / missing script fallback state
  if (isPendingLicense) {
    return (
      <ScriptPendingLicenseCard
        productionTitle={productionTitle}
        resolvedDriveUrl={resolvedDriveUrl}
        isStaff={isStaff}
      />
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-[calc(env(safe-area-inset-bottom)+5.5rem)]">
      <div className="max-w-4xl mx-auto space-y-5">
        <ScriptReaderHeader
          productionId={productionId}
          productionTitle={productionTitle}
          script={script}
          viewMode={viewMode}
          activeSceneId={activeSceneId}
          onViewModeChange={toggleViewMode}
          onSceneChange={
            handleSceneFilterChange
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
                  handleSelectedCharacterChange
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

        <ScriptMyLinesView
          active={viewMode === "my_lines"}
          scenes={visibleScenes}
          characters={script.characters}
          assignedCharacterIds={
            assignedCharacterIds
          }
          selectedCharacterId={
            selectedCharacterId
          }
          characterById={characterById}
          attributionMap={attributionMap}
          memorizeMode={memorizeMode}
          revealedIds={revealedIds}
          onCharacterChange={
            handleSelectedCharacterChange
          }
          onToggleMemorizeAll={
            toggleMemorizeAll
          }
          onEnableMemorizeMode={
            enableMemorizeMode
          }
          onToggleLineReveal={
            toggleLineReveal
          }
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
            registerBlockRef={registerBlockRef}
            selectTimelineIndex={
              selectTimelineIndex
            }
          />
        )}

      </div>
    </div>
  );
}
