"use client";

import React from "react";
import type {
  StageActorMarker,
  StageDimensionsMeters,
  StageDragState,
} from "../blocking-types";
import {
  computeMotionArrowGeometry,
  getActorFootprintSvg,
  normalizedToSvg,
  roundToThousandth,
} from "../blocking-math";

interface StagePerformerNodesProps {
  actors: StageActorMarker[];
  stageDimensionsMeters: StageDimensionsMeters;
  activeDrag: StageDragState | null;
  canEdit: boolean;
  isPlaying: boolean;
  isScrubbing?: boolean;
  onActorPointerDown: (e: React.PointerEvent, actor: StageActorMarker) => void;
}

export default function StagePerformerNodes({
  actors,
  stageDimensionsMeters,
  activeDrag,
  canEdit,
  isPlaying,
  isScrubbing = false,
  onActorPointerDown,
}: StagePerformerNodesProps) {
  return (
    <>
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
            onPointerDown={(e) => onActorPointerDown(e, actor)}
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
    </>
  );
}
