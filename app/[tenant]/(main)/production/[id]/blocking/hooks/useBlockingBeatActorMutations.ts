"use client";

import React from "react";
import { hapticLight } from "@/app/lib/haptics";
import { positionsToBlockingState } from "@/app/lib/blocking-script";
import { STAGE_ZONE_KEYS } from "@/app/lib/blocking-export";
import type {
  BlockingBeat,
  BlockingCastMember,
  BlockingSetPiece,
  NormalizedStageCoord,
  PiecePreset,
  PresignedUploadResponse,
  SaveToastState,
  SceneBlockingData,
  SceneScriptLineDto,
  SceneTimeline,
  ScriptLineBlockingState,
  StagePercentPosition,
  StageZoneKey,
} from "../blocking-types";
import {
  buildSceneTimeline,
  computeDefaultActorPlacement,
  computeDefaultSetPiecePlacement,
  getActorColor,
  normalizeAngleDeg,
  normalizedToPercent,
  roundToTenth,
  type sampleTimelineAtTime,
} from "../blocking-math";

export interface UseBlockingBeatActorMutationsParams {
  tenant: string;
  canEdit: boolean;
  selectedSceneId: number | null;
  currentData: SceneBlockingData | null;
  currentBeat: BlockingBeat | null;
  safeBeatIndex: number;
  hasScriptLines: boolean;
  activeScriptLine: SceneScriptLineDto | null;
  activePositions: Record<string, StagePercentPosition>;
  castById: Map<string, BlockingCastMember>;
  selectedActorId: string | null;
  selectedPieceId: string | null;
  sharedMicAssignments: Record<string, number>;
  isContinuousTimelineActive: boolean;
  timelineSample: ReturnType<typeof sampleTimelineAtTime>;
  sceneTimeline: SceneTimeline;
  playheadRef: React.MutableRefObject<number>;
  activeWashColor: string;
  audioPlayingUrl: string | null;
  isMuted: boolean;
  nextIdRef: React.MutableRefObject<number>;
  audioRef: React.MutableRefObject<HTMLAudioElement | null>;
  scriptDragDirtyRef: React.MutableRefObject<ScriptLineBlockingState | null>;
  stopAudio: () => void;
  updateCurrentData: (updater: (prev: SceneBlockingData) => SceneBlockingData) => void;
  persistActiveLineKeyframe: (nextState: ScriptLineBlockingState | null) => Promise<void>;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  setIsScrubbingTimeline: React.Dispatch<React.SetStateAction<boolean>>;
  setSceneDataMap: React.Dispatch<React.SetStateAction<Record<number, SceneBlockingData>>>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setBeatIndex: React.Dispatch<React.SetStateAction<number>>;
  setSelectedActorId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedPieceId: React.Dispatch<React.SetStateAction<string | null>>;
  setSharedMicAssignments: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setUploadingAudio: React.Dispatch<React.SetStateAction<boolean>>;
  setAudioPlayingUrl: React.Dispatch<React.SetStateAction<string | null>>;
  setSaveToast: React.Dispatch<React.SetStateAction<SaveToastState | null>>;
  setScriptLinesMap: React.Dispatch<React.SetStateAction<Record<number, SceneScriptLineDto[]>>>;
}

