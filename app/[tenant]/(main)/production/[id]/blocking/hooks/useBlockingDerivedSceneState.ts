"use client";

import { useMemo } from "react";
import { getActiveMicsForPositions } from "@/app/lib/blocking-export";
import {
  blockingStateToPositions,
  positionsToBlockingState,
  resolveBlockingAtLine,
} from "@/app/lib/blocking-script";
import { analyzeTrafficFlow } from "@/app/lib/traffic-flow";
import {
  applyBeatSetPieceStates,
  interpolateSetPieces,
} from "@/app/lib/set-piece-track";
import type {
  ActorMovementMetric,
  BlockingBeat,
  BlockingBoardClientProps,
  BlockingCastMember,
  SceneBlockingData,
  SceneScriptLineDto,
  VenueLightingRig,
  VenueStageProfile,
} from "../blocking-types";
import {
  DEFAULT_STAGE_CONFIG,
  areVenueStageProfilesEqual,
  clamp,
  evaluateSceneMovementMetrics,
  filterCastMembers,
  getActorColor,
  getStagePresetById,
  interpolateBlockingFrame,
  resolveBeatDurationSec,
  resolveIncomingFacingHints,
  sampleTimelineAtTime,
  setPieceToNormalized,
  venueStageProfileToArchitectureMeters,
} from "../blocking-math";

export interface UseBlockingDerivedSceneStateParams {
  activeScenes: BlockingBoardClientProps["initialScenes"];
  activeCast: BlockingCastMember[];
  castById: Map<string, BlockingCastMember>;
  selectedSceneId: number | null;
  sceneDataMap: Record<number, SceneBlockingData>;
  scriptLinesMap: Record<number, SceneScriptLineDto[]>;
  dirtySceneIds: Record<number, boolean>;
  beatIndex: number;
  playheadSec: number;
  isPlaying: boolean;
  isScrubbingTimeline: boolean;
  activeLineIndex: number;
  stageProfileDraft: Omit<VenueStageProfile, "defaultLightingRig">;
  venueDefaultRig: VenueLightingRig;
  savedVenueProfile: VenueStageProfile | null;
  initialVenueProfile: VenueStageProfile;
  sharedMicAssignments: Record<string, number>;
  castSearch: string;
  selectedPieceId: string | null;
  selectedActorId: string | null;
}

