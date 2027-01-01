"use client";

import React, { useMemo, useState } from "react";
import type { ScriptViewMode } from "@/src/types/script";
import { buildShowSlug } from "@/app/lib/script-helpers";
import { hapticLight } from "@/app/lib/haptics";
import ScriptPendingLicenseCard from "./ScriptPendingLicenseCard";
import ScriptPdfUploadDropzone from "./ScriptPdfUploadDropzone";
import ScriptFullView from "./ScriptFullView";
import ScriptMyLinesView from "./ScriptMyLinesView";
import ScriptReaderHeader from "./ScriptReaderHeader";
import ScriptLineStepper from "./ScriptLineStepper";
import ScriptCallerBar from "./ScriptCallerBar";
import ScriptCueFlagPopover from "./ScriptCueFlagPopover";
import ScriptOscBridgePopover from "./ScriptOscBridgePopover";
import ScriptRevisionDrawer from "./ScriptRevisionDrawer";
import ScriptMemorizeToolbar from "./ScriptMemorizeToolbar";
import ScriptColdReadToolbar from "./ScriptColdReadToolbar";
import ScriptVocalPracticePlayer from "./ScriptVocalPracticePlayer";
import ScriptLineReportModal, {
  type ScriptLineReportTarget,
} from "./ScriptLineReportModal";
import { exportScriptDocument } from "./downloadScriptDocument";
import { isNativeCapacitor } from "@/app/lib/capacitor-native";
import { extractVocalPracticeTracks } from "@/app/lib/script-vocal-practice";
import { useScriptDraftDocument } from "./useScriptDraftDocument";
import { useScriptDraftLossWarning } from "./useScriptDraftLossWarning";
import { useScriptRehearsalSession } from "./useScriptRehearsalSession";
import type { ScriptViewerClientProps } from "./viewer/types";
import { useScriptMemorization } from "./viewer/useScriptMemorization";
import { useScriptColdRead } from "./viewer/useScriptColdRead";
import { useScriptOscBridge } from "./viewer/useScriptOscBridge";
import { useScriptCueCalling } from "./viewer/useScriptCueCalling";
import { useScriptRevisions } from "./viewer/useScriptRevisions";
import { ScriptStaffToolbar } from "./viewer/ScriptStaffToolbar";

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
  const [viewMode, setViewMode] = useState<ScriptViewMode>("full");
  const [editingEnabled, setEditingEnabled] = useState(false);
  const [callerModeEnabled, setCallerModeEnabled] = useState(false);
  const [pdfImportOpen, setPdfImportOpen] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [reportTarget, setReportTarget] = useState<ScriptLineReportTarget | null>(null);
  const [reportToast, setReportToast] = useState<string | null>(null);

  const draft = useScriptDraftDocument(script);
  const activeScript = draft.document;
  useScriptDraftLossWarning(draft.isDirty);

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

  const oscBridge = useScriptOscBridge({ isStaff, callerModeEnabled });

  const memorization = useScriptMemorization({
    visibleScenes,
    selectedCharacterId,
    editingEnabled,
    activeTimelineEntry,
    nextTimelineIndex,
    onNextLine: handleNextLine,
  });

  const [coldReadEnabledMirror, setColdReadEnabledMirror] = useState(false);

  const cueCalling = useScriptCueCalling({
    tenant,
    productionId,
    resolvedShowSlug,
    isStaff,
    callerModeEnabled,
    viewMode,
    coldReadEnabled: coldReadEnabledMirror,
    oscPopoverOpen: oscBridge.oscPopoverOpen,
    activeScript,
    visibleScenes,
    characterById,
    activeTimelineEntry,
    rehearsalTimeline,
    initialCueFlags,
    dispatchOscCue: oscBridge.dispatchOscCue,
    selectTimelineIndex,
  });

  const coldRead = useScriptColdRead({
    activeScript,
    visibleScenes,
    selectedCharacterId,
    characterById,
    speechSupported,
    speechVoices,
    editingEnabled,
    shortcutsBlocked: Boolean(cueCalling.cuePopoverTarget) || oscBridge.oscPopoverOpen,
    speakLine,
    cancelSpeech,
    syncActiveTimelineIndex,
    onSelectedCharacterChange: handleSelectedCharacterChange,
  });

  const handleToggleColdRead = () => {
    setColdReadEnabledMirror(!coldRead.coldReadState.enabled);
    coldRead.handleToggleColdReadEnabled();
  };

  const revisionsHook = useScriptRevisions({
    tenant,
    productionId,
    script,
    activeScript,
    initialRevisions,
  });

  const vocalPracticeTracks = useMemo(
    () => extractVocalPracticeTracks(visibleScenes),
    [visibleScenes]
  );

  const isPendingLicense =
    !activeScript || activeScript.licenseStatus === "pending";

  const resolvedDriveUrl = (
    activeScript?.fallbackDriveUrl ||
    fallbackDriveUrl ||
    ""
  ).trim();

  const toggleViewMode = (mode: ScriptViewMode) => {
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
    coldRead.pauseColdReadSession();
    hapticLight();
    setEditingEnabled((previous) => {
      const next = !previous;
      if (!next) draft.stopEditing();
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
    coldRead.pauseColdReadSession();
    draft.reset();
    setEditingEnabled(false);
  };

  const handleExportDraft = async () => {
    if (!activeScript) return;
    setExportNotice(null);
    try {
      const result = await exportScriptDocument(activeScript, {
        preferClipboardFallback: isNativeCapacitor(),
      });
      if (result.method === "share") {
        setExportNotice({
          type: "success",
          text: "Script JSON opened in the share sheet.",
        });
      } else if (result.method === "clipboard") {
        setExportNotice({
          type: "success",
          text: "Script JSON copied to the clipboard. Paste it into a .json file to save it.",
        });
      } else if (result.method === "download") {
        setExportNotice({
          type: "success",
          text: "Script JSON download started.",
        });
      } else {
        setExportNotice({ type: "success", text: "Export cancelled." });
      }
    } catch {
      setExportNotice({
        type: "error",
        text: "Script export failed. Try again or use another browser.",
      });
    }
  };

  const handleSaveElement = (
    sceneId: string,
    elementId: string,
    patch: Parameters<typeof draft.updateElement>[2]
  ) => {
    draft.updateElement(sceneId, elementId, patch);
    draft.stopEditing();
  };

  if (isPendingLicense || !activeScript) {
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
      className={`min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-white p-4 sm:p-6 ${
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
            coldRead.resetColdReadToIdle();
            handleSceneFilterChange(sceneId);
          }}
          draftToolbar={
            isStaff ? (
              <ScriptStaffToolbar
                tenant={tenant}
                productionId={productionId}
                callerModeEnabled={callerModeEnabled}
                totalPlottedCues={cueCalling.sortedAllCues.length}
                revisionDiffEnabled={revisionsHook.revisionDiffEnabled}
                activeRevisionColor={revisionsHook.activeRevisionColor}
                activeRevisionSnapshot={revisionsHook.activeRevisionSnapshot}
                revisions={revisionsHook.revisions}
                selectedRevisionId={revisionsHook.selectedRevisionId}
                pendingDraftDiffCount={revisionsHook.pendingDraftDiff.lineDiffs.length}
                pdfImportOpen={pdfImportOpen}
                editingEnabled={editingEnabled}
                isDirty={draft.isDirty}
                canUndo={draft.canUndo}
                exportNotice={exportNotice}
                onToggleRevisionDiff={() =>
                  revisionsHook.setRevisionDiffEnabled((prev) => !prev)
                }
                onSelectRevisionId={revisionsHook.setSelectedRevisionId}
                onTogglePdfImport={() => setPdfImportOpen((prev) => !prev)}
                onOpenRevisionDrawer={() => revisionsHook.setRevisionDrawerOpen(true)}
                onToggleCallerMode={() => {
                  if (viewMode !== "full") setViewMode("full");
                  setCallerModeEnabled((prev) => !prev);
                }}
                onToggleEditing={toggleEditing}
                onUndo={() => {
                  cancelSpeech();
                  draft.undo();
                }}
                onReset={handleResetDraft}
                onExport={handleExportDraft}
              />
            ) : null
          }
          memorizeToolbar={
            <ScriptMemorizeToolbar
              state={memorization.effectiveMemorizationState}
              characters={activeScript.characters}
              progress={memorization.memorizationProgress}
              onToggleEnabled={memorization.handleToggleMemorizeEnabled}
              onCharacterChange={coldRead.handleColdReadCharacterChange}
              onLevelChange={memorization.handleMemorizeLevelChange}
              onPartialPercentChange={memorization.handleMemorizePartialPercentChange}
              onToggleRevealAll={memorization.handleToggleMemorizeRevealAll}
            />
          }
          coldReadToolbar={
            <ScriptColdReadToolbar
              state={coldRead.coldReadState}
              queueLength={coldRead.coldReadQueue.length}
              currentItem={coldRead.currentColdReadItem}
              currentSpeakerLabel={coldRead.currentColdReadSpeakerLabel}
              currentVoiceName={coldRead.currentColdReadVoice?.name ?? null}
              assignedVoiceCount={coldRead.assignedColdReadVoiceCount}
              speechSupported={speechSupported}
              characters={activeScript.characters}
              selectedCharacterId={selectedCharacterId}
              onToggleEnabled={handleToggleColdRead}
              onCharacterChange={coldRead.handleColdReadCharacterChange}
              onPlayPause={coldRead.handleColdReadPlayPause}
              onAdvanceTurn={coldRead.handleColdReadAdvanceTurn}
              onSkipPrevious={coldRead.handleColdReadSkipPrevious}
              onSkipNext={coldRead.handleColdReadSkipNext}
              onReplayCue={coldRead.handleColdReadReplayCue}
              onRestart={coldRead.handleColdReadRestart}
              onScopeModeChange={coldRead.handleColdReadScopeModeChange}
              onAdvanceModeChange={coldRead.handleColdReadAdvanceModeChange}
              onIncludeStageDirectionsChange={
                coldRead.handleColdReadIncludeStageDirectionsChange
              }
              onSpeechRateChange={coldRead.handleColdReadSpeechRateChange}
              onPacingMultiplierChange={coldRead.handleColdReadPacingMultiplierChange}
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
                  safeActiveTimelineIndex >= 0 ? safeActiveTimelineIndex + 1 : 0
                }
                total={rehearsalTimeline.length}
                canPrevious={previousTimelineIndex !== null}
                canNext={nextTimelineIndex !== null}
                followPlayback={followPlayback}
                autoAdvance={autoAdvance}
                skipSelectedCharacter={skipSelectedCharacter}
                speechSupported={speechSupported}
                speechSpeaking={speechSpeaking}
                canRead={Boolean(activeTimelineEntry)}
                characters={rehearsalCharacters}
                selectedCharacterId={selectedCharacterId}
                characterVisibilityMode={characterVisibilityMode}
                frontMatterVisibilityMode={frontMatterVisibilityMode}
                onPrevious={handlePreviousLine}
                onNext={handleNextLine}
                onRead={handleReadLine}
                onStop={cancelSpeech}
                onCharacterChange={coldRead.handleColdReadCharacterChange}
                onCharacterVisibilityModeChange={handleCharacterVisibilityModeChange}
                onFrontMatterVisibilityModeChange={handleFrontMatterVisibilityModeChange}
                onFollowPlaybackChange={setFollowPlayback}
                onAutoAdvanceChange={setAutoAdvance}
                onSkipSelectedCharacterChange={handleSkipSelectedCharacterChange}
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
          characters={activeScript.characters}
          assignedCharacterIds={assignedCharacterIds}
          selectedCharacterId={selectedCharacterId}
          characterById={characterById}
          attributionMap={attributionMap}
          onCharacterChange={coldRead.handleColdReadCharacterChange}
          memorizationState={memorization.effectiveMemorizationState}
          onToggleLinePeek={memorization.handleToggleMemorizeLinePeek}
          onToggleWordPeek={memorization.handleToggleMemorizeWordPeek}
          onSetLineMastery={memorization.handleSetMemorizeLineMastery}
          coldReadActiveElementId={coldRead.coldReadActiveElementId}
          coldReadStatus={coldRead.coldReadState.status}
        />

        {viewMode === "full" && (
          <ScriptFullView
            scenes={visibleScenes}
            timelineIndexByKey={timelineIndexByKey}
            activeTimelineIndex={safeActiveTimelineIndex}
            selectedCharacterId={selectedCharacterId}
            characterVisibilityMode={characterVisibilityMode}
            frontMatterVisibilityMode={frontMatterVisibilityMode}
            characterById={characterById}
            attributionMap={attributionMap}
            showSlug={resolvedShowSlug}
            hiddenCharacterLabel={
              selectedCharacter?.scriptName || "selected character"
            }
            editingEnabled={isStaff && editingEnabled}
            editingBlock={draft.editingBlock}
            characters={activeScript.characters}
            callerModeEnabled={isStaff && callerModeEnabled}
            goCuesByAnchor={cueCalling.goByAnchor}
            warnMarkersByAnchor={cueCalling.warnByAnchor}
            cueStatesById={cueCalling.cueStatesById}
            revisionDiffEnabled={revisionsHook.revisionDiffEnabled}
            activeRevisionColor={revisionsHook.activeRevisionColor}
            diffsByElementKey={revisionsHook.diffsByElementKey}
            cutLinesBySceneId={revisionsHook.cutLinesBySceneId}
            memorizationState={memorization.effectiveMemorizationState}
            onToggleLinePeek={memorization.handleToggleMemorizeLinePeek}
            onToggleWordPeek={memorization.handleToggleMemorizeWordPeek}
            onSetLineMastery={memorization.handleSetMemorizeLineMastery}
            coldReadActiveKey={coldRead.coldReadActiveKey}
            coldReadStatus={coldRead.coldReadState.status}
            coldReadActorRemainingMs={coldRead.coldReadState.actorRemainingMs}
            coldReadAdvanceMode={coldRead.coldReadState.advanceMode}
            onColdReadAdvance={coldRead.handleColdReadAdvanceTurn}
            onOpenCueEditor={
              isStaff
                ? (target) => {
                    cueCalling.setCueError(null);
                    cueCalling.setCuePopoverTarget(target);
                  }
                : undefined
            }
            onReportLine={
              tenant
                ? (target) => setReportTarget(target)
                : undefined
            }
            onStartEditing={draft.startEditing}
            onSaveElement={handleSaveElement}
            onCancelEditing={draft.stopEditing}
            registerBlockRef={registerBlockRef}
            selectTimelineIndex={cueCalling.handleSelectTimelineIndexWithCaption}
          />
        )}
      </div>

      {isStaff && callerModeEnabled && viewMode === "full" && (
        <ScriptCallerBar
          totalCues={cueCalling.sortedVisibleCues.length}
          firedCount={cueCalling.firedVisibleCount}
          standbyCue={cueCalling.standbyCue}
          nextCue={cueCalling.nextCue}
          captionSyncEnabled={cueCalling.captionSyncEnabled}
          captionBlackout={cueCalling.captionBlackout}
          captionsHref={
            tenant && productionId
              ? `/${tenant}/production/${productionId}/captions`
              : null
          }
          oscBridgeEnabled={oscBridge.oscSettings.enabled}
          oscBridgeStatus={oscBridge.oscStatus}
          onOpenOscBridge={() => oscBridge.setOscPopoverOpen(true)}
          onToggleCaptionSync={
            tenant && productionId ? cueCalling.handleToggleCaptionSync : undefined
          }
          onToggleCaptionBlackout={
            tenant && productionId
              ? cueCalling.handleToggleCaptionBlackout
              : undefined
          }
          onFireGo={cueCalling.handleFireGo}
          onResetFired={cueCalling.handleResetFiredCues}
          onJumpToCue={cueCalling.scrollToCue}
          onExportCsv={cueCalling.handleExportCueCsv}
        />
      )}

      {isStaff && cueCalling.cuePopoverTarget && (
        <ScriptCueFlagPopover
          target={cueCalling.cuePopoverTarget}
          saving={cueCalling.cueSaving}
          error={cueCalling.cueError}
          onSave={cueCalling.handleSaveCueFlag}
          onDelete={cueCalling.handleDeleteCueFlag}
          onClose={() => {
            if (!cueCalling.cueSaving) {
              cueCalling.setCuePopoverTarget(null);
              cueCalling.setCueError(null);
            }
          }}
        />
      )}

      {isStaff && oscBridge.oscPopoverOpen && (
        <ScriptOscBridgePopover
          settings={oscBridge.oscSettings}
          status={oscBridge.oscStatus}
          lastAckMessage={oscBridge.oscLastAck}
          onSaveSettings={oscBridge.handleSaveOscSettings}
          onTestPing={oscBridge.handleTestOscPing}
          onClose={() => oscBridge.setOscPopoverOpen(false)}
        />
      )}

      {isStaff && revisionsHook.revisionDrawerOpen && (
        <ScriptRevisionDrawer
          revisions={revisionsHook.revisions}
          pendingDiff={revisionsHook.pendingDraftDiff}
          characterNameMap={revisionsHook.characterNameMap}
          canPersist={Boolean(tenant && productionId)}
          onPublishRevision={revisionsHook.handlePublishRevision}
          onNotifyAffectedCast={revisionsHook.handleNotifyAffectedCast}
          onSelectRevision={(revId) => {
            revisionsHook.setSelectedRevisionId(revId);
            revisionsHook.setRevisionDiffEnabled(true);
          }}
          onClose={() => revisionsHook.setRevisionDrawerOpen(false)}
        />
      )}
      {tenant && reportTarget && (
        <ScriptLineReportModal
          tenant={tenant}
          productionId={productionId ? Number(productionId) : undefined}
          scriptSlug={resolvedShowSlug}
          showTitle={productionTitle || activeScript.showTitle}
          target={reportTarget}
          onClose={() => setReportTarget(null)}
          onSubmitted={() => {
            setReportTarget(null);
            setReportToast("Reported — thanks for catching that!");
            window.setTimeout(() => setReportToast(null), 3500);
          }}
        />
      )}

      {reportToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-emerald-500/40 bg-zinc-900/95 px-4 py-2.5 text-xs font-semibold text-emerald-200 shadow-2xl"
        >
          {reportToast}
        </div>
      )}
    </div>
  );
}
