"use client";

import React from "react";
import type { StageArchitectureMeters } from "../blocking-types";
import { normalizedToWorldMeters } from "../blocking-math";
import {
  type TrafficFlowAnalysis,
  heatmapIntensityToColor,
} from "@/app/lib/traffic-flow";

export interface TrafficHeatmapAndCollisions3DProps {
  arch: StageArchitectureMeters;
  showTrafficHeatmap: boolean;
  trafficAnalysis: TrafficFlowAnalysis | null;
  activeBeatIndex: number;
}

export function TrafficHeatmapAndCollisions3D({
  arch,
  showTrafficHeatmap,
  trafficAnalysis,
  activeBeatIndex,
}: TrafficHeatmapAndCollisions3DProps) {
  if (!trafficAnalysis) return null;

  const cellWidthM = arch.widthMeters / trafficAnalysis.gridCols;
  const cellDepthM = arch.depthMeters / trafficAnalysis.gridRows;
  const visibleCollisions = showTrafficHeatmap
    ? trafficAnalysis.collisions
    : trafficAnalysis.collisionsByBeatIndex[activeBeatIndex] ?? [];

  if (!showTrafficHeatmap && visibleCollisions.length === 0) return null;

  return (
    <group>
      {showTrafficHeatmap &&
        trafficAnalysis.cells.map((cell) => {
          const { xMeters, zMeters } = normalizedToWorldMeters(
            { x: cell.centerX, z: cell.centerZ },
            arch
          );
          const color = heatmapIntensityToColor(cell.intensity);
          const opacity = Math.min(0.62, 0.14 + cell.intensity * 0.44);
          return (
            <group key={`hm3d-${cell.col}-${cell.row}`} position={[xMeters, 0.016, zMeters]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[cellWidthM * 0.92, cellDepthM * 0.92]} />
                <meshBasicMaterial
                  color={color}
                  transparent
                  opacity={opacity}
                  depthWrite={false}
                />
              </mesh>
              {cell.isBottleneck && (
                <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry
                    args={[
                      Math.min(cellWidthM, cellDepthM) * 0.34,
                      Math.min(cellWidthM, cellDepthM) * 0.44,
                      24,
                    ]}
                  />
                  <meshBasicMaterial
                    color="#fbbf24"
                    transparent
                    opacity={0.85}
                    depthWrite={false}
                  />
                </mesh>
              )}
            </group>
          );
        })}

      {visibleCollisions.map((collision) => {
        const { xMeters, zMeters } = normalizedToWorldMeters(collision.point, arch);
        const isCritical = collision.severity === "critical";
        const color = isCritical ? "#ef4444" : "#f59e0b";
        const ringR = isCritical ? 0.48 : 0.4;
        return (
          <group key={`col3d-${collision.id}`} position={[xMeters, 0.022, zMeters]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[ringR * 0.72, ringR, 28]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={0.9}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0, 0.65, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 1.25, 12]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={0.75}
                depthWrite={false}
              />
            </mesh>
            <mesh position={[0, 1.42, 0]}>
              <octahedronGeometry args={[0.14, 0]} />
              <meshBasicMaterial color={color} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
