"use client";

import React from "react";
import { STAGE_ZONE_KEYS } from "@/app/lib/blocking-export";
import { heatmapIntensityToColor, type TrafficFlowAnalysis } from "@/app/lib/traffic-flow";
import type {
  ArchitecturalGridGeometry,
  BlockingStageConfig,
  StageZoneKey,
} from "../blocking-types";
import {
  STAGE_H,
  STAGE_W,
  STAGE_X,
  STAGE_Y,
  VIEWBOX_H,
  VIEWBOX_W,
  ZONE_GRID,
  clamp,
  resolveZoneCenterSvg,
} from "../blocking-math";

interface StageSvgCanvasProps {
  stageConfig: BlockingStageConfig;
  lightingZones?: Partial<Record<StageZoneKey, string>>;
  architecturalGrid: ArchitecturalGridGeometry | null;
  showTrafficHeatmap?: boolean;
  trafficAnalysis?: TrafficFlowAnalysis | null;
}

export default function StageSvgCanvas({
  stageConfig,
  lightingZones,
  architecturalGrid,
  showTrafficHeatmap = false,
  trafficAnalysis = null,
}: StageSvgCanvasProps) {
  return (
    <>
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
    </>
  );
}
