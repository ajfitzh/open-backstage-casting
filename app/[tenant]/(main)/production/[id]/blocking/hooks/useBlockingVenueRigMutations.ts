"use client";

import React from "react";
import { hapticLight } from "@/app/lib/haptics";
import { saveVenueStageProfileAction } from "@/app/actions/blocking";
import type {
  BlockingBeat,
  BlockingBoardClientProps,
  FixtureCueOverride,
  NormalizedStageCoord,
  SaveToastState,
  SceneBlockingData,
  SceneTimeline,
  VenueLightingRig,
  VenueStageProfile,
} from "../blocking-types";
import {
  DEFAULT_STAGE_CONFIG,
  clamp,
  getLightingRigPresetById,
  getStagePresetById,
  roundToTenth,
  type sampleTimelineAtTime,
  stagePresetToVenueProfile,
} from "../blocking-math";

export interface UseBlockingVenueRigMutationsParams {
  tenant: string;
  productionId: number;
  canEdit: boolean;
  canSaveVenueDefaults: boolean;
  isDemoMode: boolean;
  venue: BlockingBoardClientProps["venue"];
  currentBeat: BlockingBeat | null;
  safeBeatIndex: number;
  savingVenueProfile: boolean;
  isContinuousTimelineActive: boolean;
  timelineSample: ReturnType<typeof sampleTimelineAtTime>;
  sceneTimeline: SceneTimeline;
  playheadRef: React.MutableRefObject<number>;
  currentVenueStageProfile: VenueStageProfile;
  updateCurrentData: (updater: (prev: SceneBlockingData) => SceneBlockingData) => void;
  setPlayheadSec: React.Dispatch<React.SetStateAction<number>>;
  setIsScrubbingTimeline: React.Dispatch<React.SetStateAction<boolean>>;
  setBeatIndex: React.Dispatch<React.SetStateAction<number>>;
  setSaveToast: React.Dispatch<React.SetStateAction<SaveToastState | null>>;
  setStageProfileDraft: React.Dispatch<
    React.SetStateAction<Omit<VenueStageProfile, "defaultLightingRig">>
  >;
  setVenueDefaultRig: React.Dispatch<React.SetStateAction<VenueLightingRig>>;
  setSavedVenueProfile: React.Dispatch<React.SetStateAction<VenueStageProfile | null>>;
  setSavingVenueProfile: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useBlockingVenueRigMutations({
  tenant,
  productionId,
  canEdit,
  canSaveVenueDefaults,
  isDemoMode,
  venue,
  currentBeat,
  safeBeatIndex,
  savingVenueProfile,
  isContinuousTimelineActive,
  timelineSample,
  sceneTimeline,
  playheadRef,
  currentVenueStageProfile,
  updateCurrentData,
  setPlayheadSec,
  setIsScrubbingTimeline,
  setBeatIndex,
  setSaveToast,
  setStageProfileDraft,
  setVenueDefaultRig,
  setSavedVenueProfile,
  setSavingVenueProfile,
}: UseBlockingVenueRigMutationsParams) {
  const handleSelectStagePreset = (nextPresetId: string) => {
    const preset = getStagePresetById(nextPresetId);
    const nextProfile = stagePresetToVenueProfile(preset);
    setStageProfileDraft({
      stagePresetId: nextProfile.stagePresetId,
      widthFeet: nextProfile.widthFeet,
      depthFeet: nextProfile.depthFeet,
      apronFeet: nextProfile.apronFeet,
      wingWidthFeet: nextProfile.wingWidthFeet,
      prosceniumHeightFeet: nextProfile.prosceniumHeightFeet,
      deckElevationFeet: nextProfile.deckElevationFeet,
    });
    setVenueDefaultRig(nextProfile.defaultLightingRig);
    if (canEdit) {
      updateCurrentData((prev) => ({
        ...prev,
        stageConfig: {
          ...(prev.stageConfig || DEFAULT_STAGE_CONFIG),
          widthFt: nextProfile.widthFeet,
          depthFt: nextProfile.depthFeet,
        },
        rigConfig: nextProfile.defaultLightingRig,
      }));
    }
  };

  const handleStageDimensionChange = (
    field: "widthFeet" | "depthFeet",
    rawValue: string
  ) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const clampedVal =
      field === "widthFeet"
        ? roundToTenth(clamp(parsed, 10, 120))
        : roundToTenth(clamp(parsed, 8, 80));
    setStageProfileDraft((prev) => ({
      ...prev,
      [field]: clampedVal,
    }));
    if (canEdit) {
      updateCurrentData((prev) => {
        const baseStageConfig = prev.stageConfig || DEFAULT_STAGE_CONFIG;
        return {
          ...prev,
          stageConfig: {
            ...baseStageConfig,
            widthFt: field === "widthFeet" ? clampedVal : baseStageConfig.widthFt,
            depthFt: field === "depthFeet" ? clampedVal : baseStageConfig.depthFt,
          },
        };
      });
    }
  };