export function useBlockingDerivedSceneState({
  activeScenes,
  activeCast,
  castById,
  selectedSceneId,
  sceneDataMap,
  scriptLinesMap,
  dirtySceneIds,
  beatIndex,
  playheadSec,
  isPlaying,
  isScrubbingTimeline,
  activeLineIndex,
  stageProfileDraft,
  venueDefaultRig,
  savedVenueProfile,
  initialVenueProfile,
  sharedMicAssignments,
  castSearch,
  selectedPieceId,
  selectedActorId,
}: UseBlockingDerivedSceneStateParams) {
  const currentScene = useMemo(
    () => activeScenes.find((s) => s.id === selectedSceneId) ?? null,
    [activeScenes, selectedSceneId]
  );

  const currentData: SceneBlockingData | null = useMemo(() => {
    if (selectedSceneId === null) return null;
    return sceneDataMap[selectedSceneId] ?? null;
  }, [sceneDataMap, selectedSceneId]);

  const beats = useMemo(() => currentData?.beats ?? [], [currentData]);
  const safeBeatIndex = beats.length > 0 ? clamp(beatIndex, 0, beats.length - 1) : 0;
  const currentBeat: BlockingBeat | null = beats[safeBeatIndex] ?? null;
  const prevBeat: BlockingBeat | null =
    safeBeatIndex > 0 ? beats[safeBeatIndex - 1] ?? null : null;

  const rawStageConfig = currentData?.stageConfig ?? DEFAULT_STAGE_CONFIG;
  const stageConfig = useMemo(
    () => ({
      ...rawStageConfig,
      widthFt: stageProfileDraft.widthFeet,
      depthFt: stageProfileDraft.depthFeet,
    }),
    [rawStageConfig, stageProfileDraft.widthFeet, stageProfileDraft.depthFeet]
  );

  const sceneMovement = useMemo(
    () => evaluateSceneMovementMetrics(beats, stageConfig, castById),
    [beats, stageConfig, castById]
  );
  const sceneTimeline = sceneMovement.timeline;
  const clampedPlayheadSec = clamp(playheadSec, 0, sceneTimeline.totalDurationSec);

  const timelineSample = useMemo(
    () => sampleTimelineAtTime(sceneTimeline, clampedPlayheadSec),
    [sceneTimeline, clampedPlayheadSec]
  );

  const isContinuousTimelineActive =
    beats.length > 1 &&
    (isPlaying ||
      isScrubbingTimeline ||
      (timelineSample.progress > 0.001 &&
        timelineSample.beatIndex !== timelineSample.nextBeatIndex));

  const interpolatedBeatFrame = useMemo(() => {
    if (!isContinuousTimelineActive || beats.length <= 1) return null;
    const sampleBeatIndex = timelineSample.beatIndex;
    return interpolateBlockingFrame(
      beats[sampleBeatIndex] ?? null,
      beats[timelineSample.nextBeatIndex] ?? null,
      timelineSample.progress,
      resolveIncomingFacingHints(beats, sampleBeatIndex)
    );
  }, [isContinuousTimelineActive, beats, timelineSample]);

  const activeBeatDurationEstimate = useMemo(
    () =>
      resolveBeatDurationSec(
        currentBeat
          ? {
              durationSec: null,
              cueLine: currentBeat.cueLine,
              notes: currentBeat.notes,
            }
          : null
      ),
    [currentBeat]
  );

  const currentScriptLines = useMemo(() => {
    if (selectedSceneId === null) return [];
    return scriptLinesMap[selectedSceneId] ?? [];
  }, [scriptLinesMap, selectedSceneId]);

  const hasScriptLines = currentScriptLines.length > 0;
  const safeLineIndex = hasScriptLines
    ? clamp(activeLineIndex, 0, currentScriptLines.length - 1)
    : 0;
  const activeScriptLine = hasScriptLines
    ? currentScriptLines[safeLineIndex] ?? null
    : null;

  const defaultSceneBlockingState = useMemo(() => {
    if (!currentBeat || Object.keys(currentBeat.positions).length === 0) {
      return null;
    }
    return positionsToBlockingState(
      currentBeat.positions,
      castById,
      getActorColor
    );
  }, [currentBeat, castById]);

  const resolvedScriptBlocking = useMemo(() => {
    if (!hasScriptLines) return null;
    return resolveBlockingAtLine(
      currentScriptLines,
      safeLineIndex,
      defaultSceneBlockingState
    );
  }, [hasScriptLines, currentScriptLines, safeLineIndex, defaultSceneBlockingState]);

  const activePositions = useMemo(() => {
    if (hasScriptLines && resolvedScriptBlocking) {
      return blockingStateToPositions(resolvedScriptBlocking.blockingState);
    }
    return currentBeat?.positions ?? {};
  }, [hasScriptLines, resolvedScriptBlocking, currentBeat]);

  const displayPositions = useMemo(
    () => (interpolatedBeatFrame ? interpolatedBeatFrame.positions : activePositions),
    [interpolatedBeatFrame, activePositions]
  );

  const previousPositions = useMemo(() => {
    if (hasScriptLines && resolvedScriptBlocking) {
      if (!resolvedScriptBlocking.isKeyframeOnThisLine) return null;
      return resolvedScriptBlocking.previousBlockingState
        ? blockingStateToPositions(resolvedScriptBlocking.previousBlockingState)
        : null;
    }
    return prevBeat?.positions ?? null;
  }, [hasScriptLines, resolvedScriptBlocking, prevBeat]);

  const activeStagePreset = useMemo(
    () => getStagePresetById(stageProfileDraft.stagePresetId),
    [stageProfileDraft.stagePresetId]
  );

  const stageArchitectureMeters = useMemo(
    () => venueStageProfileToArchitectureMeters(stageProfileDraft),
    [stageProfileDraft]
  );

  const activeStageLabel = useMemo(() => {
    const presetBaseName = activeStagePreset.label.split(" (")[0] ?? activeStagePreset.label;
    const isExactPreset =
      Math.abs(stageProfileDraft.widthFeet - activeStagePreset.widthFt) < 0.05 &&
      Math.abs(stageProfileDraft.depthFeet - activeStagePreset.depthFt) < 0.05;
    return isExactPreset
      ? activeStagePreset.label
      : `${presetBaseName} (${stageProfileDraft.widthFeet}' × ${stageProfileDraft.depthFeet}')`;
  }, [activeStagePreset, stageProfileDraft.widthFeet, stageProfileDraft.depthFeet]);

  const activeVenueRig = useMemo<VenueLightingRig>(
    () => currentData?.rigConfig ?? venueDefaultRig,
    [currentData?.rigConfig, venueDefaultRig]
  );

  const baselineVenueProfile = useMemo<VenueStageProfile>(
    () => savedVenueProfile ?? initialVenueProfile,
    [savedVenueProfile, initialVenueProfile]
  );

  const currentVenueStageProfile = useMemo<VenueStageProfile>(
    () => ({
      ...stageProfileDraft,
      defaultLightingRig: activeVenueRig,
    }),
    [stageProfileDraft, activeVenueRig]
  );

  const hasVenueProfileChanges = useMemo(
    () => !areVenueStageProfilesEqual(currentVenueStageProfile, baselineVenueProfile),
    [currentVenueStageProfile, baselineVenueProfile]
  );

  const effectiveMicAssignments = useMemo(
    () => ({
      ...sharedMicAssignments,
      ...(currentData?.micAssignments || {}),
    }),
    [sharedMicAssignments, currentData]
  );

  const activeMics = useMemo(
    () =>
      getActiveMicsForPositions(
        displayPositions,
        effectiveMicAssignments,
        castById
      ),
    [displayPositions, effectiveMicAssignments, castById]
  );

  const isDirty = selectedSceneId !== null && Boolean(dirtySceneIds[selectedSceneId]);

  const filteredCast = useMemo(
    () => filterCastMembers(activeCast, castSearch),
    [activeCast, castSearch]
  );

  const selectedPiece = useMemo(
    () => currentData?.setPieces.find((p) => p.id === selectedPieceId) ?? null,
    [currentData, selectedPieceId]
  );

  const selectedActor = useMemo(
    () => (selectedActorId ? castById.get(selectedActorId) ?? null : null),
    [selectedActorId, castById]
  );

  const normalizedSetPieces = useMemo(() => {
    const basePieces = currentData?.setPieces ?? [];
    if (basePieces.length === 0) return [];
    const resolvePiecesAtBeat = (idx: number) => {
      let running = basePieces;
      for (let i = 0; i <= idx && i < beats.length; i += 1) {
        const ov = beats[i]?.setPieceStates;
        if (ov) running = applyBeatSetPieceStates(running, ov);
      }
      return running;
    };

    if (isContinuousTimelineActive && beats.length > 1) {
      const fromPieces = resolvePiecesAtBeat(timelineSample.beatIndex);
      const toPieces = resolvePiecesAtBeat(timelineSample.nextBeatIndex);
      return interpolateSetPieces(fromPieces, toPieces, timelineSample.progress, {
        stageConfig,
      }).map(setPieceToNormalized);
    }

    return resolvePiecesAtBeat(safeBeatIndex).map(setPieceToNormalized);
  }, [currentData, beats, isContinuousTimelineActive, timelineSample, safeBeatIndex, stageConfig]);

  const actorOpacities = useMemo(() => {
    if (!interpolatedBeatFrame) return null;
    const map: Record<string, number> = {};
    for (const [personId, pose] of Object.entries(interpolatedBeatFrame.actors)) {
      map[personId] = pose.opacity;
    }
    return map;
  }, [interpolatedBeatFrame]);

  const activeActorMovements = useMemo<Record<string, ActorMovementMetric>>(() => {
    if (isContinuousTimelineActive) {
      return sceneMovement.outgoingByBeat[timelineSample.beatIndex] ?? {};
    }
    const incoming = sceneMovement.incomingByBeat[safeBeatIndex] ?? {};
    const outgoing = sceneMovement.outgoingByBeat[safeBeatIndex] ?? {};
    const merged: Record<string, ActorMovementMetric> = { ...incoming };
    const tierRank: Record<ActorMovementMetric["paceTier"], number> = {
      stationary: 0,
      normal: 1,
      brisk: 2,
      sprint: 3,
    };
    for (const [personId, outMetric] of Object.entries(outgoing)) {
      const existing = merged[personId];
      if (!existing || tierRank[outMetric.paceTier] > tierRank[existing.paceTier]) {
        merged[personId] = outMetric;
      }
    }
    return merged;
  }, [
    isContinuousTimelineActive,
    sceneMovement.outgoingByBeat,
    sceneMovement.incomingByBeat,
    timelineSample.beatIndex,
    safeBeatIndex,
  ]);

  const trafficAnalysis = useMemo(() => {
    const actorNames: Record<string, string> = {};
    for (const member of activeCast) {
      actorNames[String(member.personId)] = member.roleName
        ? `${member.roleName} (${member.name})`
        : member.name;
    }
    return analyzeTrafficFlow(beats, stageArchitectureMeters, { actorNames });
  }, [beats, stageArchitectureMeters, activeCast]);

  return {
    currentScene,
    currentData,
    beats,
    safeBeatIndex,
    currentBeat,
    prevBeat,
    stageConfig,
    sceneMovement,
    sceneTimeline,
    clampedPlayheadSec,
    timelineSample,
    isContinuousTimelineActive,
    interpolatedBeatFrame,
    activeBeatDurationEstimate,
    currentScriptLines,
    hasScriptLines,
    safeLineIndex,
    activeScriptLine,
    defaultSceneBlockingState,
    resolvedScriptBlocking,
    activePositions,
    displayPositions,
    previousPositions,
    activeStagePreset,
    stageArchitectureMeters,
    activeStageLabel,
    activeVenueRig,
    baselineVenueProfile,
    currentVenueStageProfile,
    hasVenueProfileChanges,
    effectiveMicAssignments,
    activeMics,
    isDirty,
    filteredCast,
    selectedPiece,
    selectedActor,
    normalizedSetPieces,
    actorOpacities,
    activeActorMovements,
    trafficAnalysis,
  };
}
