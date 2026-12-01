"use client";

import React, { useCallback, useState } from "react";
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
import { useScriptRehearsalSession } from "./useScriptRehearsalSession";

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
  const [viewMode, setViewMode] =
    useState<ScriptViewMode>("full");
  const [memorizeMode, setMemorizeMode] =
    useState(false);
  const [revealedIds, setRevealedIds] =
    useState<Record<string, boolean>>({});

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
      handleSelectedCharacterChange:
        selectCharacter,
      handleSkipSelectedCharacterChange,
      registerBlockRef,
      selectTimelineIndex,
      setAutoAdvance,
      setFollowPlayback,
    },
  } = useScriptRehearsalSession({
    script,
    assignedCharacterIds,
  });

  const handleSelectedCharacterChange =
    useCallback(
      (characterId: string) => {
        selectCharacter(characterId);
        setRevealedIds({});
      },
      [selectCharacter]
    );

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
