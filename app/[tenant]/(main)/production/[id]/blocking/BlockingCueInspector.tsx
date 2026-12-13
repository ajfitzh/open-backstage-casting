"use client";

import React from "react";
import { FileText, Users } from "lucide-react";
import type {
  BlockingBeat,
  BlockingCastMember,
  SidePanelTab,
  StagePercentPosition,
  StageZoneKey,
} from "./blocking-types";
import type { evaluateSceneMovementMetrics } from "./blocking-math";
import { CastMicTrayPanel } from "./components/CastMicTrayPanel";
import { BeatTechCuesPanel } from "./components/BeatTechCuesPanel";

export {
  BlockingInlineInspectorBar,
  type BlockingInlineInspectorBarProps,
} from "./components/BlockingInlineInspectorBar";
export {
  useBlockingStageMutations,
  type UseBlockingStageMutationsParams,
} from "./hooks/useBlockingStageMutations";

type SceneMovementSummary = ReturnType<typeof evaluateSceneMovementMetrics>;

export interface BlockingCueInspectorProps {
  panelOpen: boolean;
  panelTab: SidePanelTab;
  setPanelTab: (tab: SidePanelTab) => void;
  canEdit: boolean;
  onStageEntries: Array<[string, StagePercentPosition]>;
  activeCast: BlockingCastMember[];
  castSearch: string;
  setCastSearch: (value: string) => void;
  filteredCast: BlockingCastMember[];
  activePositions: Record<string, StagePercentPosition>;
  highlightedSet: Set<string>;
  effectiveMicAssignments: Record<string, number>;
  setSelectedActorId: (id: string | null) => void;
  setSelectedPieceId: (id: string | null) => void;
  placeActorOnStage: (personId: string) => void;
  handleMicChange: (personId: string, rawVal: string) => void;
  removeActorFromBeat: (personId: string) => void;
  currentBeat: BlockingBeat;
  updateCurrentBeat: (patch: Partial<BlockingBeat>) => void;
  activeBeatDurationEstimate: { durationSec: number; isEstimated: boolean };
  sceneMovement: SceneMovementSummary;
  safeBeatIndex: number;
  activeWashColor: string;
  setActiveWashColor: (color: string) => void;
  applyWashToAllZones: (color: string) => void;
  toggleLightingZone: (zone: StageZoneKey) => void;
  audioFileInputRef: React.RefObject<HTMLInputElement | null>;
  handleAudioFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  uploadingAudio: boolean;
  toggleBeatAudioPreview: () => void;
  audioPlayingUrl: string | null;
  stopAudio: () => void;
  litZonesSummary: string;
}

export function BlockingCueInspector({
  panelOpen,
  panelTab,
  setPanelTab,
  canEdit,
  onStageEntries,
  activeCast,
  castSearch,
  setCastSearch,
  filteredCast,
  activePositions,
  highlightedSet,
  effectiveMicAssignments,
  setSelectedActorId,
  setSelectedPieceId,
  placeActorOnStage,
  handleMicChange,
  removeActorFromBeat,
  currentBeat,
  updateCurrentBeat,
  activeBeatDurationEstimate,
  sceneMovement,
  safeBeatIndex,
  activeWashColor,
  setActiveWashColor,
  applyWashToAllZones,
  toggleLightingZone,
  audioFileInputRef,
  handleAudioFileUpload,
  uploadingAudio,
  toggleBeatAudioPreview,
  audioPlayingUrl,
  stopAudio,
  litZonesSummary,
}: BlockingCueInspectorProps) {
  if (!panelOpen) return null;

  return (
    <aside className="w-full lg:w-80 xl:w-96 border-t lg:border-t-0 lg:border-l border-zinc-800 bg-zinc-900/50 flex flex-col shrink-0">
      {/* Panel Tab Switcher */}
      <div className="flex border-b border-zinc-800">
        <button
          type="button"
          onClick={() => setPanelTab("cast")}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold border-b-2 transition ${
            panelTab === "cast"
              ? "border-blue-500 text-white bg-zinc-900/60"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Cast &amp; Mics ({onStageEntries.length}/{activeCast.length})
        </button>
        <button
          type="button"
          onClick={() => setPanelTab("notes")}
          className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold border-b-2 transition ${
            panelTab === "notes"
              ? "border-blue-500 text-white bg-zinc-900/60"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Beat &amp; Tech Cues
        </button>
      </div>

      {panelTab === "cast" && (
        <CastMicTrayPanel
          canEdit={canEdit}
          castSearch={castSearch}
          setCastSearch={setCastSearch}
          filteredCast={filteredCast}
          activePositions={activePositions}
          highlightedSet={highlightedSet}
          effectiveMicAssignments={effectiveMicAssignments}
          setSelectedActorId={setSelectedActorId}
          setSelectedPieceId={setSelectedPieceId}
          placeActorOnStage={placeActorOnStage}
          handleMicChange={handleMicChange}
          removeActorFromBeat={removeActorFromBeat}
        />
      )}

      {panelTab === "notes" && (
        <BeatTechCuesPanel
          canEdit={canEdit}
          currentBeat={currentBeat}
          updateCurrentBeat={updateCurrentBeat}
          activeBeatDurationEstimate={activeBeatDurationEstimate}
          sceneMovement={sceneMovement}
          safeBeatIndex={safeBeatIndex}
          activeWashColor={activeWashColor}
          setActiveWashColor={setActiveWashColor}
          applyWashToAllZones={applyWashToAllZones}
          toggleLightingZone={toggleLightingZone}
          audioFileInputRef={audioFileInputRef}
          handleAudioFileUpload={handleAudioFileUpload}
          uploadingAudio={uploadingAudio}
          toggleBeatAudioPreview={toggleBeatAudioPreview}
          audioPlayingUrl={audioPlayingUrl}
          stopAudio={stopAudio}
          litZonesSummary={litZonesSummary}
        />
      )}
    </aside>
  );
}
