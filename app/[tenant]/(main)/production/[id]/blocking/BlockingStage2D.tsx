"use client";

import React from "react";
import type { BlockingStage2DProps } from "./blocking-types";
import { VIEWBOX_H, VIEWBOX_W } from "./blocking-math";
import { useBlockingStage2DState } from "./useBlockingStage2DState";
import StageSvgCanvas from "./parts/StageSvgCanvas";
import StageSetPieces from "./parts/StageSetPieces";
import StagePerformerNodes from "./parts/StagePerformerNodes";
import StageCollisionMarkers from "./parts/StageCollisionMarkers";

export default function BlockingStage2D(props: BlockingStage2DProps) {
  const {
    stageConfig,
    stageDimensionsMeters,
    showTrafficHeatmap = false,
    trafficAnalysis = null,
    isScrubbing = false,
    lightingZones,
    setPieces,
    actors,
    selectedPieceId,
    canEdit,
    isPlaying,
    onClearSelection,
  } = props;

  const {
    svgRef,
    activeDrag,
    architecturalGrid,
    activeCollisions,
    handleActorPointerDown,
    handlePiecePointerDown,
    handleSvgPointerMove,
    handleSvgPointerUp,
    handleCanvasDragOver,
    handleCanvasDrop,
  } = useBlockingStage2DState(props);

  return (
    <div className="relative w-full bg-zinc-900/70 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
        data-stage-width-m={stageDimensionsMeters.widthMeters}
        data-stage-depth-m={stageDimensionsMeters.depthMeters}
        className="w-full h-auto block select-none no-touch-callout"
        style={{ touchAction: "none" }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerCancel={handleSvgPointerUp}
        onPointerDown={onClearSelection}
        onDragOver={handleCanvasDragOver}
        onDrop={handleCanvasDrop}
      >
        <StageSvgCanvas
          stageConfig={stageConfig}
          lightingZones={lightingZones}
          architecturalGrid={architecturalGrid}
          showTrafficHeatmap={showTrafficHeatmap}
          trafficAnalysis={trafficAnalysis}
        />

        <StageSetPieces
          setPieces={setPieces}
          selectedPieceId={selectedPieceId}
          canEdit={canEdit}
          onPiecePointerDown={handlePiecePointerDown}
        />

        <StagePerformerNodes
          actors={actors}
          stageDimensionsMeters={stageDimensionsMeters}
          activeDrag={activeDrag}
          canEdit={canEdit}
          isPlaying={isPlaying}
          isScrubbing={isScrubbing}
          onActorPointerDown={handleActorPointerDown}
        />

        <StageCollisionMarkers collisions={activeCollisions} />
      </svg>
    </div>
  );
}
