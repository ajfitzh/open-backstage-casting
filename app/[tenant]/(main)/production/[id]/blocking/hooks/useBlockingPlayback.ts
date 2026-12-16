"use client";

import React, { useCallback, useEffect, useMemo } from "react";
import type {
  BlockingBeat,
  PlaybackPacingMode,
  PlaybackSpeed,
  SaveToastState,
  SceneScriptLineDto,
  SceneTimeline,
  SidePanelTab,
} from "../blocking-types";
import {
  clamp,
  type evaluateSceneMovementMetrics,
  getNextBeatStartTime,
  getPrevBeatStartTime,
  sampleTimelineAtTime,
} from "../blocking-math";

type SceneMovementSummary = ReturnType<typeof evaluateSceneMovementMetrics>;

export interface UseBlockingPlaybackParams {
  canEdit: boolean;
  beats: BlockingBeat[];
  currentBeat: BlockingBeat | null;
  safeBeatIndex: number;
  currentScriptLines: SceneScriptLineDto[];
  sceneTimeline: SceneTimeline;
  sceneMovement: SceneMovementSummary;
  clampedPlayheadSec: number;
  isContinuousTimelineActive: boolean;
  timelineSample: ReturnType<typeof sampleTimelineAtTime>;
  isPlaying: boolean;
  isMuted: boolean;
  isHoldingCue: boolean;
  pacingMode: PlaybackPacingMode;
  playbackSpeed: PlaybackSpeed;
  warningCursorIndex: number;
  manualCueRunId: number;
  saveToast: SaveToastState | null;
  audioRef: React.MutableRefObject<HTMLAudioElement | null>;
  playheadRef: React.MutableRefObject<number>;
  manualStopAtSecRef: React.MutableRefObject<number | null>;
  setAudioPlayingUrl: React.Dispatch<React.SetStateAction<string | null>>;
  setBeatIndex: React.Dispatch<React.SetStateAction<number>>;
  setActiveLineIndex: React.Dispatch<React.SetStateAction<number>>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setIsScrubbingTimeline: React.Dispatch<React.SetStateAction<boolean>>;
  setIsHoldingCue: React.Dispatch<React.SetStateAction<boolean>>;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  setPacingMode: React.Dispatch<React.SetStateAction<PlaybackPacingMode>>;
  setWarningCursorIndex: React.Dispatch<React.SetStateAction<number>>;
  setManualCueRunId: React.Dispatch<React.SetStateAction<number>>;
  setSelectedActorId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedPieceId: React.Dispatch<React.SetStateAction<string | null>>;
  setPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPanelTab: React.Dispatch<React.SetStateAction<SidePanelTab>>;
  setSaveToast: React.Dispatch<React.SetStateAction<SaveToastState | null>>;
}