export function useBlockingBeatActorMutations({
  tenant,
  canEdit,
  selectedSceneId,
  currentData,
  currentBeat,
  safeBeatIndex,
  hasScriptLines,
  activeScriptLine,
  activePositions,
  castById,
  selectedActorId,
  selectedPieceId,
  sharedMicAssignments,
  isContinuousTimelineActive,
  timelineSample,
  sceneTimeline,
  playheadRef,
  activeWashColor,
  audioPlayingUrl,
  isMuted,
  nextIdRef,
  audioRef,
  scriptDragDirtyRef,
  stopAudio,
  updateCurrentData,
  persistActiveLineKeyframe,
  setPlayheadSec,
  setIsScrubbingTimeline,
  setSceneDataMap,
  setIsPlaying,
  setBeatIndex,
  setSelectedActorId,
  setSelectedPieceId,
  setSharedMicAssignments,
  setUploadingAudio,
  setAudioPlayingUrl,
  setSaveToast,
  setScriptLinesMap,
}: UseBlockingBeatActorMutationsParams) {
  const handleAddBeat = () => {
    if (!canEdit || !currentData) return;
    setIsPlaying(false);
    stopAudio();
    setIsScrubbingTimeline(false);
    const basePositions = currentBeat ? { ...currentBeat.positions } : {};
    const baseZones = currentBeat?.lightingZones ? { ...currentBeat.lightingZones } : {};
    const nextOrder = currentData.beats.length + 1;
    const seq = nextIdRef.current++;
    const newBeat: BlockingBeat = {
      id: `beat-${nextOrder}-${seq}`,
      order: nextOrder,
      label: `Beat ${nextOrder}`,
      pageRef: currentBeat?.pageRef || "",
      cueLine: "",
      notes: "",
      lightingCue: currentBeat?.lightingCue || "",
      soundCueNumber: "",
      soundCueTitle: "",
      audioUrl: "",
      lightingZones: baseZones,
      positions: basePositions,
    };
    const nextBeats = [...currentData.beats, newBeat].map((b, idx) => ({
      ...b,
      order: idx + 1,
    }));
    const nextTimeline = buildSceneTimeline(nextBeats);
    const newBeatStartSec = nextTimeline.beats[nextBeats.length - 1]?.startTimeSec ?? 0;
    updateCurrentData((prev) => ({
      ...prev,
      beats: [...prev.beats, newBeat].map((b, idx) => ({ ...b, order: idx + 1 })),
    }));
    playheadRef.current = newBeatStartSec;
    setPlayheadSec(newBeatStartSec);
    setBeatIndex(currentData.beats.length);
  };

  const handleDeleteBeat = () => {
    if (!canEdit || !currentData || currentData.beats.length <= 1) return;
    setIsPlaying(false);
    stopAudio();
    setIsScrubbingTimeline(false);
    const nextIdx = Math.max(0, safeBeatIndex - 1);
    const filteredBeats = currentData.beats
      .filter((_, idx) => idx !== safeBeatIndex)
      .map((b, idx) => ({ ...b, order: idx + 1 }));
    const nextTimeline = buildSceneTimeline(filteredBeats);
    const targetStartSec = nextTimeline.beats[nextIdx]?.startTimeSec ?? 0;
    updateCurrentData((prev) => {
      const filtered = prev.beats
        .filter((_, idx) => idx !== safeBeatIndex)
        .map((b, idx) => ({ ...b, order: idx + 1 }));
      return { ...prev, beats: filtered };
    });
    playheadRef.current = targetStartSec;
    setPlayheadSec(targetStartSec);
    setBeatIndex(nextIdx);
  };

  const updateCurrentBeat = (patch: Partial<BlockingBeat>) => {
    updateCurrentData((prev) => ({
      ...prev,
      beats: prev.beats.map((b, idx) => (idx === safeBeatIndex ? { ...b, ...patch } : b)),
    }));
  };

  const toggleLightingZone = (zone: StageZoneKey) => {
    if (!canEdit || !currentBeat) return;
    const currentZones = { ...(currentBeat.lightingZones || {}) };
    if (activeWashColor === "off" || currentZones[zone] === activeWashColor) {
      currentZones[zone] = "off";
    } else {
      currentZones[zone] = activeWashColor;
    }
    updateCurrentBeat({ lightingZones: currentZones });
  };

  const applyWashToAllZones = (color: string) => {
    if (!canEdit || !currentBeat) return;
    const nextZones: Partial<Record<StageZoneKey, string>> = {};
    for (const z of STAGE_ZONE_KEYS) {
      nextZones[z] = color;
    }
    updateCurrentBeat({ lightingZones: nextZones });
  };

  const handleMicChange = (personId: string, rawVal: string) => {
    if (!canEdit) return;
    const ch = Number(rawVal);
    setSharedMicAssignments((prev) => {
      const next = { ...prev };
      if (!rawVal || !Number.isFinite(ch) || ch < 1 || ch > 16) {
        delete next[personId];
      } else {
        next[personId] = ch;
      }
      return next;
    });
    updateCurrentData((prev) => {
      const nextMics = { ...(prev.micAssignments || {}), ...sharedMicAssignments };
      if (!rawVal || !Number.isFinite(ch) || ch < 1 || ch > 16) {
        delete nextMics[personId];
      } else {
        nextMics[personId] = ch;
      }
      return { ...prev, micAssignments: nextMics };
    });
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !canEdit || !currentBeat) return;

    setUploadingAudio(true);
    setSaveToast(null);
    try {
      const presignRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          fileType: file.type,
          tenant,
          folder: "blocking-audio",
          sizeBytes: file.size,
        }),
      });
      const presignData = (await presignRes.json()) as PresignedUploadResponse;
      if (!presignRes.ok || !presignData?.uploadUrl || !presignData?.publicUrl) {
        throw new Error(presignData?.error || "Could not prepare audio upload.");
      }

      const putRes = await fetch(presignData.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": presignData.contentType || file.type || "audio/mpeg",
        },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error("Audio upload failed.");
      }

      const defaultTitle = file.name.replace(/\.[^.]+$/, "");
      updateCurrentBeat({
        audioUrl: presignData.publicUrl,
        soundCueTitle: currentBeat.soundCueTitle || defaultTitle,
      });
      setSaveToast({ type: "success", text: `Attached ${file.name}` });
    } catch (err) {
      setSaveToast({
        type: "error",
        text: err instanceof Error ? err.message : "Audio upload failed",
      });
    } finally {
      setUploadingAudio(false);
    }
  };

  const toggleBeatAudioPreview = () => {
    const url = currentBeat?.audioUrl?.trim();
    const el = audioRef.current;
    if (!url || !el) return;

    if (audioPlayingUrl === url && !el.paused) {
      stopAudio();
      return;
    }

    if (el.src !== url) {
      el.src = url;
    }
    el.muted = isMuted;
    el.currentTime = 0;
    el.play()
      .then(() => setAudioPlayingUrl(url))
      .catch(() => {
        setSaveToast({ type: "error", text: "Unable to play audio URL." });
      });
  };

  const placeActorOnStage = (personId: string, customCoords?: StagePercentPosition) => {
    if (!canEdit || !currentBeat) return;
    const basePositions = hasScriptLines ? activePositions : currentBeat.positions;
    const existingCount = Object.keys(basePositions).length;
    const coords = customCoords ?? computeDefaultActorPlacement(existingCount);

    if (hasScriptLines && activeScriptLine) {
      const nextPositions = { ...activePositions, [personId]: coords };
      const nextBlockingState = positionsToBlockingState(
        nextPositions,
        castById,
        getActorColor,
        activeScriptLine.blockingState?.notes
      );
      void persistActiveLineKeyframe(nextBlockingState);
    } else {
      updateCurrentData((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) =>
          idx === safeBeatIndex
            ? { ...b, positions: { ...b.positions, [personId]: coords } }
            : b
        ),
      }));
    }
    setSelectedActorId(personId);
    setSelectedPieceId(null);
  };

  const removeActorFromBeat = (personId: string) => {
    if (!canEdit || !currentBeat) return;
    if (hasScriptLines && activeScriptLine) {
      const nextPositions = { ...activePositions };
      delete nextPositions[personId];
      const nextBlockingState = positionsToBlockingState(
        nextPositions,
        castById,
        getActorColor,
        activeScriptLine.blockingState?.notes
      );
      void persistActiveLineKeyframe(nextBlockingState);
    } else {
      updateCurrentData((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) => {
          if (idx !== safeBeatIndex) return b;
          const nextPositions = { ...b.positions };
          delete nextPositions[personId];
          return { ...b, positions: nextPositions };
        }),
      }));
    }
    if (selectedActorId === personId) setSelectedActorId(null);
  };

  const addSetPiece = (preset: PiecePreset) => {
    if (!canEdit || !currentData) return;
    const count = currentData.setPieces.length;
    const seq = nextIdRef.current++;
    const placement = computeDefaultSetPiecePlacement(count);
    const newPiece: BlockingSetPiece = {
      id: `piece-${preset.key}-${count + 1}-${seq}`,
      label: preset.defaultName,
      shape: preset.shape,
      x: placement.x,
      y: placement.y,
      w: preset.w,
      h: preset.h,
      rotation: 0,
      color: preset.color,
    };
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: [...prev.setPieces, newPiece],
    }));
    setSelectedPieceId(newPiece.id);
    setSelectedActorId(null);
  };

  const updateSelectedPiece = (patch: Partial<BlockingSetPiece>) => {
    if (!canEdit || !selectedPieceId) return;
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: prev.setPieces.map((p) =>
        p.id === selectedPieceId ? { ...p, ...patch } : p
      ),
    }));
  };

  const deleteSelectedPiece = () => {
    if (!canEdit || !selectedPieceId) return;
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: prev.setPieces.filter((p) => p.id !== selectedPieceId),
    }));
    setSelectedPieceId(null);
  };

  const handleSelectActor = (personId: string) => {
    setSelectedActorId(personId);
    setSelectedPieceId(null);
  };

  const handleSelectPiece = (pieceId: string) => {
    setSelectedPieceId(pieceId);
    setSelectedActorId(null);
  };

  const handleClearStageSelection = () => {
    setSelectedActorId(null);
    setSelectedPieceId(null);
  };

  const commitActorPositionUpdate = (
    personId: string,
    nextPos: StagePercentPosition,
    targetBeatIdx: number
  ) => {
    if (hasScriptLines && activeScriptLine && selectedSceneId !== null) {
      const nextPositions = { ...activePositions, [personId]: nextPos };
      const nextBlockingState = positionsToBlockingState(
        nextPositions,
        castById,
        getActorColor,
        activeScriptLine.blockingState?.notes
      );
      scriptDragDirtyRef.current = nextBlockingState;
      const targetLineId = activeScriptLine.id;
      setScriptLinesMap((prev) => ({
        ...prev,
        [selectedSceneId]: (prev[selectedSceneId] ?? []).map((l) =>
          l.id === targetLineId ? { ...l, blockingState: nextBlockingState } : l
        ),
      }));
      setSceneDataMap((prevMap) => {
        const existing = prevMap[selectedSceneId];
        if (!existing || !existing.beats[targetBeatIdx]) return prevMap;
        return {
          ...prevMap,
          [selectedSceneId]: {
            ...existing,
            beats: existing.beats.map((b, idx) =>
              idx === targetBeatIdx && b.positions[personId]
                ? {
                    ...b,
                    positions: { ...b.positions, [personId]: nextPos },
                  }
                : b
            ),
          },
        };
      });
    } else {
      updateCurrentData((prev) => ({
        ...prev,
        beats: prev.beats.map((b, idx) =>
          idx === targetBeatIdx
            ? { ...b, positions: { ...b.positions, [personId]: nextPos } }
            : b
        ),
      }));
    }
  };

  const snapContinuousTimelineToBeat = () => {
    const targetBeatIdx = isContinuousTimelineActive
      ? timelineSample.beatIndex
      : safeBeatIndex;
    if (isContinuousTimelineActive) {
      const startSec = sceneTimeline.beats[targetBeatIdx]?.startTimeSec ?? 0;
      setBeatIndex(targetBeatIdx);
      playheadRef.current = startSec;
      setPlayheadSec(startSec);
      setIsScrubbingTimeline(false);
    }
    return targetBeatIdx;
  };

  const handleMoveActor = (personId: string, coord: NormalizedStageCoord) => {
    if (!canEdit) return;
    const targetBeatIdx = snapContinuousTimelineToBeat();
    const existingFacing =
      activePositions[personId]?.facingDeg ??
      currentBeat?.positions[personId]?.facingDeg;
    const basePos = normalizedToPercent(coord);
    const nextPos: StagePercentPosition =
      existingFacing !== undefined && Number.isFinite(existingFacing)
        ? { ...basePos, facingDeg: existingFacing }
        : basePos;
    commitActorPositionUpdate(personId, nextPos, targetBeatIdx);
  };

  const handleRotateActor = (personId: string, facingDeg: number) => {
    if (!canEdit) return;
    const targetBeatIdx = snapContinuousTimelineToBeat();
    const existingPos = activePositions[personId] ?? currentBeat?.positions[personId];
    if (!existingPos) return;
    const normalizedFacing = roundToTenth(normalizeAngleDeg(facingDeg));
    const nextPos: StagePercentPosition = {
      x: existingPos.x,
      y: existingPos.y,
      facingDeg: normalizedFacing,
    };
    commitActorPositionUpdate(personId, nextPos, targetBeatIdx);
  };

  const handleMovePiece = (pieceId: string, coord: NormalizedStageCoord) => {
    if (!canEdit) return;
    const nextPos = normalizedToPercent(coord);
    updateCurrentData((prev) => ({
      ...prev,
      setPieces: prev.setPieces.map((p) =>
        p.id === pieceId ? { ...p, x: nextPos.x, y: nextPos.y } : p
      ),
    }));
  };

  const handleActorDragEnd = () => {
    hapticLight();
    if (scriptDragDirtyRef.current) {
      const pendingState = scriptDragDirtyRef.current;
      scriptDragDirtyRef.current = null;
      void persistActiveLineKeyframe(pendingState);
    }
  };

  const handleActorRotateEnd = () => {
    hapticLight();
    if (scriptDragDirtyRef.current) {
      const pendingState = scriptDragDirtyRef.current;
      scriptDragDirtyRef.current = null;
      void persistActiveLineKeyframe(pendingState);
    }
  };

  const handlePieceDragEnd = () => {
    hapticLight();
  };

  const handleDropActor = (personId: string, coord: NormalizedStageCoord) => {
    if (!canEdit) return;
    if (isContinuousTimelineActive) {
      const targetBeatIdx = timelineSample.beatIndex;
      const startSec = sceneTimeline.beats[targetBeatIdx]?.startTimeSec ?? 0;
      setBeatIndex(targetBeatIdx);
      playheadRef.current = startSec;
      setPlayheadSec(startSec);
      setIsScrubbingTimeline(false);
    }
    hapticLight();
    placeActorOnStage(personId, normalizedToPercent(coord));
  };

  return {
    handleAddBeat,
    handleDeleteBeat,
    updateCurrentBeat,
    toggleLightingZone,
    applyWashToAllZones,
    handleMicChange,
    handleAudioFileUpload,
    toggleBeatAudioPreview,
    placeActorOnStage,
    removeActorFromBeat,
    addSetPiece,
    updateSelectedPiece,
    deleteSelectedPiece,
    handleSelectActor,
    handleSelectPiece,
    handleClearStageSelection,
    handleMoveActor,
    handleRotateActor,
    handleMovePiece,
    handleActorDragEnd,
    handleActorRotateEnd,
    handlePieceDragEnd,
    handleDropActor,
  };
}
