"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type MusicXmlSyncState,
  applyMusicXmlTimingsToBeats,
  resolveMusicXmlAssetIdFromSync,
  resolveMusicXmlPlaybackOffsetSec,
} from "@/app/lib/musicxml-sync";
import {
  WebAudioMidiPlayer,
  parseMusicXmlToMidiScore,
} from "@/app/lib/midi-player";
import {
  assignChoreoToActorGroup,
  clampChoreoBpm,
  getMusicalCountNumber,
  type ChoreoDirection,
  type ChoreoMoveId,
  type ChoreoRippleOffset,
} from "@/app/lib/choreo-motion-helpers";
import { THREE_JOLLY_PIGEONS_MUSICXML } from "../demo-she-stoops";
import type {
  ActorMovementMetric,
  BlockingBeat,
  BlockingCastMember,
  PlaybackSpeed,
  SaveToastState,
  SceneBlockingData,
  SceneTimeline,
  ShowMusicalCueOption,
  StagePercentPosition,
  TimelineSample,
} from "../blocking-types";
import {
  buildStageActorMarkers,
  clamp,
  interpolateBlockingFrame,
  resolvePhraseBeatAtPlayhead,
  sampleTimelineAtTime,
} from "../blocking-math";

export interface UseBlockingChoreoAndMusicParams {
  tenant: string;
  productionId: number;
  showSlug?: string;
  showMusicalCues: ShowMusicalCueOption[];
  isDemoMode: boolean;
  canEdit: boolean;
  currentData: SceneBlockingData | null;
  beats: BlockingBeat[];
  currentBeat: BlockingBeat | null;
  safeBeatIndex: number;
  sceneTimeline: SceneTimeline;
  clampedPlayheadSec: number;
  timelineSample: TimelineSample;
  isContinuousTimelineActive: boolean;
  interpolatedBeatFrame: ReturnType<typeof interpolateBlockingFrame> | null;
  displayPositions: Record<string, StagePercentPosition>;
  previousPositions: Record<string, StagePercentPosition> | null;
  castById: Map<string, BlockingCastMember>;
  effectiveMicAssignments: Record<string, number>;
  highlightedSet: Set<string>;
  selectedActorId: string | null;
  actorOpacities: Record<string, number> | null;
  activeActorMovements: Record<string, ActorMovementMetric>;
  isPlaying: boolean;
  isMuted: boolean;
  isScrubbingTimeline: boolean;
  playbackSpeed: PlaybackSpeed;
  playheadRef: React.MutableRefObject<number>;
  manualStopAtSecRef: React.MutableRefObject<number | null>;
  choreoBeatRef: React.MutableRefObject<number>;
  togglePlayPause: () => void;
  stopAudio: () => void;
  selectBeatAndSyncScript: (targetBeatIndex: number) => void;
  updateCurrentData: (updater: (prev: SceneBlockingData) => SceneBlockingData) => void;
  updateCurrentBeat: (patch: Partial<BlockingBeat>) => void;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setIsHoldingCue: React.Dispatch<React.SetStateAction<boolean>>;
  setIsScrubbingTimeline: React.Dispatch<React.SetStateAction<boolean>>;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  setSaveToast: React.Dispatch<React.SetStateAction<SaveToastState | null>>;
}

