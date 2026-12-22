"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { MusicXmlSyncState } from "@/app/lib/musicxml-sync";
import type { analyzeTrafficFlow } from "@/app/lib/traffic-flow";
import { estimateWordPlayheadIndex } from "@/app/lib/dialogue-clock";
import {
  clampChoreoBpm,
  type ChoreoDirection,
  type ChoreoMoveId,
  type ChoreoRippleOffset,
} from "@/app/lib/choreo-motion-helpers";
import BlockingStage2D from "../BlockingStage2D";
import BlockingTeleprompterPanel from "../BlockingTeleprompterPanel";
import BlockingChoreoPanel from "../BlockingChoreoPanel";
import { BlockingTransportBar } from "../BlockingToolbarAndTransport";
import { StageSpeechBubble } from "./StageSpeechBubble";
import { useSpeechSynthesisPreview } from "../hooks/useSpeechSynthesisPreview";
import type {
  BlockingBeat,
  BlockingStageConfig,
  NormalizedStageCoord,
  PlaybackPacingMode,
  PlaybackSpeed,
  SceneTimeline,
  StageViewMode,
  TimelineSample,
  VenueLightingRig,
} from "../blocking-types";
import type {
  buildStageActorMarkers,
  evaluateSceneMovementMetrics,
  interpolateBlockingFrame,
  setPieceToNormalized,
  venueStageProfileToArchitectureMeters,
} from "../blocking-math";

const BlockingStage3D = dynamic(() => import("../BlockingStage3D"), {
  ssr: false,
  loading: () => (
    <div className="relative w-full min-h-[58vh] h-[58vh] md:h-auto md:aspect-[100/65] md:min-h-[320px] bg-zinc-950 border border-zinc-800 rounded-2xl flex items-center justify-center text-xs text-zinc-400 shadow-xl">
      Loading 3D Stage...
    </div>
  ),
});

export interface BlockingStageWorkspaceProps {
  readThroughOpen: boolean;
  setReadThroughOpen: React.Dispatch<React.SetStateAction<boolean>>;
  stageViewMode: StageViewMode;
  setStageViewMode: React.Dispatch<React.SetStateAction<StageViewMode>>;
  initialViewMode: StageViewMode;
  initialBeatIndex: number;
  stageConfig: BlockingStageConfig;
  stageArchitectureMeters: ReturnType<typeof venueStageProfileToArchitectureMeters>;
  activeStageLabel: string;
  showFiveFootGrid: boolean;
  showTrafficHeatmap: boolean;
  trafficAnalysis: ReturnType<typeof analyzeTrafficFlow>;
  safeBeatIndex: number;
  interpolatedBeatFrame: ReturnType<typeof interpolateBlockingFrame> | null;
  currentBeat: BlockingBeat;
  activePlaybackBeat: BlockingBeat | null;
  activeVenueRig: VenueLightingRig;
  normalizedSetPieces: ReturnType<typeof setPieceToNormalized>[];
  stageActors: ReturnType<typeof buildStageActorMarkers>;
  selectedActorId: string | null;
  selectedPieceId: string | null;
  canEdit: boolean;
  isPlaying: boolean;
  isContinuousTimelineActive: boolean;
  choreoBeatRef: React.MutableRefObject<number>;
  effectiveChoreoPlaying: boolean;
  activeBeatBpm: number;
  choreoActiveCount: 1 | 2 | 3 | 4;
  selectedChoreoActorIds: string[];
  setSelectedChoreoActorIds: React.Dispatch<React.SetStateAction<string[]>>;
  isMuted: boolean;
  setIsMuted: React.Dispatch<React.SetStateAction<boolean>>;
  activeMusicXmlSync: MusicXmlSyncState | null;
  beats: BlockingBeat[];
  pacingMode: PlaybackPacingMode;
  sceneTimeline: SceneTimeline;
  isHoldingCue: boolean;
  playbackSpeed: PlaybackSpeed;
  setPlaybackSpeed: React.Dispatch<React.SetStateAction<PlaybackSpeed>>;
  timelineSample: TimelineSample;
  clampedPlayheadSec: number;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  stopAudio: () => void;
  setIsHoldingCue: React.Dispatch<React.SetStateAction<boolean>>;
  manualStopAtSecRef: React.MutableRefObject<number | null>;
  setIsScrubbingTimeline: React.Dispatch<React.SetStateAction<boolean>>;
  playheadRef: React.MutableRefObject<number>;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  selectBeatAndSyncScript: (targetBeatIndex: number) => void;
  sceneMovement: ReturnType<typeof evaluateSceneMovementMetrics>;
  jumpToBeat: (index: number) => void;
  advanceManualCue: () => void;
  resetPlayhead: () => void;
  handleChangePacingMode: (nextMode: PlaybackPacingMode) => void;
  handleSelectActor: (personId: string) => void;
  handleSelectPiece: (pieceId: string) => void;
  handleClearStageSelection: () => void;
  handleMoveActor: (personId: string, pos: NormalizedStageCoord) => void;
  handleRotateActor: (personId: string, angleDeg: number) => void;
  handleMovePiece: (pieceId: string, pos: NormalizedStageCoord) => void;
  handleMoveFixtureFocus: (fixtureId: string, pos: NormalizedStageCoord) => void;
  handleActorDragEnd: (personId: string) => void;
  handleActorRotateEnd: (personId: string) => void;
  handlePieceDragEnd: (pieceId: string) => void;
  handleFixtureFocusDragEnd: (fixtureId: string) => void;
  handleDropActor: (personId: string, pos: NormalizedStageCoord) => void;
  handleTogglePlayPause: () => void;
  handleToggleChoreoPlay: () => void;
  handleToggleChoreoActorId: (personId: string) => void;
  handleApplyBulkChoreo: (options: {
    move: ChoreoMoveId;
    direction: ChoreoDirection;
    rippleStep: ChoreoRippleOffset;
  }) => void;
  updateCurrentBeat: (patch: Partial<BlockingBeat>) => void;
  musicXmlSync?: MusicXmlSyncState;
}

