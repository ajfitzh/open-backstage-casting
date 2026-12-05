"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Radio } from "lucide-react";
import type {
  CharacterCastAttributionMap,
  ShowScriptDocument,
  ScriptViewMode,
} from "@/src/types/script";
import { buildShowSlug } from "@/app/lib/script-helpers";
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
  deleteScriptCueFlagAction,
  updateLiveCaptionAction,
  upsertScriptCueFlagAction,
} from "@/app/actions/show-week";
import ScriptPendingLicenseCard from "./ScriptPendingLicenseCard";
import ScriptFullView from "./ScriptFullView";
import ScriptMyLinesView from "./ScriptMyLinesView";
import ScriptReaderHeader from "./ScriptReaderHeader";
import ScriptLineStepper from "./ScriptLineStepper";
import ScriptDraftToolbar from "./ScriptDraftToolbar";
import ScriptCallerBar from "./ScriptCallerBar";
import ScriptCueFlagPopover, {
  type ScriptCuePopoverTarget,
} from "./ScriptCueFlagPopover";
import { exportScriptDocument } from "./downloadScriptDocument";
import { isNativeCapacitor } from "@/app/lib/capacitor-native";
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

  const handleFireGo = useCallback(() => {
    if (!standbyCue) return;
    hapticLight();
    if (captionSyncEnabled) {
      pushCaptionForSceneLine(standbyCue.sceneId, standbyCue.lineIndex);
    }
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
    if (!isStaff || !callerModeEnabled || viewMode !== "full" || cuePopoverTarget) {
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
  }, [isStaff, callerModeEnabled, viewMode, cuePopoverTarget, handleFireGo]);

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
            callerModeEnabled={
              isStaff && callerModeEnabled
            }
            goCuesByAnchor={goByAnchor}
            warnMarkersByAnchor={warnByAnchor}
            cueStatesById={cueStatesById}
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
    </div>
  );
}
