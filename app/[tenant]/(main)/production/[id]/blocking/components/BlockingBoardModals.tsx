"use client";

import React from "react";
import type { MusicXmlSyncState } from "@/app/lib/musicxml-sync";
import MusicXmlSyncModal from "../MusicXmlSyncModal";
import RigCustomizerModal from "../RigCustomizerModal";
import { SetTrackImportModal } from "../SetTrackImportModal";
import type { CompiledSetTrack } from "@/app/lib/set-piece-track";
import {
  BlockingExportModal,
  type BlockingExportModalProps,
} from "../BlockingExportModal";
import { THREE_JOLLY_PIGEONS_MUSICXML } from "../demo-she-stoops";
import type {
  BlockingBeat,
  FixtureCueOverride,
  ShowMusicalCueOption,
  VenueLightingRig,
} from "../blocking-types";

export interface BlockingBoardModalsProps extends BlockingExportModalProps {
  tenant: string;
  showSlug?: string;
  productionTitle: string;
  isDemoMode: boolean;
  showMusicalCues: ShowMusicalCueOption[];
  musicXmlModalOpen: boolean;
  setMusicXmlModalOpen: (open: boolean) => void;
  handleSaveMusicXmlSync: (nextSync: MusicXmlSyncState, syncBeatDurations: boolean) => void;
  handleClearMusicXmlSync: () => void;
  handleJumpToMusicTimestamp: (timeSec: number) => void;
  rigModalOpen: boolean;
  setRigModalOpen: (open: boolean) => void;
  activeVenueRig: VenueLightingRig;
  currentBeat: BlockingBeat;
  safeBeatIndex: number;
  handleUpdateVenueRig: (nextRig: VenueLightingRig) => void;
  handleSelectLightingRigPreset: (presetId: string) => void;
  handleUpsertFixtureOverride: (override: FixtureCueOverride) => void;
  handleClearFixtureOverride: (fixtureId: string) => void;
  setTrackModalOpen?: boolean;
  setSetTrackModalOpen?: (open: boolean) => void;
  handleApplySetTrack?: (compiled: CompiledSetTrack) => void;
}

export function BlockingBoardModals({
  tenant,
  showSlug,
  productionTitle,
  isDemoMode,
  showMusicalCues,
  musicXmlModalOpen,
  setMusicXmlModalOpen,
  handleSaveMusicXmlSync,
  handleClearMusicXmlSync,
  handleJumpToMusicTimestamp,
  rigModalOpen,
  setRigModalOpen,
  activeVenueRig,
  currentBeat,
  safeBeatIndex,
  handleUpdateVenueRig,
  handleSelectLightingRigPreset,
  handleUpsertFixtureOverride,
  handleClearFixtureOverride,
  setTrackModalOpen = false,
  setSetTrackModalOpen,
  handleApplySetTrack,
  ...exportModalProps
}: BlockingBoardModalsProps) {
  const { canEdit, currentScene, beats, currentData } = exportModalProps;

  const resolvedMusicalCues = (() => {
    const isSheStoops =
      isDemoMode || productionTitle.toLowerCase().includes("she stoops");
    const hasPigeons = showMusicalCues.some(
      (c) => c.assetId === "three-jolly-pigeons"
    );
    if (!isSheStoops || hasPigeons) return showMusicalCues;
    const fallbackCue: ShowMusicalCueOption = {
      assetId: "three-jolly-pigeons",
      title: "The Three Jolly Pigeons (Toroddle, Toroddle, Toroll!)",
      defaultBpm: 120,
      originalKey: "G Major",
      sceneId: "act1-sc2",
      sceneTitle: "Act I, Scene 2: The Three Pigeons Alehouse",
      inlineXml: THREE_JOLLY_PIGEONS_MUSICXML,
    };
    return [fallbackCue, ...showMusicalCues];
  })();

  return (
    <>
      <BlockingExportModal {...exportModalProps} />

      {/* MUSICXML SCORE SYNC MODAL */}
      <MusicXmlSyncModal
        open={musicXmlModalOpen}
        onClose={() => setMusicXmlModalOpen(false)}
        canEdit={canEdit}
        sceneName={currentScene?.name ?? "Active Scene"}
        beats={beats}
        musicXmlSync={currentData.musicXmlSync}
        tenant={tenant}
        showSlug={showSlug}
        showMusicalCues={resolvedMusicalCues}
        onSaveSync={handleSaveMusicXmlSync}
        onClearSync={handleClearMusicXmlSync}
        onJumpToTimestampSec={handleJumpToMusicTimestamp}
      />

      {/* CUSTOMIZE VENUE LIGHTING RIG MODAL */}
      {canEdit && (
        <RigCustomizerModal
          open={rigModalOpen}
          onClose={() => setRigModalOpen(false)}
          rig={activeVenueRig}
          activeBeatLabel={currentBeat.label || `Beat ${safeBeatIndex + 1}`}
          fixtureOverrides={currentBeat.fixtureOverrides ?? []}
          onChangeRig={handleUpdateVenueRig}
          onSelectPreset={handleSelectLightingRigPreset}
          onUpsertFixtureOverride={handleUpsertFixtureOverride}
          onClearFixtureOverride={handleClearFixtureOverride}
        />
      )}

      {/* IMPORT SET TRACK (JSON) MODAL */}
      {canEdit && setSetTrackModalOpen && handleApplySetTrack && (
        <SetTrackImportModal
          open={setTrackModalOpen}
          onClose={() => setSetTrackModalOpen(false)}
          activeSceneName={currentScene?.name ?? "Active Scene"}
          onApply={handleApplySetTrack}
        />
      )}
    </>
  );
}
