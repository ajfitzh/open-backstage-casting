"use client";

import React from "react";
import type { NormalizedSetPiece } from "../blocking-types";
import { STAGE_H, STAGE_W, normalizedToSvg } from "../blocking-math";

interface StageSetPiecesProps {
  setPieces: NormalizedSetPiece[];
  selectedPieceId: string | null;
  canEdit: boolean;
  onPiecePointerDown: (e: React.PointerEvent, piece: NormalizedSetPiece) => void;
}

export default function StageSetPieces({
  setPieces,
  selectedPieceId,
  canEdit,
  onPiecePointerDown,
}: StageSetPiecesProps) {
  return (
    <>
      {setPieces.map((piece) => {
        const { sx, sy } = normalizedToSvg({ x: piece.x, z: piece.z });
        const pw = piece.w * STAGE_W;
        const ph = piece.d * STAGE_H;
        const isSelected = selectedPieceId === piece.id;

        return (
          <g
            key={piece.id}
            transform={`translate(${sx}, ${sy}) rotate(${piece.rotation})`}
            onPointerDown={(e) => onPiecePointerDown(e, piece)}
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
    </>
  );
}