export function useBlockingPlayback({
  canEdit,
  beats,
  currentBeat,
  safeBeatIndex,
  currentScriptLines,
  sceneTimeline,
  sceneMovement,
  clampedPlayheadSec,
  isContinuousTimelineActive,
  timelineSample,
  isPlaying,
  isMuted,
  isHoldingCue,
  pacingMode,
  playbackSpeed,
  warningCursorIndex,
  manualCueRunId,
  saveToast,
  audioRef,
  playheadRef,
  manualStopAtSecRef,
  setAudioPlayingUrl,
  setBeatIndex,
  setActiveLineIndex,
  setIsPlaying,
  setIsScrubbingTimeline,
  setIsHoldingCue,
  setPlayheadSec,
  setPacingMode,
  setWarningCursorIndex,
  setManualCueRunId,
  setSelectedActorId,
  setSelectedPieceId,
  setPanelOpen,
  setPanelTab,
  setSaveToast,
}: UseBlockingPlaybackParams) {
  void isHoldingCue;

  const stopAudio = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setAudioPlayingUrl(null);
  }, [audioRef, setAudioPlayingUrl]);

  const keyframeLineIndices = useMemo(() => {
    const indices: number[] = [];
    for (let i = 0; i < currentScriptLines.length; i += 1) {
      if (currentScriptLines[i]?.blockingState !== null) {
        indices.push(i);
      }
    }
    return indices;
  }, [currentScriptLines]);

  const selectBeatAndSyncScript = useCallback(
    (nextBeatIdx: number) => {
      const clampedBeat = beats.length > 0 ? clamp(nextBeatIdx, 0, beats.length - 1) : 0;
      setBeatIndex(clampedBeat);
      if (keyframeLineIndices.length > 0 && keyframeLineIndices[clampedBeat] !== undefined) {
        setActiveLineIndex(keyframeLineIndices[clampedBeat]);
      }
    },
    [beats.length, keyframeLineIndices, setBeatIndex, setActiveLineIndex]
  );

  const jumpToTimeSec = useCallback(
    (targetSec: number) => {
      const clampedSec = clamp(targetSec, 0, sceneTimeline.totalDurationSec);
      const sampled = sampleTimelineAtTime(sceneTimeline, clampedSec);
      setIsPlaying(false);
      stopAudio();
      setIsScrubbingTimeline(false);
      setIsHoldingCue(false);
      manualStopAtSecRef.current = null;
      playheadRef.current = clampedSec;
      setPlayheadSec(clampedSec);
      selectBeatAndSyncScript(sampled.beatIndex);
    },
    [
      sceneTimeline,
      stopAudio,
      selectBeatAndSyncScript,
      setIsPlaying,
      setIsScrubbingTimeline,
      setIsHoldingCue,
      manualStopAtSecRef,
      playheadRef,
      setPlayheadSec,
    ]
  );

  const resetPlayhead = useCallback(() => {
    jumpToTimeSec(0);
  }, [jumpToTimeSec]);

  const jumpToBeat = useCallback(
    (nextBeatIdx: number) => {
      const clampedBeat = beats.length > 0 ? clamp(nextBeatIdx, 0, beats.length - 1) : 0;
      const startSec = sceneTimeline.beats[clampedBeat]?.startTimeSec ?? 0;
      setIsPlaying(false);
      stopAudio();
      setIsScrubbingTimeline(false);
      setIsHoldingCue(false);
      manualStopAtSecRef.current = null;
      playheadRef.current = startSec;
      setPlayheadSec(startSec);
      selectBeatAndSyncScript(clampedBeat);
    },
    [
      beats.length,
      sceneTimeline.beats,
      stopAudio,
      selectBeatAndSyncScript,
      setIsPlaying,
      setIsScrubbingTimeline,
      setIsHoldingCue,
      manualStopAtSecRef,
      playheadRef,
      setPlayheadSec,
    ]
  );

  const togglePlayPause = useCallback(() => {
    if (beats.length === 0) return;
    if (isPlaying) {
      setIsPlaying(false);
      stopAudio();
      return;
    }
    setIsScrubbingTimeline(false);
    setIsHoldingCue(false);
    manualStopAtSecRef.current = null;
    if (
      sceneTimeline.totalDurationSec > 0 &&
      clampedPlayheadSec >= sceneTimeline.totalDurationSec - 0.02
    ) {
      playheadRef.current = 0;
      setPlayheadSec(0);
      selectBeatAndSyncScript(0);
    }
    setIsPlaying(true);
  }, [
    beats.length,
    isPlaying,
    stopAudio,
    sceneTimeline.totalDurationSec,
    clampedPlayheadSec,
    selectBeatAndSyncScript,
    setIsPlaying,
    setIsScrubbingTimeline,
    setIsHoldingCue,
    manualStopAtSecRef,
    playheadRef,
    setPlayheadSec,
  ]);

  const advanceManualCue = useCallback(() => {
    if (beats.length === 0 || sceneTimeline.totalDurationSec <= 0) return;
    setIsScrubbingTimeline(false);

    if (isPlaying) {
      const nextStartSec = getNextBeatStartTime(sceneTimeline, timelineSample.beatIndex);
      const nextSample = sampleTimelineAtTime(sceneTimeline, nextStartSec);
      playheadRef.current = nextStartSec;
      setPlayheadSec(nextStartSec);
      selectBeatAndSyncScript(nextSample.beatIndex);

      if (nextSample.beatIndex >= beats.length - 1) {
        manualStopAtSecRef.current = null;
        setIsPlaying(false);
        setIsHoldingCue(false);
        return;
      }

      manualStopAtSecRef.current =
        sceneTimeline.beats[nextSample.beatIndex]?.endTimeSec ??
        sceneTimeline.totalDurationSec;
      setIsHoldingCue(false);
      setManualCueRunId((id) => id + 1);
      return;
    }

    if (clampedPlayheadSec >= sceneTimeline.totalDurationSec - 0.02) {
      playheadRef.current = 0;
      setPlayheadSec(0);
      selectBeatAndSyncScript(0);
      manualStopAtSecRef.current =
        sceneTimeline.beats[0]?.endTimeSec ?? sceneTimeline.totalDurationSec;
      setIsHoldingCue(false);
      setManualCueRunId((id) => id + 1);
      setIsPlaying(true);
      return;
    }

    const currentIdx = timelineSample.beatIndex;
    const stopTarget =
      sceneTimeline.beats[currentIdx]?.endTimeSec ?? sceneTimeline.totalDurationSec;
    manualStopAtSecRef.current = stopTarget;
    setIsHoldingCue(false);
    setManualCueRunId((id) => id + 1);
    setIsPlaying(true);
  }, [
    beats.length,
    sceneTimeline,
    isPlaying,
    timelineSample.beatIndex,
    clampedPlayheadSec,
    selectBeatAndSyncScript,
    setIsScrubbingTimeline,
    playheadRef,
    setPlayheadSec,
    manualStopAtSecRef,
    setIsPlaying,
    setIsHoldingCue,
    setManualCueRunId,
  ]);

  const handleChangePacingMode = useCallback(
    (nextMode: PlaybackPacingMode) => {
      setPacingMode(nextMode);
      setIsHoldingCue(false);
      if (nextMode === "auto") {
        manualStopAtSecRef.current = null;
      } else if (isPlaying) {
        const activeIdx = sampleTimelineAtTime(sceneTimeline, playheadRef.current).beatIndex;
        manualStopAtSecRef.current =
          sceneTimeline.beats[activeIdx]?.endTimeSec ?? sceneTimeline.totalDurationSec;
      }
    },
    [isPlaying, sceneTimeline, setPacingMode, setIsHoldingCue, manualStopAtSecRef, playheadRef]
  );

  const handleJumpToNextFastCross = useCallback(() => {
    const warnings = sceneMovement.warnings;
    if (warnings.length === 0) return;
    const idx = warningCursorIndex % warnings.length;
    const targetWarning = warnings[idx];
    setWarningCursorIndex((idx + 1) % warnings.length);
    jumpToBeat(targetWarning.fromBeatIndex);
    setSelectedActorId(targetWarning.personId);
    setSelectedPieceId(null);
    if (canEdit) {
      setPanelOpen(true);
      setPanelTab("notes");
    }
    if (targetWarning.warning) {
      setSaveToast({
        type: "error",
        text: targetWarning.warning,
      });
    }
  }, [
    sceneMovement.warnings,
    warningCursorIndex,
    jumpToBeat,
    canEdit,
    setWarningCursorIndex,
    setSelectedActorId,
    setSelectedPieceId,
    setPanelOpen,
    setPanelTab,
    setSaveToast,
  ]);

  useEffect(() => {
    playheadRef.current = clampedPlayheadSec;
  }, [clampedPlayheadSec, playheadRef]);

  useEffect(() => {
    if (!isPlaying || sceneTimeline.totalDurationSec <= 0) return;
    let rafId = 0;
    let lastTs: number | null = null;
    let currentTime =
      playheadRef.current >= sceneTimeline.totalDurationSec - 0.02
        ? 0
        : playheadRef.current;
    let lastBeatIdx = sampleTimelineAtTime(sceneTimeline, currentTime).beatIndex;

    const manualTargetSec =
      pacingMode === "manual"
        ? manualStopAtSecRef.current ??
          sceneTimeline.beats[lastBeatIdx]?.endTimeSec ??
          sceneTimeline.totalDurationSec
        : null;

    const step = (now: number) => {
      if (lastTs !== null) {
        const dtSec = Math.min(0.1, Math.max(0, (now - lastTs) / 1000)) * playbackSpeed;
        currentTime += dtSec;
      }
      lastTs = now;

      if (manualTargetSec !== null && currentTime >= manualTargetSec) {
        const stopSec = Math.min(manualTargetSec, sceneTimeline.totalDurationSec);
        playheadRef.current = stopSec;
        setPlayheadSec(stopSec);
        const arrivedSample = sampleTimelineAtTime(sceneTimeline, stopSec);
        if (arrivedSample.beatIndex !== lastBeatIdx) {
          lastBeatIdx = arrivedSample.beatIndex;
          setBeatIndex(arrivedSample.beatIndex);
          if (
            keyframeLineIndices.length > 0 &&
            keyframeLineIndices[arrivedSample.beatIndex] !== undefined
          ) {
            setActiveLineIndex(keyframeLineIndices[arrivedSample.beatIndex]);
          }
        }
        manualStopAtSecRef.current = null;
        setIsPlaying(false);
        setIsHoldingCue(stopSec < sceneTimeline.totalDurationSec - 0.01);
        return;
      }

      if (currentTime >= sceneTimeline.totalDurationSec) {
        const endSec = sceneTimeline.totalDurationSec;
        playheadRef.current = endSec;
        setPlayheadSec(endSec);
        const endSample = sampleTimelineAtTime(sceneTimeline, endSec);
        if (endSample.beatIndex !== lastBeatIdx) {
          lastBeatIdx = endSample.beatIndex;
          setBeatIndex(endSample.beatIndex);
          if (
            keyframeLineIndices.length > 0 &&
            keyframeLineIndices[endSample.beatIndex] !== undefined
          ) {
            setActiveLineIndex(keyframeLineIndices[endSample.beatIndex]);
          }
        }
        manualStopAtSecRef.current = null;
        setIsHoldingCue(false);
        setIsPlaying(false);
        return;
      }

      playheadRef.current = currentTime;
      setPlayheadSec(currentTime);
      const sampled = sampleTimelineAtTime(sceneTimeline, currentTime);
      if (sampled.beatIndex !== lastBeatIdx) {
        lastBeatIdx = sampled.beatIndex;
        setBeatIndex(sampled.beatIndex);
        if (
          keyframeLineIndices.length > 0 &&
          keyframeLineIndices[sampled.beatIndex] !== undefined
        ) {
          setActiveLineIndex(keyframeLineIndices[sampled.beatIndex]);
        }
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    playbackSpeed,
    pacingMode,
    manualCueRunId,
    sceneTimeline,
    keyframeLineIndices,
    playheadRef,
    manualStopAtSecRef,
    setPlayheadSec,
    setBeatIndex,
    setActiveLineIndex,
    setIsPlaying,
    setIsHoldingCue,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (beats.length === 0) return;

      if (e.code === "Space") {
        e.preventDefault();
        if (pacingMode === "manual") {
          advanceManualCue();
        } else {
          togglePlayPause();
        }
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        const activeIdx = isContinuousTimelineActive
          ? timelineSample.beatIndex
          : safeBeatIndex;
        jumpToTimeSec(getNextBeatStartTime(sceneTimeline, activeIdx));
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        const activeIdx = isContinuousTimelineActive
          ? timelineSample.beatIndex
          : safeBeatIndex;
        jumpToTimeSec(getPrevBeatStartTime(sceneTimeline, activeIdx));
        return;
      }

      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        resetPlayhead();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    beats.length,
    pacingMode,
    advanceManualCue,
    togglePlayPause,
    isContinuousTimelineActive,
    timelineSample.beatIndex,
    safeBeatIndex,
    sceneTimeline,
    jumpToTimeSec,
    resetPlayhead,
  ]);

  const beatAudioStartSec = sceneTimeline.beats[safeBeatIndex]?.startTimeSec ?? 0;

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const beatAudio = currentBeat?.audioUrl?.trim() || "";

    if (!isPlaying || isMuted) {
      if (!el.paused) {
        el.pause();
      }
      return;
    }

    if (beatAudio) {
      if (el.src !== beatAudio) {
        el.src = beatAudio;
      }
      el.currentTime = Math.max(0, playheadRef.current - beatAudioStartSec);
      el.play()
        .then(() => setAudioPlayingUrl(beatAudio))
        .catch(() => {
          // Autoplay may be blocked until user gesture; ignore gracefully
        });
    }
  }, [isPlaying, isMuted, safeBeatIndex, currentBeat?.audioUrl, audioRef, setAudioPlayingUrl, playheadRef, beatAudioStartSec]);

  useEffect(() => {
    if (!saveToast) return;
    const timer = window.setTimeout(() => setSaveToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [saveToast, setSaveToast]);

  return {
    stopAudio,
    selectBeatAndSyncScript,
    jumpToTimeSec,
    resetPlayhead,
    jumpToBeat,
    togglePlayPause,
    advanceManualCue,
    handleChangePacingMode,
    handleJumpToNextFastCross,
  };
}
