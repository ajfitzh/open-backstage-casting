"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import type {
  BlockingStage2DProps,
  NormalizedSetPiece,
  NormalizedStageCoord,
  StageActorMarker,
  StageDragState,
} from "./blocking-types";
import {
  VIEWBOX_H,
  VIEWBOX_W,
  clamp,
  computeArchitecturalGrid,
  roundToThousandth,
  svgToNormalized,
} from "./blocking-math";

export function useBlockingStage2DState({
  stageDimensionsMeters,
  showFiveFootGrid = false,
  showTrafficHeatmap = false,
  trafficAnalysis = null,
  activeBeatIndex = 0,
  canEdit,
  isPlaying,
  onSelectActor,
  onSelectPiece,
  onMoveActor,
  onMovePiece,
  onActorDragEnd,
  onPieceDragEnd,
  onDropActor,
}: BlockingStage2DProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragState, setDragState] = useState<StageDragState>(null);
  const activeDrag = canEdit && !isPlaying ? dragState : null;

  const architecturalGrid = useMemo(
    () =>
      showFiveFootGrid ? computeArchitecturalGrid(stageDimensionsMeters) : null,
    [showFiveFootGrid, stageDimensionsMeters]
  );

  const activeCollisions = useMemo(() => {
    if (!trafficAnalysis) return [];
    return showTrafficHeatmap
      ? trafficAnalysis.collisions
      : trafficAnalysis.collisionsByBeatIndex[activeBeatIndex] ?? [];
  }, [trafficAnalysis, showTrafficHeatmap, activeBeatIndex]);

  const clientToNormalizedStage = useCallback(
    (clientX: number, clientY: number): NormalizedStageCoord => {
      const svg = svgRef.current;
      if (!svg) return { x: 0.5, z: 0.5 };

      let svgX = VIEWBOX_W / 2;
      let svgY = VIEWBOX_H / 2;
      const ctm = svg.getScreenCTM();
      if (ctm) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const transformed = pt.matrixTransform(ctm.inverse());
        svgX = transformed.x;
        svgY = transformed.y;
      } else {
        const rect = svg.getBoundingClientRect();
        svgX = ((clientX - rect.left) / Math.max(rect.width, 1)) * VIEWBOX_W;
        svgY = ((clientY - rect.top) / Math.max(rect.height, 1)) * VIEWBOX_H;
      }

      return svgToNormalized(svgX, svgY);
    },
    []
  );

  const handleActorPointerDown = useCallback(
    (e: React.PointerEvent, actor: StageActorMarker) => {
      e.stopPropagation();
      onSelectActor(actor.personId);
      if (!canEdit || isPlaying) return;

      e.preventDefault();
      const pt = clientToNormalizedStage(e.clientX, e.clientY);
      svgRef.current?.setPointerCapture?.(e.pointerId);
      setDragState({
        kind: "actor",
        personId: actor.personId,
        offsetX: actor.position.x - pt.x,
        offsetZ: actor.position.z - pt.z,
      });
    },
    [canEdit, isPlaying, onSelectActor, clientToNormalizedStage]
  );

  const handlePiecePointerDown = useCallback(
    (e: React.PointerEvent, piece: NormalizedSetPiece) => {
      e.stopPropagation();
      onSelectPiece(piece.id);
      if (!canEdit || isPlaying) return;

      e.preventDefault();
      const pt = clientToNormalizedStage(e.clientX, e.clientY);
      svgRef.current?.setPointerCapture?.(e.pointerId);
      setDragState({
        kind: "piece",
        pieceId: piece.id,
        offsetX: piece.x - pt.x,
        offsetZ: piece.z - pt.z,
      });
    },
    [canEdit, isPlaying, onSelectPiece, clientToNormalizedStage]
  );

  const handleSvgPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!activeDrag) return;
      e.preventDefault();
      const pt = clientToNormalizedStage(e.clientX, e.clientY);
      const nextCoord: NormalizedStageCoord = {
        x: roundToThousandth(clamp(pt.x + activeDrag.offsetX, 0, 1)),
        z: roundToThousandth(clamp(pt.z + activeDrag.offsetZ, 0, 1)),
      };

      if (activeDrag.kind === "actor") {
        onMoveActor(activeDrag.personId, nextCoord);
      } else if (activeDrag.kind === "piece") {
        onMovePiece(activeDrag.pieceId, nextCoord);
      }
    },
    [activeDrag, clientToNormalizedStage, onMoveActor, onMovePiece]
  );

  const handleSvgPointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!dragState) return;
      const finishedDrag = dragState;
      if (svgRef.current?.hasPointerCapture?.(e.pointerId)) {
        svgRef.current.releasePointerCapture(e.pointerId);
      }
      setDragState(null);

      if (finishedDrag.kind === "actor") {
        onActorDragEnd?.(finishedDrag.personId);
      } else if (finishedDrag.kind === "piece") {
        onPieceDragEnd?.(finishedDrag.pieceId);
      }
    },
    [dragState, onActorDragEnd, onPieceDragEnd]
  );

  const handleCanvasDragOver = useCallback(
    (e: React.DragEvent<SVGSVGElement>) => {
      if (!canEdit) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    },
    [canEdit]
  );

  const handleCanvasDrop = useCallback(
    (e: React.DragEvent<SVGSVGElement>) => {
      if (!canEdit) return;
      e.preventDefault();
      const personId = e.dataTransfer.getData("text/x-blocking-person-id");
      if (!personId) return;
      const pt = clientToNormalizedStage(e.clientX, e.clientY);
      onDropActor(personId, pt);
    },
    [canEdit, clientToNormalizedStage, onDropActor]
  );

  return {
    svgRef,
    dragState,
    activeDrag,
    architecturalGrid,
    activeCollisions,
    clientToNormalizedStage,
    handleActorPointerDown,
    handlePiecePointerDown,
    handleSvgPointerMove,
    handleSvgPointerUp,
    handleCanvasDragOver,
    handleCanvasDrop,
  };
}

export type UseBlockingStage2DStateReturn = ReturnType<typeof useBlockingStage2DState>;