export function BlockingStageWorkspace({
  readThroughOpen,
  setReadThroughOpen,
  stageViewMode,
  setStageViewMode,
  initialViewMode,
  initialBeatIndex,
  stageConfig,
  stageArchitectureMeters,
  activeStageLabel,
  showFiveFootGrid,
  showTrafficHeatmap,
  trafficAnalysis,
  safeBeatIndex,
  interpolatedBeatFrame,
  currentBeat,
  activePlaybackBeat,
  activeVenueRig,
  normalizedSetPieces,
  stageActors,
  selectedActorId,
  selectedPieceId,
  canEdit,
  isPlaying,
  isContinuousTimelineActive,
  choreoBeatRef,
  effectiveChoreoPlaying,
  activeBeatBpm,
  choreoActiveCount,
  selectedChoreoActorIds,
  setSelectedChoreoActorIds,
  isMuted,
  setIsMuted,
  activeMusicXmlSync,
  beats,
  pacingMode,
  sceneTimeline,
  isHoldingCue,
  playbackSpeed,
  setPlaybackSpeed,
  timelineSample,
  clampedPlayheadSec,
  setIsPlaying,
  stopAudio,
  setIsHoldingCue,
  manualStopAtSecRef,
  setIsScrubbingTimeline,
  playheadRef,
  setPlayheadSec,
  selectBeatAndSyncScript,
  sceneMovement,
  jumpToBeat,
  advanceManualCue,
  resetPlayhead,
  handleChangePacingMode,
  handleSelectActor,
  handleSelectPiece,
  handleClearStageSelection,
  handleMoveActor,
  handleRotateActor,
  handleMovePiece,
  handleMoveFixtureFocus,
  handleActorDragEnd,
  handleActorRotateEnd,
  handlePieceDragEnd,
  handleFixtureFocusDragEnd,
  handleDropActor,
  handleTogglePlayPause,
  handleToggleChoreoPlay,
  handleToggleChoreoActorId,
  handleApplyBulkChoreo,
  updateCurrentBeat,
  musicXmlSync,
}: BlockingStageWorkspaceProps) {
  const [bubblesEnabled, setBubblesEnabled] = useState(true);
  const [readAloudEnabled, setReadAloudEnabled] = useState(false);
  const [ttsWordIndex, setTtsWordIndex] = useState<number | undefined>(undefined);

  const activeBeatForSpeech = activePlaybackBeat ?? currentBeat;
  const activeBeatIndexForSpeech = isContinuousTimelineActive
    ? timelineSample.beatIndex
    : safeBeatIndex;
  const activeBeatTiming = sceneTimeline.beats[activeBeatIndexForSpeech];
  const elapsedInBeatSec = Math.max(
    0,
    clampedPlayheadSec - (activeBeatTiming?.startTimeSec ?? 0)
  );

  const activeSpeech = useMemo(() => {
    const rawCue = (activeBeatForSpeech?.cueLine ?? "").trim();
    if (!rawCue) return null;
    const match = rawCue.match(/^([A-Z][A-Z0-9\s.'-]{1,28}):\s*(.+)$/);
    const characterName = match ? match[1].trim() : activeBeatForSpeech?.label || "Cue";
    const lineText = match ? match[2].trim() : rawCue;
    // Skip pure stage directions in brackets like "[ENTER ...]"
    if (/^\[.*\]$/.test(lineText)) return null;

    const normalizedSpeaker = characterName.toLowerCase();
    const matchedActor = stageActors.find(
      (a) =>
        (a.roleName && a.roleName.toLowerCase().includes(normalizedSpeaker)) ||
        a.name.toLowerCase().includes(normalizedSpeaker)
    );
    const x = matchedActor ? matchedActor.position.x * 100 : 50;
    const y = matchedActor ? matchedActor.position.z * 100 : 22;

    return {
      characterName,
      lineText,
      x,
      y,
      lineKey: `${activeBeatForSpeech.id}:${lineText}`,
    };
  }, [activeBeatForSpeech, stageActors]);

  const activeWordIndex = useMemo(() => {
    if (!activeSpeech) return undefined;
    if (readAloudEnabled && typeof ttsWordIndex === "number") return ttsWordIndex;
    return estimateWordPlayheadIndex(activeSpeech.lineText, elapsedInBeatSec);
  }, [activeSpeech, readAloudEnabled, ttsWordIndex, elapsedInBeatSec]);

  useSpeechSynthesisPreview({
    enabled: readAloudEnabled,
    isPlaying,
    text: activeSpeech?.lineText ?? null,
    lineKey: activeSpeech?.lineKey ?? null,
    rate: playbackSpeed,
    onWordBoundary: setTtsWordIndex,
  });

  return (
    <div
      className={
        readThroughOpen
          ? "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px] gap-3 items-start"
          : "flex flex-col gap-3"
      }
    >
      <div className="flex flex-col gap-3 min-w-0">
        {/* 2D TOP-DOWN OR 3D PROSCENIUM STAGE CANVAS */}
        <div className="relative">
        {stageViewMode === "3d" ? (
          <BlockingStage3D
            stageConfig={stageConfig}
            stageArchitecture={stageArchitectureMeters}
            stagePresetLabel={activeStageLabel}
            showFiveFootGrid={showFiveFootGrid}
            showTrafficHeatmap={showTrafficHeatmap}
            trafficAnalysis={trafficAnalysis}
            activeBeatIndex={safeBeatIndex}
            lightingZones={
              interpolatedBeatFrame
                ? interpolatedBeatFrame.lightingZones
                : currentBeat.lightingZones
            }
            venueRig={activeVenueRig}
            fixtureOverrides={currentBeat.fixtureOverrides}
            setPieces={normalizedSetPieces}
            actors={stageActors}
            selectedActorId={selectedActorId}
            selectedPieceId={selectedPieceId}
            canEdit={canEdit}
            isPlaying={isPlaying}
            isScrubbing={isContinuousTimelineActive}
            choreoBeatRef={choreoBeatRef}
            choreoIsPlaying={effectiveChoreoPlaying}
            choreoBpm={activeBeatBpm}
            selectedActorIds={selectedChoreoActorIds}
            onSelectActor={handleSelectActor}
            onSelectPiece={handleSelectPiece}
            onClearSelection={handleClearStageSelection}
            onMoveActor={handleMoveActor}
            onRotateActor={handleRotateActor}
            onMovePiece={handleMovePiece}
            onMoveFixtureFocus={handleMoveFixtureFocus}
            onActorDragEnd={handleActorDragEnd}
            onActorRotateEnd={handleActorRotateEnd}
            onPieceDragEnd={handlePieceDragEnd}
            onFixtureFocusDragEnd={handleFixtureFocusDragEnd}
            onSwitchTo2D={() => setStageViewMode("2d")}
            onTogglePlayPause={handleTogglePlayPause}
            onRestart={() => jumpToBeat(initialBeatIndex)}
            isMuted={isMuted}
            onToggleMute={() => setIsMuted((m) => !m)}
            activeBeatLabel={activePlaybackBeat?.label || currentBeat.label}
            activeBeatCount={choreoActiveCount}
            hasSyncedMusic={Boolean(activeMusicXmlSync)}
          />
        ) : (
          <BlockingStage2D
            stageConfig={stageConfig}
            stageDimensionsMeters={stageArchitectureMeters}
            showFiveFootGrid={showFiveFootGrid}
            showTrafficHeatmap={showTrafficHeatmap}
            trafficAnalysis={trafficAnalysis}
            activeBeatIndex={safeBeatIndex}
            isScrubbing={isContinuousTimelineActive}
            lightingZones={
              interpolatedBeatFrame
                ? interpolatedBeatFrame.lightingZones
                : currentBeat.lightingZones
            }
            setPieces={normalizedSetPieces}
            actors={stageActors}
            selectedPieceId={selectedPieceId}
            canEdit={canEdit}
            isPlaying={isPlaying}
            onSelectActor={handleSelectActor}
            onSelectPiece={handleSelectPiece}
            onClearSelection={handleClearStageSelection}
            onMoveActor={handleMoveActor}
            onMovePiece={handleMovePiece}
            onActorDragEnd={handleActorDragEnd}
            onPieceDragEnd={handlePieceDragEnd}
            onDropActor={handleDropActor}
          />
        )}
        {bubblesEnabled && activeSpeech && (
          <StageSpeechBubble
            characterName={activeSpeech.characterName}
            lineText={activeSpeech.lineText}
            activeWordIndex={activeWordIndex}
            x={activeSpeech.x}
            y={activeSpeech.y}
          />
        )}
        </div>

        <BlockingTransportBar
          beats={beats}
          pacingMode={pacingMode}
          advanceManualCue={advanceManualCue}
          togglePlayPause={handleTogglePlayPause}
          sceneTimeline={sceneTimeline}
          isHoldingCue={isHoldingCue}
          isPlaying={isPlaying}
          resetPlayhead={resetPlayhead}
          handleChangePacingMode={handleChangePacingMode}
          playbackSpeed={playbackSpeed}
          setPlaybackSpeed={setPlaybackSpeed}
          readThroughOpen={readThroughOpen}
          setReadThroughOpen={setReadThroughOpen}
          isContinuousTimelineActive={isContinuousTimelineActive}
          timelineSample={timelineSample}
          safeBeatIndex={safeBeatIndex}
          clampedPlayheadSec={clampedPlayheadSec}
          setIsPlaying={setIsPlaying}
          stopAudio={stopAudio}
          setIsHoldingCue={setIsHoldingCue}
          manualStopAtSecRef={manualStopAtSecRef}
          setIsScrubbingTimeline={setIsScrubbingTimeline}
          playheadRef={playheadRef}
          setPlayheadSec={setPlayheadSec}
          selectBeatAndSyncScript={selectBeatAndSyncScript}
          sceneMovement={sceneMovement}
          jumpToBeat={jumpToBeat}
          musicXmlSync={musicXmlSync}
          bubblesEnabled={bubblesEnabled}
          onToggleBubbles={() => setBubblesEnabled((v) => !v)}
          readAloudEnabled={readAloudEnabled}
          onToggleReadAloud={() => {
            setTtsWordIndex(undefined);
            setReadAloudEnabled((v) => !v);
          }}
        />

        <BlockingChoreoPanel
          currentBeat={activePlaybackBeat ?? currentBeat}
          stageActors={stageActors}
          canEdit={canEdit}
          choreoIsPlaying={effectiveChoreoPlaying}
          activeCount={choreoActiveCount}
          selectedActorIds={selectedChoreoActorIds}
          onToggleChoreoPlay={handleToggleChoreoPlay}
          onChangeBeatBpm={(bpm) => updateCurrentBeat({ bpm: clampChoreoBpm(bpm) })}
          onChangeBeatCountNotes={(countNotes) => updateCurrentBeat({ countNotes })}
          onChangeBeatReferenceVideoUrl={(referenceVideoUrl) =>
            updateCurrentBeat({ referenceVideoUrl })
          }
          onToggleSelectActorId={handleToggleChoreoActorId}
          onSelectAllActors={() =>
            setSelectedChoreoActorIds(stageActors.map((a) => a.personId))
          }
          onClearSelectedActors={() => setSelectedChoreoActorIds([])}
          onApplyBulkChoreo={handleApplyBulkChoreo}
          defaultExpanded={initialViewMode === "3d"}
        />
      </div>

      {readThroughOpen && (
        <BlockingTeleprompterPanel
          beats={beats}
          timeline={sceneTimeline}
          activeBeatIndex={
            isContinuousTimelineActive
              ? timelineSample.beatIndex
              : safeBeatIndex
          }
          beatProgress={
            isContinuousTimelineActive
              ? timelineSample.progress
              : sceneTimeline.totalDurationSec > 0 &&
                clampedPlayheadSec >= sceneTimeline.totalDurationSec - 0.01
              ? 1
              : 0
          }
          playheadSec={clampedPlayheadSec}
          movementMetrics={sceneMovement}
          pacingMode={pacingMode}
          isPlaying={isPlaying}
          isHoldingCue={isHoldingCue}
          onJumpToBeat={jumpToBeat}
          onAdvanceManualCue={advanceManualCue}
          onClose={() => setReadThroughOpen(false)}
        />
      )}
    </div>
  );
}
