"use client";

import React, { useState } from "react";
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
import ScriptDraftToolbar from "./ScriptDraftToolbar";
import { exportScriptDocument } from "./downloadScriptDocument";
import { isNativeCapacitor } from "@/app/lib/capacitor-native";
import { useScriptDraftDocument } from "./useScriptDraftDocument";
import { useScriptDraftLossWarning } from "./useScriptDraftLossWarning";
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
  const [
    editingEnabled,
    setEditingEnabled,
  ] = useState(false);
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
    },
  } = useScriptRehearsalSession({
    script: activeScript,
    assignedCharacterIds,
  });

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

  // Pending license / missing script fallback state
  if (
    isPendingLicense ||
    !activeScript
  ) {
    return (
      <ScriptPendingLicenseCard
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
      className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-[calc(env(safe-area-inset-bottom)+5.5rem)]"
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
            handleSceneFilterChange(
              sceneId
            );
          }}
          draftToolbar={
            isStaff ? (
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
            ) : null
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
            handleSelectedCharacterChange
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
            editingEnabled={
              isStaff && editingEnabled
            }
            editingBlock={
              draft.editingBlock
            }
            characters={
              activeScript.characters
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
              selectTimelineIndex
            }
          />
        )}

      </div>
    </div>
  );
}
