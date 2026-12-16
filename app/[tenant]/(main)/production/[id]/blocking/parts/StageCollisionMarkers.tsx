"use client";

import React from "react";
import type { TrafficCollisionWarning } from "@/app/lib/traffic-flow";
import { normalizedToSvg } from "../blocking-math";

interface StageCollisionMarkersProps {
  collisions: TrafficCollisionWarning[];
}

export default function StageCollisionMarkers({
  collisions,
}: StageCollisionMarkersProps) {
  if (!collisions.length) return null;

  return (
    <>
      {collisions.map((collision) => {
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
    </>
  );
}