  const handleSelectLightingRigPreset = (nextPresetId: string) => {
    const presetRig = getLightingRigPresetById(nextPresetId);
    setVenueDefaultRig(presetRig);
    if (canEdit) {
      updateCurrentData((prev) => ({
        ...prev,
        rigConfig: presetRig,
      }));
    }
  };

  const handleUpdateVenueRig = (nextRig: VenueLightingRig) => {
    setVenueDefaultRig(nextRig);
    if (canEdit) {
      updateCurrentData((prev) => ({
        ...prev,
        rigConfig: nextRig,
      }));
    }
  };

  const handleSaveVenueDefaults = async () => {
    if (!canSaveVenueDefaults || !venue || isDemoMode || savingVenueProfile) {
      return;
    }
    setSavingVenueProfile(true);
    setSaveToast(null);
    const result = await saveVenueStageProfileAction(
      tenant,
      venue.id,
      currentVenueStageProfile,
      productionId
    );
    setSavingVenueProfile(false);

    if (result.ok) {
      const persisted = result.stageProfile ?? currentVenueStageProfile;
      setSavedVenueProfile(persisted);
      setStageProfileDraft({
        stagePresetId: persisted.stagePresetId,
        widthFeet: persisted.widthFeet,
        depthFeet: persisted.depthFeet,
        apronFeet: persisted.apronFeet,
        wingWidthFeet: persisted.wingWidthFeet,
        prosceniumHeightFeet: persisted.prosceniumHeightFeet,
        deckElevationFeet: persisted.deckElevationFeet,
      });
      setVenueDefaultRig(persisted.defaultLightingRig);
      setSaveToast({
        type: "success",
        text: `Saved stage & lighting defaults for ${venue.name}`,
      });
    } else {
      setSaveToast({
        type: "error",
        text: result.error || `Failed to save defaults for ${venue.name}`,
      });
    }
  };

  const handleUpsertFixtureOverride = (override: FixtureCueOverride) => {
    if (!canEdit) return;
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
    updateCurrentData((prev) => ({
      ...prev,
      beats: prev.beats.map((b, idx) => {
        if (idx !== targetBeatIdx) return b;
        const existing = b.fixtureOverrides ?? [];
        const hasMatch = existing.some((o) => o.fixtureId === override.fixtureId);
        return {
          ...b,
          fixtureOverrides: hasMatch
            ? existing.map((o) => (o.fixtureId === override.fixtureId ? override : o))
            : [...existing, override],
        };
      }),
    }));
  };

  const handleClearFixtureOverride = (fixtureId: string) => {
    if (!canEdit) return;
    const targetBeatIdx = isContinuousTimelineActive
      ? timelineSample.beatIndex
      : safeBeatIndex;
    updateCurrentData((prev) => ({
      ...prev,
      beats: prev.beats.map((b, idx) => {
        if (idx !== targetBeatIdx) return b;
        const nextOverrides = (b.fixtureOverrides ?? []).filter(
          (o) => o.fixtureId !== fixtureId
        );
        return {
          ...b,
          fixtureOverrides: nextOverrides.length > 0 ? nextOverrides : undefined,
        };
      }),
    }));
  };

  const handleMoveFixtureFocus = (fixtureId: string, coord: NormalizedStageCoord) => {
    if (!canEdit) return;
    const existing = currentBeat?.fixtureOverrides?.find(
      (o) => o.fixtureId === fixtureId
    );
    handleUpsertFixtureOverride({
      ...(existing ?? { fixtureId, enabled: true, intensity: 1 }),
      targetNormalized: coord,
    });
  };

  const handleFixtureFocusDragEnd = () => {
    hapticLight();
  };

  return {
    handleSelectStagePreset,
    handleStageDimensionChange,
    handleSelectLightingRigPreset,
    handleUpdateVenueRig,
    handleSaveVenueDefaults,
    handleUpsertFixtureOverride,
    handleClearFixtureOverride,
    handleMoveFixtureFocus,
    handleFixtureFocusDragEnd,
  };
}
