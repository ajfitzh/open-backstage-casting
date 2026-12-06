"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { STAGE_ZONE_KEYS } from "@/app/lib/blocking-export";
import { heatmapIntensityToColor } from "@/app/lib/traffic-flow";
import type {
  BlockingStage2DProps,
  NormalizedSetPiece,
  NormalizedStageCoord,
  StageActorMarker,
  StageDragState,
} from "./blocking-types";
import {
  STAGE_H,
  STAGE_W,
  STAGE_X,
  STAGE_Y,
  VIEWBOX_H,
  VIEWBOX_W,
  ZONE_GRID,
  clamp,
  computeArchitecturalGrid,
  computeMotionArrowGeometry,
  getActorFootprintSvg,
  normalizedToSvg,
  resolveZoneCenterSvg,
  roundToThousandth,
  svgToNormalized,
} from "./blocking-math";

export default function BlockingStage2D({
  stageConfig,
  stageDimensionsMeters,
  showFiveFootGrid = false,
  showTrafficHeatmap = false,
  trafficAnalysis = null,
  activeBeatIndex = 0,
  isScrubbing = false,
  lightingZones,
  setPieces,
  actors,
  selectedPieceId,
  canEdit,
  isPlaying,
  onSelectActor,
  onSelectPiece,
  onClearSelection,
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

  const handleActorPointerDown = (
    e: React.PointerEvent,
    actor: StageActorMarker
  ) => {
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
  };

  const handlePiecePointerDown = (
    e: React.PointerEvent,
    piece: NormalizedSetPiece
  ) => {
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
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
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
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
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
  };

  const handleCanvasDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    if (!canEdit) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleCanvasDrop = (e: React.DragEvent<SVGSVGElement>) => {
    if (!canEdit) return;
    e.preventDefault();
    const personId = e.dataTransfer.getData("text/x-blocking-person-id");
    if (!personId) return;
    const pt = clientToNormalizedStage(e.clientX, e.clientY);
    onDropActor(personId, pt);
  };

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
        <defs>
          <marker
            id="motion-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="4.5"
            markerHeight="4.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="rgba(148, 163, 184, 0.75)" />
          </marker>
          <marker
            id="motion-arrow-gold"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="4.5"
            markerHeight="4.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="rgba(251, 191, 36, 0.9)" />
          </marker>
          <marker
            id="motion-arrow-brisk"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="4.8"
            markerHeight="4.8"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#f59e0b" />
          </marker>
          <marker
            id="motion-arrow-sprint"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5.2"
            markerHeight="5.2"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#ef4444" />
          </marker>

          {/* Clip lighting washes neatly to the stage deck */}
          <clipPath id="stage-deck-clip">
            <rect
              x={STAGE_X}
              y={STAGE_Y}
              width={STAGE_W}
              height={STAGE_H}
              rx="0.6"
            />
          </clipPath>

          {/* Radial wash gradients for any active lighting zones */}
          {STAGE_ZONE_KEYS.map((zoneKey) => {
            const color = lightingZones?.[zoneKey];
            if (!color || color === "off") return null;
            return (
              <radialGradient
                key={`grad-${zoneKey}`}
                id={`wash-grad-${zoneKey}`}
                cx="50%"
                cy="50%"
                r="50%"
              >
                <stop offset="0%" stopColor={color} stopOpacity="0.42" />
                <stop offset="60%" stopColor={color} stopOpacity="0.18" />
                <stop offset="100%" stopColor={color} stopOpacity="0" />
              </radialGradient>
            );
          })}
        </defs>

        {/* Wings background */}
        <rect x={0} y={0} width={VIEWBOX_W} height={VIEWBOX_H} fill="#09090b" />

        {/* Left Wing */}
        <rect
          x={0.5}
          y={STAGE_Y}
          width={STAGE_X - 1}
          height={STAGE_H}
          fill="#18181b"
          stroke="#27272a"
          strokeWidth="0.25"
        />
        <text
          x={STAGE_X / 2}
          y={STAGE_Y + STAGE_H / 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#52525b"
          fontSize="2.1"
          fontWeight="700"
          letterSpacing="0.2"
          transform={`rotate(-90 ${STAGE_X / 2} ${STAGE_Y + STAGE_H / 2})`}
        >
          WING
        </text>

        {/* Right Wing */}
        <rect
          x={STAGE_X + STAGE_W + 0.5}
          y={STAGE_Y}
          width={VIEWBOX_W - (STAGE_X + STAGE_W) - 1}
          height={STAGE_H}
          fill="#18181b"
          stroke="#27272a"
          strokeWidth="0.25"
        />
        <text
          x={STAGE_X + STAGE_W + (VIEWBOX_W - (STAGE_X + STAGE_W)) / 2}
          y={STAGE_Y + STAGE_H / 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#52525b"
          fontSize="2.1"
          fontWeight="700"
          letterSpacing="0.2"
          transform={`rotate(90 ${
            STAGE_X + STAGE_W + (VIEWBOX_W - (STAGE_X + STAGE_W)) / 2
          } ${STAGE_Y + STAGE_H / 2})`}
        >
          WING
        </text>

        {/* Main Stage Deck */}
        <rect
          x={STAGE_X}
          y={STAGE_Y}
          width={STAGE_W}
          height={STAGE_H}
          fill="#141418"
          stroke="#3f3f46"
          strokeWidth="0.45"
          rx="0.6"
        />

        {/* LIGHTING ZONES RADIAL WASH OVERLAY */}
        <g clipPath="url(#stage-deck-clip)" pointerEvents="none">
          {ZONE_GRID.map((row, rIdx) =>
            row.map((zoneKey, cIdx) => {
              const color = lightingZones?.[zoneKey];
              if (!color || color === "off") return null;
              const { sx: cx, sy: cy } = resolveZoneCenterSvg(rIdx, cIdx);
              return (
                <ellipse
                  key={`wash-${zoneKey}`}
                  cx={cx}
                  cy={cy}
                  rx={STAGE_W / 2.6}
                  ry={STAGE_H / 2.2}
                  fill={`url(#wash-grad-${zoneKey})`}
                  style={{ transition: "opacity 450ms ease" }}
                />
              );
            })
          )}
        </g>

        {/* Upstage label */}
        <text
          x={VIEWBOX_W / 2}
          y={2.2}
          textAnchor="middle"
          fill="#71717a"
          fontSize="1.8"
          fontWeight="700"
          letterSpacing="0.3"
        >
          UPSTAGE / BACK WALL
        </text>

        {/* Apron curve */}
        {stageConfig.showApron && (
          <path
            d={`M ${STAGE_X} ${STAGE_Y + STAGE_H} Q ${VIEWBOX_W / 2} ${
              STAGE_Y + STAGE_H + 8
            } ${STAGE_X + STAGE_W} ${STAGE_Y + STAGE_H} Z`}
            fill="#18181f"
            stroke="#3f3f46"
            strokeWidth="0.35"
          />
        )}

        {/* Proscenium Arch Pillars */}
        <rect
          x={STAGE_X - 1.2}
          y={STAGE_Y + STAGE_H - 1.6}
          width={2.4}
          height={2.4}
          rx="0.3"
          fill="#52525b"
        />
        <rect
          x={STAGE_X + STAGE_W - 1.2}
          y={STAGE_Y + STAGE_H - 1.6}
          width={2.4}
          height={2.4}
          rx="0.3"
          fill="#52525b"
        />

        {/* Audience Label */}
        <text
          x={VIEWBOX_W / 2}
          y={VIEWBOX_H - 1.5}
          textAnchor="middle"
          fill="#a1a1aa"
          fontSize="2.1"
          fontWeight="700"
          letterSpacing="0.45"
        >
          AUDIENCE / HOUSE
        </text>

        {/* 9-Zone Stage Grid */}
        {stageConfig.showGrid && (
          <g pointerEvents="none">
            <line
              x1={STAGE_X + STAGE_W / 3}
              y1={STAGE_Y}
              x2={STAGE_X + STAGE_W / 3}
              y2={STAGE_Y + STAGE_H}
              stroke="#27272a"
              strokeWidth="0.3"
              strokeDasharray="1.2 1.2"
            />
            <line
              x1={STAGE_X + (STAGE_W * 2) / 3}
              y1={STAGE_Y}
              x2={STAGE_X + (STAGE_W * 2) / 3}
              y2={STAGE_Y + STAGE_H}
              stroke="#27272a"
              strokeWidth="0.3"
              strokeDasharray="1.2 1.2"
            />
            <line
              x1={STAGE_X}
              y1={STAGE_Y + STAGE_H / 3}
              x2={STAGE_X + STAGE_W}
              y2={STAGE_Y + STAGE_H / 3}
              stroke="#27272a"
              strokeWidth="0.3"
              strokeDasharray="1.2 1.2"
            />
            <line
              x1={STAGE_X}
              y1={STAGE_Y + (STAGE_H * 2) / 3}
              x2={STAGE_X + STAGE_W}
              y2={STAGE_Y + (STAGE_H * 2) / 3}
              stroke="#27272a"
              strokeWidth="0.3"
              strokeDasharray="1.2 1.2"
            />
            {ZONE_GRID.map((row, rIdx) =>
              row.map((label, cIdx) => {
                const isLit =
                  lightingZones?.[label] && lightingZones?.[label] !== "off";
                const { sx, sy } = resolveZoneCenterSvg(rIdx, cIdx);
                return (
                  <text
                    key={label}
                    x={sx}
                    y={sy}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={isLit ? "rgba(255,255,255,0.4)" : "#3f3f46"}
                    fontSize="2.7"
                    fontWeight="800"
                    letterSpacing="0.2"
                  >
                    {label}
                  </text>
                );
              })
            )}
          </g>
        )}

        {/* 5-FOOT ARCHITECTURAL STAGE GRID OVERLAY (Center Line + Plaster Line) */}
        {architecturalGrid && (
          <g
            data-testid="architectural-grid-5ft"
            clipPath="url(#stage-deck-clip)"
            pointerEvents="none"
          >
            {/* Vertical 5-foot lines radiating from Center Line */}
            {architecturalGrid.verticalLines.map((line) => (
              <g key={`v5-${line.feetFromOrigin}`}>
                <line
                  x1={line.svgCoord}
                  y1={STAGE_Y}
                  x2={line.svgCoord}
                  y2={STAGE_Y + STAGE_H}
                  stroke="rgba(56, 189, 248, 0.16)"
                  strokeWidth="0.18"
                />
                <text
                  x={line.svgCoord}
                  y={STAGE_Y + 1.8}
                  textAnchor="middle"
                  fill="rgba(125, 211, 252, 0.5)"
                  fontSize="1.2"
                  fontWeight="600"
                >
                  {line.label}
                </text>
              </g>
            ))}

            {/* Horizontal 5-foot lines stepping upstage from Plaster Line */}
            {architecturalGrid.horizontalLines.map((line) => (
              <g key={`h5-${line.feetFromOrigin}`}>
                <line
                  x1={STAGE_X}
                  y1={line.svgCoord}
                  x2={STAGE_X + STAGE_W}
                  y2={line.svgCoord}
                  stroke="rgba(56, 189, 248, 0.16)"
                  strokeWidth="0.18"
                />
                <text
                  x={STAGE_X + 1.1}
                  y={line.svgCoord - 0.55}
                  textAnchor="start"
                  fill="rgba(125, 211, 252, 0.5)"
                  fontSize="1.2"
                  fontWeight="600"
                >
                  {line.label}
                </text>
              </g>
            ))}

            {/* Center Line (CL) */}
            <line
              x1={architecturalGrid.centerLineSvgX}
              y1={STAGE_Y}
              x2={architecturalGrid.centerLineSvgX}
              y2={STAGE_Y + STAGE_H}
              stroke="rgba(56, 189, 248, 0.42)"
              strokeWidth="0.24"
              strokeDasharray="2.2 0.9 0.45 0.9"
            />
            <text
              x={architecturalGrid.centerLineSvgX + 0.8}
              y={STAGE_Y + 1.8}
              textAnchor="start"
              fill="rgba(125, 211, 252, 0.78)"
              fontSize="1.25"
              fontWeight="700"
            >
              CL (0&apos;)
            </text>

            {/* Plaster Line (PL) */}
            <line
              x1={STAGE_X}
              y1={architecturalGrid.plasterLineSvgY - 0.25}
              x2={STAGE_X + STAGE_W}
              y2={architecturalGrid.plasterLineSvgY - 0.25}
              stroke="rgba(251, 191, 36, 0.55)"
              strokeWidth="0.32"
              strokeDasharray="1.8 0.8"
            />
            <text
              x={STAGE_X + 1.1}
              y={architecturalGrid.plasterLineSvgY - 0.95}
              textAnchor="start"
              fill="rgba(253, 224, 71, 0.78)"
              fontSize="1.25"
              fontWeight="700"
            >
              PL (0&apos;)
            </text>
          </g>
        )}

        {/* TRAFFIC-FLOW HEATMAP OVERLAY */}
        {showTrafficHeatmap && trafficAnalysis && trafficAnalysis.cells.length > 0 && (
          <g
            data-testid="traffic-heatmap-2d"
            clipPath="url(#stage-deck-clip)"
            pointerEvents="none"
          >
            {trafficAnalysis.cells.map((cell) => {
              const cellW = STAGE_W / trafficAnalysis.gridCols;
              const cellH = STAGE_H / trafficAnalysis.gridRows;
              const x = STAGE_X + cell.col * cellW;
              const y = STAGE_Y + cell.row * cellH;
              const fill = heatmapIntensityToColor(cell.intensity);
              const opacity = clamp(0.14 + cell.intensity * 0.44, 0.14, 0.62);
              return (
                <g key={`hm-${cell.col}-${cell.row}`}>
                  <rect
                    x={x + 0.15}
                    y={y + 0.15}
                    width={Math.max(0.2, cellW - 0.3)}
                    height={Math.max(0.2, cellH - 0.3)}
                    rx="0.7"
                    fill={fill}
                    fillOpacity={opacity}
                  />
                  {cell.isBottleneck && (
                    <rect
                      x={x + 0.25}
                      y={y + 0.25}
                      width={Math.max(0.2, cellW - 0.5)}
                      height={Math.max(0.2, cellH - 0.5)}
                      rx="0.7"
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth="0.32"
                      strokeDasharray="0.9 0.6"
                    />
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* SET PIECES LAYER */}
        {setPieces.map((piece) => {
          const { sx, sy } = normalizedToSvg({ x: piece.x, z: piece.z });
          const pw = piece.w * STAGE_W;
          const ph = piece.d * STAGE_H;
          const isSelected = selectedPieceId === piece.id;

          return (
            <g
              key={piece.id}
              transform={`translate(${sx}, ${sy}) rotate(${piece.rotation})`}
              onPointerDown={(e) => handlePiecePointerDown(e, piece)}
              className={
                canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-default"
              }
            >
              {piece.shape === "circle" ? (
                <ellipse
                  cx={0}
                  cy={0}
                  rx={pw / 2}
                  ry={ph / 2}
                  fill={piece.color}
                  fillOpacity="0.84"
                  stroke={isSelected ? "#60a5fa" : "#a1a1aa"}
                  strokeWidth={isSelected ? "0.6" : "0.3"}
                />
              ) : (
                <rect
                  x={-pw / 2}
                  y={-ph / 2}
                  width={pw}
                  height={ph}
                  rx={piece.shape === "block" ? "0.6" : "0.35"}
                  fill={piece.color}
                  fillOpacity="0.84"
                  stroke={isSelected ? "#60a5fa" : "#a1a1aa"}
                  strokeWidth={isSelected ? "0.6" : "0.3"}
                />
              )}
              <text
                x={0}
                y={0.2}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#f4f4f5"
                fontSize="1.85"
                fontWeight="700"
                pointerEvents="none"
              >
                {piece.label.slice(0, 18)}
              </text>
            </g>
          );
        })}

        {/* MOTION ARROWS (Previous Keyframe / Beat N-1 -> Current) */}
        {actors.map((actor) => {
          if (!actor.previousPosition) return null;
          const arrow = computeMotionArrowGeometry(
            actor.previousPosition,
            actor.position
          );
          if (!arrow) return null;

          const paceTier = actor.movement?.paceTier;
          const isSprint = paceTier === "sprint";
          const isBrisk = paceTier === "brisk";
          const dotFill = isSprint
            ? "rgba(239, 68, 68, 0.72)"
            : isBrisk
            ? "rgba(245, 158, 11, 0.7)"
            : actor.isHighlighted
            ? "rgba(251, 191, 36, 0.55)"
            : "rgba(148, 163, 184, 0.4)";
          const lineStroke = isSprint
            ? "rgba(239, 68, 68, 0.92)"
            : isBrisk
            ? "rgba(245, 158, 11, 0.88)"
            : actor.isHighlighted
            ? "rgba(251, 191, 36, 0.85)"
            : "rgba(148, 163, 184, 0.55)";
          const markerEnd = isSprint
            ? "url(#motion-arrow-sprint)"
            : isBrisk
            ? "url(#motion-arrow-brisk)"
            : actor.isHighlighted
            ? "url(#motion-arrow-gold)"
            : "url(#motion-arrow)";

          return (
            <g key={`arrow-${actor.personId}`} pointerEvents="none">
              <circle
                cx={arrow.fromSvg.sx}
                cy={arrow.fromSvg.sy}
                r={isSprint ? 1.05 : 0.9}
                fill={dotFill}
              />
              <line
                x1={arrow.fromSvg.sx}
                y1={arrow.fromSvg.sy}
                x2={arrow.endSvg.sx}
                y2={arrow.endSvg.sy}
                stroke={lineStroke}
                strokeWidth={
                  isSprint
                    ? "0.58"
                    : isBrisk
                    ? "0.48"
                    : actor.isHighlighted
                    ? "0.5"
                    : "0.38"
                }
                strokeDasharray={isSprint ? "1.4 0.7" : "1.1 1.1"}
                markerEnd={markerEnd}
              />
            </g>
          );
        })}

        {/* ACTOR TOKENS LAYER (True-Scale Top-Down Silhouettes) */}
        {actors.map((actor) => {
          const { sx, sy } = normalizedToSvg(actor.position);
          const footprint = getActorFootprintSvg(
            actor.dimensions,
            stageDimensionsMeters
          );
          const isDraggingThis =
            activeDrag?.kind === "actor" && activeDrag.personId === actor.personId;
          const labelTopY = roundToThousandth(
            Math.max(2.35, footprint.noseTipY + 0.55)
          );
          const hitRadius = roundToThousandth(
            Math.max(2.6, footprint.shoulderRx + 0.55)
          );
          const paceTier = actor.movement?.paceTier;
          const isSprint = paceTier === "sprint";
          const isBrisk = paceTier === "brisk";
          const showSpeedBadge =
            actor.movement && (isSprint || isBrisk);
          const speedBadgeY = roundToThousandth(-(footprint.depthRy + 3.05));

          return (
            <g
              key={`actor-${actor.personId}`}
              onPointerDown={(e) => handleActorPointerDown(e, actor)}
              className={
                canEdit ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
              }
              style={{
                transform: `translate(${sx}px, ${sy}px)`,
                opacity: actor.opacity,
                transition:
                  isDraggingThis || isScrubbing || isPlaying
                    ? "none"
                    : "transform 550ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease",
              }}
            >
              {/* Generous invisible pointer hit target for touch & slim silhouettes */}
              <circle cx={0} cy={0} r={hitRadius} fill="transparent" />

              {/* Rotated true-scale shoulder/chest capsule + head/nose facing indicator */}
              <g transform={`rotate(${actor.facingDeg})`}>
                {(actor.isHighlighted || actor.isSelected || isSprint || isBrisk) && (
                  <ellipse
                    cx={0}
                    cy={0}
                    rx={footprint.selectionRx}
                    ry={footprint.selectionRy}
                    fill={
                      isSprint
                        ? "rgba(239, 68, 68, 0.28)"
                        : isBrisk
                        ? "rgba(245, 158, 11, 0.24)"
                        : actor.isHighlighted
                        ? "rgba(245, 158, 11, 0.28)"
                        : "rgba(96, 165, 250, 0.25)"
                    }
                    stroke={
                      isSprint
                        ? "#ef4444"
                        : isBrisk
                        ? "#f59e0b"
                        : actor.isHighlighted
                        ? "#fbbf24"
                        : "#60a5fa"
                    }
                    strokeWidth={isSprint ? "0.48" : "0.4"}
                  />
                )}

                {/* Facing-direction nose/brow pointer (+Y = downstage at 0 deg) */}
                <path
                  d={`M ${-footprint.headR * 0.48} ${footprint.headR * 0.5} L 0 ${
                    footprint.noseTipY
                  } L ${footprint.headR * 0.48} ${footprint.headR * 0.5} Z`}
                  fill={actor.isHighlighted ? "#fef08a" : "#e4e4e7"}
                  stroke={actor.color}
                  strokeWidth="0.14"
                  pointerEvents="none"
                />

                {/* Top-down shoulder & chest capsule */}
                <rect
                  x={-footprint.shoulderRx}
                  y={-footprint.depthRy}
                  width={footprint.shoulderRx * 2}
                  height={footprint.depthRy * 2}
                  rx={footprint.depthRy}
                  ry={footprint.depthRy}
                  fill={actor.color}
                  stroke={
                    isSprint
                      ? "#fca5a5"
                      : isBrisk
                      ? "#fde68a"
                      : actor.isHighlighted
                      ? "#fef08a"
                      : "#ffffff"
                  }
                  strokeWidth={actor.isHighlighted || isSprint ? "0.42" : "0.28"}
                />

                {/* Top-down head silhouette */}
                <circle
                  cx={0}
                  cy={0}
                  r={footprint.headR}
                  fill={actor.color}
                  stroke={
                    actor.isHighlighted
                      ? "#fef08a"
                      : "rgba(255, 255, 255, 0.9)"
                  }
                  strokeWidth="0.24"
                  pointerEvents="none"
                />
              </g>

              {/* Upright initials centered on actor silhouette */}
              <text
                x={0}
                y={0.12}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={actor.isHighlighted ? "#18181b" : "#ffffff"}
                fontSize="1.5"
                fontWeight="800"
                pointerEvents="none"
              >
                {actor.initials}
              </text>

              {/* Brisk / Sprint movement speed pill above silhouette */}
              {showSpeedBadge && actor.movement && (
                <g pointerEvents="none">
                  <rect
                    x={-4.6}
                    y={speedBadgeY}
                    width={9.2}
                    height={2.1}
                    rx="0.95"
                    fill={isSprint ? "rgba(127, 29, 29, 0.95)" : "rgba(120, 53, 15, 0.94)"}
                    stroke={isSprint ? "#f87171" : "#fbbf24"}
                    strokeWidth="0.22"
                  />
                  <text
                    x={0}
                    y={speedBadgeY + 1.12}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={isSprint ? "#fecaca" : "#fef3c7"}
                    fontSize="1.22"
                    fontWeight="800"
                  >
                    {`${actor.movement.speedFtPerSec.toFixed(1)} ft/s`}
                  </text>
                </g>
              )}

              {/* Tiny Mic Channel pip on top-right of actor silhouette */}
              {actor.micChannel && (
                <g pointerEvents="none">
                  <circle
                    cx={footprint.shoulderRx + 0.25}
                    cy={-(footprint.depthRy + 0.55)}
                    r={1.1}
                    fill="#10b981"
                    stroke="#09090b"
                    strokeWidth="0.22"
                  />
                  <text
                    x={footprint.shoulderRx + 0.25}
                    y={-(footprint.depthRy + 0.48)}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#052e16"
                    fontSize="1.15"
                    fontWeight="900"
                  >
                    {actor.micChannel}
                  </text>
                </g>
              )}

              {/* Legible name / role pill below silhouette */}
              <rect
                x={-5.8}
                y={labelTopY}
                width={11.6}
                height={2.5}
                rx="1.1"
                fill={
                  isSprint
                    ? "rgba(127, 29, 29, 0.92)"
                    : isBrisk
                    ? "rgba(120, 53, 15, 0.9)"
                    : actor.isHighlighted
                    ? "#b45309"
                    : "rgba(9, 9, 11, 0.88)"
                }
                stroke={
                  isSprint
                    ? "#ef4444"
                    : isBrisk
                    ? "#f59e0b"
                    : actor.isHighlighted
                    ? "#fbbf24"
                    : "rgba(63, 63, 70, 0.85)"
                }
                strokeWidth="0.22"
                pointerEvents="none"
              />
              <text
                x={0}
                y={labelTopY + 1.35}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={
                  isSprint
                    ? "#fee2e2"
                    : isBrisk || actor.isHighlighted
                    ? "#fef3c7"
                    : "#f4f4f5"
                }
                fontSize="1.5"
                fontWeight="700"
                pointerEvents="none"
              >
                {actor.shortLabel}
              </text>
            </g>
          );
        })}
        {/* COLLISION WARNING MARKERS */}
        {trafficAnalysis &&
          (showTrafficHeatmap
            ? trafficAnalysis.collisions
            : trafficAnalysis.collisionsByBeatIndex[activeBeatIndex] ?? []
          ).map((collision) => {
            const { sx, sy } = normalizedToSvg(collision.point);
            const isCritical = collision.severity === "critical";
            const accent = isCritical ? "#ef4444" : "#f59e0b";
            return (
              <g
                key={collision.id}
                transform={`translate(${sx}, ${sy})`}
                pointerEvents="none"
              >
                <title>
                  {`${collision.actorAName} & ${collision.actorBName} (${collision.minDistanceMeters.toFixed(2)}m · ${collision.beatLabel})`}
                </title>
                <circle
                  cx={0}
                  cy={0}
                  r={isCritical ? 2.5 : 2.1}
                  fill={accent}
                  fillOpacity="0.22"
                  stroke={accent}
                  strokeWidth="0.35"
                  strokeDasharray="0.8 0.5"
                />
                <circle
                  cx={0}
                  cy={0}
                  r={1.15}
                  fill={isCritical ? "#991b1b" : "#92400e"}
                  stroke={accent}
                  strokeWidth="0.28"
                />
                <text
                  x={0}
                  y={0.12}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#ffffff"
                  fontSize="1.5"
                  fontWeight="900"
                >
                  !
                </text>
              </g>
            );
          })}
      </svg>
    </div>
  );
}