export function useBlockingChoreoAndMusic({
  tenant,
  productionId,
  showSlug,
  showMusicalCues,
  isDemoMode,
  canEdit,
  currentData,
  beats,
  currentBeat,
  safeBeatIndex,
  sceneTimeline,
  clampedPlayheadSec,
  timelineSample,
  isContinuousTimelineActive,
  interpolatedBeatFrame,
  displayPositions,
  previousPositions,
  castById,
  effectiveMicAssignments,
  highlightedSet,
  selectedActorId,
  actorOpacities,
  activeActorMovements,
  isPlaying,
  isMuted,
  isScrubbingTimeline,
  playbackSpeed,
  playheadRef,
  manualStopAtSecRef,
  choreoBeatRef,
  togglePlayPause,
  stopAudio,
  selectBeatAndSyncScript,
  updateCurrentData,
  updateCurrentBeat,
  setIsPlaying,
  setIsHoldingCue,
  setIsScrubbingTimeline,
  setPlayheadSec,
  setSaveToast,
}: UseBlockingChoreoAndMusicParams) {
  // Milestone D4: Procedural Ensemble Choreography, BPM Clock & Synced MusicXML Audio
  const [choreoIsPlaying, setChoreoIsPlaying] = useState(false);
  const [choreoActiveCount, setChoreoActiveCount] = useState<1 | 2 | 3 | 4>(1);
  const [selectedChoreoActorIds, setSelectedChoreoActorIds] = useState<string[]>([]);
  const activePlaybackBeat = isContinuousTimelineActive
    ? (beats[timelineSample.beatIndex] ?? currentBeat)
    : currentBeat;
  const activeBeatBpm = clampChoreoBpm(activePlaybackBeat?.bpm);
  const effectiveChoreoPlaying = choreoIsPlaying || isPlaying;

  // Synced Web Audio MusicXML player (pre-loaded whenever the active scene has a MusicXML sync)
  const midiPlayerRef = useRef<WebAudioMidiPlayer | null>(null);
  const [loadedMusicScoreKey, setLoadedMusicScoreKey] = useState<string | null>(null);
  const activeMusicXmlSync = currentData?.musicXmlSync ?? null;
  const activeMusicAssetId = useMemo(
    () => resolveMusicXmlAssetIdFromSync(activeMusicXmlSync, showMusicalCues),
    [activeMusicXmlSync, showMusicalCues]
  );
  const expectedMusicScoreKey =
    activeMusicXmlSync && activeMusicAssetId
      ? `${isDemoMode ? "demo" : tenant}:${showSlug || productionId}:${activeMusicAssetId}`
      : null;
  const activeMusicScoreReady =
    expectedMusicScoreKey !== null && loadedMusicScoreKey === expectedMusicScoreKey;

  // Dispose WebAudioMidiPlayer cleanly on unmount
  useEffect(() => {
    return () => {
      midiPlayerRef.current?.dispose();
      midiPlayerRef.current = null;
    };
  }, []);

  // Pre-load & parse the active scene's MusicXML score so audio starts instantly on Play
  useEffect(() => {
    if (!activeMusicXmlSync || !activeMusicAssetId || !expectedMusicScoreKey) {
      midiPlayerRef.current?.stop();
      return;
    }

    let cancelled = false;

    const loadXmlIntoPlayer = (xmlText: string) => {
      if (cancelled) return;
      const parsedScore = parseMusicXmlToMidiScore(xmlText);
      if (parsedScore.notes.length === 0) return;
      if (!midiPlayerRef.current) {
        midiPlayerRef.current = new WebAudioMidiPlayer();
      }
      midiPlayerRef.current.load(parsedScore, false);
      setLoadedMusicScoreKey(expectedMusicScoreKey);
    };

    // Fast path: inline XML (demo fixture or pre-attached cue)
    const inlineCue = showMusicalCues.find(
      (c) => c.assetId === activeMusicAssetId && c.inlineXml
    );
    const inlineXml =
      inlineCue?.inlineXml ??
      (isDemoMode && activeMusicAssetId === "three-jolly-pigeons"
        ? THREE_JOLLY_PIGEONS_MUSICXML
        : null);

    if (inlineXml) {
      void Promise.resolve(inlineXml).then((xmlText) => loadXmlIntoPlayer(xmlText));
      return () => {
        cancelled = true;
        midiPlayerRef.current?.pause();
      };
    }

    if (!showSlug) {
      return () => {
        cancelled = true;
      };
    }

    const url = `/api/shows/${encodeURIComponent(showSlug)}/music/${encodeURIComponent(
      activeMusicAssetId
    )}?tenant=${encodeURIComponent(tenant)}`;

    fetch(url, { credentials: "same-origin" })
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((xmlText) => loadXmlIntoPlayer(xmlText))
      .catch(() => {
        // Non-fatal: blocking playback still works silently if score fetch fails
      });

    return () => {
      cancelled = true;
      midiPlayerRef.current?.pause();
    };
  }, [
    activeMusicXmlSync,
    activeMusicAssetId,
    expectedMusicScoreKey,
    isDemoMode,
    tenant,
    showSlug,
    showMusicalCues,
  ]);

  // Synchronously unlock Web Audio on Spacebar shortcuts as well as button clicks
  useEffect(() => {
    const unlockOnSpace = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        if (!midiPlayerRef.current) {
          midiPlayerRef.current = new WebAudioMidiPlayer();
        }
        midiPlayerRef.current.unlock();
      }
    };
    window.addEventListener("keydown", unlockOnSpace, true);
    return () => window.removeEventListener("keydown", unlockOnSpace, true);
  }, []);

  const handleTogglePlayPause = useCallback(() => {
    if (!midiPlayerRef.current) {
      midiPlayerRef.current = new WebAudioMidiPlayer();
    }
    midiPlayerRef.current.unlock();
    togglePlayPause();
  }, [togglePlayPause]);

  const handleToggleChoreoPlay = useCallback(() => {
    if (!midiPlayerRef.current) {
      midiPlayerRef.current = new WebAudioMidiPlayer();
    }
    midiPlayerRef.current.unlock();
    if (isPlaying) {
      togglePlayPause();
      setChoreoIsPlaying(false);
      return;
    }
    setChoreoIsPlaying((prev) => !prev);
  }, [isPlaying, togglePlayPause]);

  // Keep WebAudioMidiPlayer locked to timeline playhead / Play BPM + mute + speed
  useEffect(() => {
    const player = midiPlayerRef.current;
    if (!player || !activeMusicScoreReady || !activeMusicXmlSync) return;

    const beatHasDirectAudio = Boolean(activePlaybackBeat?.audioUrl?.trim());
    const shouldPlayMusic =
      effectiveChoreoPlaying && !isMuted && !isScrubbingTimeline && !beatHasDirectAudio;

    if (!shouldPlayMusic) {
      if (player.getIsPlaying()) {
        player.pause();
      }
      return;
    }

    const targetRate = isPlaying ? playbackSpeed : 1;
    player.setPlaybackRate(targetRate);

    const referenceSec = isPlaying
      ? clampedPlayheadSec
      : (sceneTimeline.beats[safeBeatIndex]?.startTimeSec ?? clampedPlayheadSec);

    const scoreOffsetSec = resolveMusicXmlPlaybackOffsetSec(
      sceneTimeline.beats,
      activeMusicXmlSync,
      referenceSec
    );

    if (scoreOffsetSec === null) {
      if (player.getIsPlaying()) {
        player.pause();
      }
      return;
    }

    if (!player.getIsPlaying()) {
      void player.play(scoreOffsetSec);
    } else if (isPlaying && Math.abs(player.getPositionSec() - scoreOffsetSec) > 0.38) {
      player.seek(scoreOffsetSec);
    }
  }, [
    activeMusicScoreReady,
    activeMusicXmlSync,
    effectiveChoreoPlaying,
    isPlaying,
    isMuted,
    isScrubbingTimeline,
    playbackSpeed,
    clampedPlayheadSec,
    safeBeatIndex,
    sceneTimeline.beats,
    activePlaybackBeat?.audioUrl,
  ]);

  useEffect(() => {
    if (!effectiveChoreoPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let lastCount: 1 | 2 | 3 | 4 = getMusicalCountNumber(choreoBeatRef.current);

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      if (isPlaying) {
        choreoBeatRef.current = resolvePhraseBeatAtPlayhead(
          beats,
          sceneTimeline,
          playheadRef.current
        );
      } else {
        choreoBeatRef.current += dtSec * (activeBeatBpm / 60);
      }
      const nextCount = getMusicalCountNumber(choreoBeatRef.current);
      if (nextCount !== lastCount) {
        lastCount = nextCount;
        setChoreoActiveCount(nextCount);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    effectiveChoreoPlaying,
    isPlaying,
    activeBeatBpm,
    beats,
    sceneTimeline,
    playheadRef,
    choreoBeatRef,
    setChoreoActiveCount,
  ]);

  // While timeline is not playing, keep choreo phase and displayed count in sync with playhead seeks/scrubs
  useEffect(() => {
    if (isPlaying) return;
    if (choreoIsPlaying && !isScrubbingTimeline) return;
    choreoBeatRef.current = resolvePhraseBeatAtPlayhead(
      beats,
      sceneTimeline,
      clampedPlayheadSec
    );
    const nextCount = getMusicalCountNumber(choreoBeatRef.current);
    setChoreoActiveCount(nextCount);
  }, [
    isPlaying,
    choreoIsPlaying,
    isScrubbingTimeline,
    clampedPlayheadSec,
    beats,
    sceneTimeline,
    choreoBeatRef,
    setChoreoActiveCount,
  ]);

  const handleToggleChoreoActorId = useCallback((personId: string) => {
    setSelectedChoreoActorIds((prev) =>
      prev.includes(personId) ? prev.filter((id) => id !== personId) : [...prev, personId]
    );
  }, []);

  const handleApplyBulkChoreo = useCallback(
    (options: {
      move: ChoreoMoveId;
      direction: ChoreoDirection;
      rippleStep: ChoreoRippleOffset;
    }) => {
      if (!currentBeat || selectedChoreoActorIds.length === 0) return;
      const nextPositions = assignChoreoToActorGroup(
        currentBeat.positions,
        selectedChoreoActorIds,
        options
      );
      updateCurrentBeat({ positions: nextPositions });
    },
    [currentBeat, selectedChoreoActorIds, updateCurrentBeat]
  );

  const stageActors = useMemo(() => {
    const markers = buildStageActorMarkers({
      activePositions: displayPositions,
      previousPositions: isContinuousTimelineActive ? null : previousPositions,
      castById,
      effectiveMicAssignments,
      highlightedSet,
      selectedActorId,
      canEdit,
      facingAngles: interpolatedBeatFrame?.facingAngles ?? null,
      actorOpacities,
      actorMovements: activeActorMovements,
    });
    const beatPositions = activePlaybackBeat?.positions;
    if (!beatPositions) return markers;
    return markers.map((marker) => {
      const pos = beatPositions[marker.personId];
      if (!pos) return marker;
      return {
        ...marker,
        choreoMove: pos.choreoMove,
        choreoDirection: pos.choreoDirection,
        choreoRippleOffset: pos.choreoRippleOffset,
      };
    });
  }, [
    displayPositions,
    isContinuousTimelineActive,
    previousPositions,
    castById,
    effectiveMicAssignments,
    highlightedSet,
    selectedActorId,
    canEdit,
    interpolatedBeatFrame,
    actorOpacities,
    activeActorMovements,
    activePlaybackBeat?.positions,
  ]);

  const handleSaveMusicXmlSync = useCallback(
    (nextSync: MusicXmlSyncState, syncBeatDurations: boolean) => {
      const syncedBpm = clampChoreoBpm(nextSync.defaultTempoBpm);
      const mappedBeatIds = new Set(nextSync.mappings.map((m) => m.beatId));
      updateCurrentData((prev) => {
        const timedBeats = syncBeatDurations
          ? applyMusicXmlTimingsToBeats(prev.beats, nextSync, nextSync.mappings)
          : prev.beats;
        const beatsWithBpm = timedBeats.map((beat) =>
          mappedBeatIds.has(beat.id) ? { ...beat, bpm: syncedBpm } : beat
        );
        return {
          ...prev,
          musicXmlSync: nextSync,
          beats: beatsWithBpm,
        };
      });
      setSaveToast({
        type: "success",
        text: syncBeatDurations
          ? `Synced ${nextSync.measures.length} measures (${syncedBpm} BPM) and beat durations from ${nextSync.title}.`
          : `Saved MusicXML measure mappings (${syncedBpm} BPM) for ${nextSync.title}.`,
      });
    },
    [updateCurrentData, setSaveToast]
  );

  const handleClearMusicXmlSync = useCallback(() => {
    updateCurrentData((prev) => {
      const next = { ...prev };
      delete next.musicXmlSync;
      return next;
    });
    setSaveToast({
      type: "success",
      text: "Cleared MusicXML score sync for this scene.",
    });
  }, [updateCurrentData, setSaveToast]);

  const handleJumpToMusicTimestamp = useCallback(
    (timeSec: number) => {
      const clamped = clamp(timeSec, 0, Math.max(0, sceneTimeline.totalDurationSec));
      setIsPlaying(false);
      stopAudio();
      setIsHoldingCue(false);
      manualStopAtSecRef.current = null;
      setIsScrubbingTimeline(true);
      playheadRef.current = clamped;
      setPlayheadSec(clamped);
      const sample = sampleTimelineAtTime(sceneTimeline, clamped);
      selectBeatAndSyncScript(sample.beatIndex);
    },
    [
      sceneTimeline,
      stopAudio,
      setIsPlaying,
      setIsHoldingCue,
      manualStopAtSecRef,
      setIsScrubbingTimeline,
      playheadRef,
      setPlayheadSec,
      selectBeatAndSyncScript,
    ]
  );

  return {
    choreoActiveCount,
    selectedChoreoActorIds,
    setSelectedChoreoActorIds,
    activePlaybackBeat,
    activeBeatBpm,
    effectiveChoreoPlaying,
    activeMusicXmlSync,
    stageActors,
    handleTogglePlayPause,
    handleToggleChoreoPlay,
    handleToggleChoreoActorId,
    handleApplyBulkChoreo,
    handleSaveMusicXmlSync,
    handleClearMusicXmlSync,
    handleJumpToMusicTimestamp,
  };
}
