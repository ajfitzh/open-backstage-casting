"use client";

import React from "react";
import type { resolveBlockingAtLine } from "@/app/lib/blocking-script";
import type {
  BlockingBeat,
  BlockingBoardClientProps,
  BlockingCastMember,
  SaveToastState,
  SceneBlockingData,
  SceneScriptLineDto,
  SceneTimeline,
  ScriptLineBlockingState,
  StagePercentPosition,
  VenueLightingRig,
  VenueStageProfile,
} from "../blocking-types";
import type { sampleTimelineAtTime } from "../blocking-math";
import { useBlockingBeatActorMutations } from "./useBlockingBeatActorMutations";
import { useBlockingVenueRigMutations } from "./useBlockingVenueRigMutations";

export interface UseBlockingStageMutationsParams {
  tenant: string;
  productionId: number;
  canEdit: boolean;
  canSaveVenueDefaults: boolean;
  isDemoMode: boolean;
  venue: BlockingBoardClientProps["venue"];
  selectedSceneId: number | null;
  currentData: SceneBlockingData | null;
  currentBeat: BlockingBeat | null;
  beats: BlockingBeat[];
  safeBeatIndex: number;
  hasScriptLines: boolean;
  activeScriptLine: SceneScriptLineDto | null;
  activePositions: Record<string, StagePercentPosition>;
  resolvedScriptBlocking: ReturnType<typeof resolveBlockingAtLine> | null;
  defaultSceneBlockingState: ScriptLineBlockingState | null;
  activeCast: BlockingCastMember[];
  castById: Map<string, BlockingCastMember>;
  selectedActorId: string | null;
  selectedPieceId: string | null;
  sharedMicAssignments: Record<string, number>;
  savingVenueProfile: boolean;
  isContinuousTimelineActive: boolean;
  timelineSample: ReturnType<typeof sampleTimelineAtTime>;
  sceneTimeline: SceneTimeline;
  playheadRef: React.MutableRefObject<number>;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  setIsScrubbingTimeline: React.Dispatch<React.SetStateAction<boolean>>;
  setSceneDataMap: React.Dispatch<React.SetStateAction<Record<number, SceneBlockingData>>>;
  activeWashColor: string;
  audioPlayingUrl: string | null;
  isMuted: boolean;
  activeVenueRig: VenueLightingRig;
  currentVenueStageProfile: VenueStageProfile;
  nextIdRef: React.MutableRefObject<number>;
  audioRef: React.MutableRefObject<HTMLAudioElement | null>;
  scriptDragDirtyRef: React.MutableRefObject<ScriptLineBlockingState | null>;
  stopAudio: () => void;
  updateCurrentData: (updater: (prev: SceneBlockingData) => SceneBlockingData) => void;
  persistActiveLineKeyframe: (nextState: ScriptLineBlockingState | null) => Promise<void>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setBeatIndex: React.Dispatch<React.SetStateAction<number>>;
  setSelectedActorId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedPieceId: React.Dispatch<React.SetStateAction<string | null>>;
  setSharedMicAssignments: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setUploadingAudio: React.Dispatch<React.SetStateAction<boolean>>;
  setAudioPlayingUrl: React.Dispatch<React.SetStateAction<string | null>>;
  setSaveToast: React.Dispatch<React.SetStateAction<SaveToastState | null>>;
  setScriptLinesMap: React.Dispatch<React.SetStateAction<Record<number, SceneScriptLineDto[]>>>;
  setStageProfileDraft: React.Dispatch<
    React.SetStateAction<Omit<VenueStageProfile, "defaultLightingRig">>
  >;
  setVenueDefaultRig: React.Dispatch<React.SetStateAction<VenueLightingRig>>;
  setSavedVenueProfile: React.Dispatch<React.SetStateAction<VenueStageProfile | null>>;
  setSavingVenueProfile: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useBlockingStageMutations(params: UseBlockingStageMutationsParams) {
  const beatActor = useBlockingBeatActorMutations(params);
  const venueRig = useBlockingVenueRigMutations(params);

  return {
    ...beatActor,
    ...venueRig,
  };
}
