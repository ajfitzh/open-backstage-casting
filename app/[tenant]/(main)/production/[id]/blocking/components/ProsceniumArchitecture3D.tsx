"use client";

import React, { useMemo } from "react";
import type {
  CycloramaWashPalette,
  ResolvedVenueLightFixture,
  StageArchitectureMeters,
} from "../blocking-types";
import { FIVE_FEET_METERS } from "../blocking-math";
import {
  CycloramaBackdrop3D,
  TheatricalLightingRig,
} from "../StageFixtures3D";

export interface ProsceniumArchitectureProps {
  arch: StageArchitectureMeters;
  showGrid: boolean;
  showApron: boolean;
  showFiveFootGrid: boolean;
  showLightBeams: boolean;
  canEdit: boolean;
  draggingFocusFixtureId: string | null;
  spotFixtures: readonly ResolvedVenueLightFixture[];
  cycPalette: CycloramaWashPalette;
  onStartFocusDrag: (
    fixtureId: string,
    offsetXMeters: number,
    offsetZMeters: number
  ) => void;
  onClearSelection: () => void;
}

export function ProsceniumArchitecture({
  arch,
  showGrid,
  showApron,
  showFiveFootGrid,
  showLightBeams,
  canEdit,
  draggingFocusFixtureId,
  spotFixtures,
  cycPalette,
  onStartFocusDrag,
  onClearSelection,
}: ProsceniumArchitectureProps) {
  const {
    widthMeters: W,
    depthMeters: D,
    apronDepthMeters: apron,
    wingWidthMeters: wingW,
    prosceniumHeightMeters: prosH,
    deckElevationMeters: deckElev,
  } = arch;

  const deckThickness = 0.22;
  const pillarW = 0.65;
  const pillarD = 0.65;
  const headerH = 2.1;

  const fiveFootLines = useMemo(() => {
    if (!showFiveFootGrid) return null;
    const verticalXs: number[] = [];
    for (let step = 1; step * FIVE_FEET_METERS < W / 2 - 0.05; step += 1) {
      const x = step * FIVE_FEET_METERS;
      verticalXs.push(-x, x);
    }
    const horizontalZs: number[] = [];
    for (let step = 1; step * FIVE_FEET_METERS < D - 0.05; step += 1) {
      horizontalZs.push(-step * FIVE_FEET_METERS);
    }
    return { verticalXs, horizontalZs };
  }, [showFiveFootGrid, W, D]);

  return (
    <group>
      {/* Auditorium House Floor at -deckElevationMeters */}
      <mesh
        position={[0, -deckElev - 0.05, apron + 8]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onClearSelection();
        }}
      >
        <planeGeometry args={[W + wingW * 2 + 16, D + apron + 28]} />
        <meshStandardMaterial color="#09090d" roughness={0.95} metalness={0.05} />
      </mesh>

      {/* Main Dark Wood Playing Stage Deck (top at y = 0) */}
      <mesh
        position={[0, -deckThickness / 2, -D / 2]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onClearSelection();
        }}
      >
        <boxGeometry args={[W, deckThickness, D]} />
        <meshStandardMaterial color="#2a2019" roughness={0.82} metalness={0.06} />
      </mesh>

      {/* Subtle wood plank tonal strips across deck for depth perception */}
      {Array.from({ length: 6 }, (_, idx) => {
        const z = -((idx + 0.5) * D) / 6;
        return (
          <mesh
            key={`plank-${idx}`}
            position={[0, 0.002, z]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <planeGeometry args={[W - 0.08, D / 12]} />
            <meshStandardMaterial
              color={idx % 2 === 0 ? "#231a14" : "#30241c"}
              roughness={0.86}
              transparent
              opacity={0.35}
            />
          </mesh>
        );
      })}

      {/* Stage Sub-structure Skirt / Apron Facia down to House Floor */}
      {deckElev > 0.05 && (
        <mesh
          position={[
            0,
            -deckElev / 2 - deckThickness / 2,
            showApron ? apron / 2 - D / 2 : -D / 2,
          ]}
        >
          <boxGeometry
            args={[
              W + wingW * 2,
              Math.max(0.1, deckElev - deckThickness),
              D + (showApron ? apron : 0),
            ]}
          />
          <meshStandardMaterial color="#121216" roughness={0.92} />
        </mesh>
      )}

      {/* Downstage Front Apron (6ft for Spotsylvania HS) */}
      {showApron && apron > 0.05 && (
        <mesh
          position={[0, -deckThickness / 2, apron / 2]}
          receiveShadow
          onClick={(e) => {
            e.stopPropagation();
            onClearSelection();
          }}
        >
          <boxGeometry args={[W, deckThickness, apron]} />
          <meshStandardMaterial color="#241c16" roughness={0.85} metalness={0.05} />
        </mesh>
      )}

      {/* Subtle Plaster Line Strip at Z = 0 separating Apron from Playing Area */}
      <mesh position={[0, 0.009, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[W, 0.09]} />
        <meshBasicMaterial color="#f59e0b" transparent opacity={0.62} />
      </mesh>

      {/* Offstage Wing Zones — Stage Left (-X) and Stage Right (+X) */}
      {wingW > 0.1 && (
        <>
          <mesh
            position={[-(W / 2 + wingW / 2), -deckThickness / 2, -D / 2]}
            receiveShadow
            onClick={(e) => {
              e.stopPropagation();
              onClearSelection();
            }}
          >
            <boxGeometry args={[wingW, deckThickness * 0.96, D]} />
            <meshStandardMaterial
              color="#14151b"
              roughness={0.9}
              transparent
              opacity={0.72}
            />
          </mesh>
          <mesh
            position={[W / 2 + wingW / 2, -deckThickness / 2, -D / 2]}
            receiveShadow
            onClick={(e) => {
              e.stopPropagation();
              onClearSelection();
            }}
          >
            <boxGeometry args={[wingW, deckThickness * 0.96, D]} />
            <meshStandardMaterial
              color="#14151b"
              roughness={0.9}
              transparent
              opacity={0.72}
            />
          </mesh>

          {/* Subtle wing dividing edge lines */}
          <mesh position={[-W / 2, 0.008, -D / 2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.05, D]} />
            <meshBasicMaterial color="#52525b" transparent opacity={0.55} />
          </mesh>
          <mesh position={[W / 2, 0.008, -D / 2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.05, D]} />
            <meshBasicMaterial color="#52525b" transparent opacity={0.55} />
          </mesh>
        </>
      )}

      {/* Proscenium Arch / Portal Frame at Z = 0 (20ft trim height for Spotsylvania HS) */}
      <group position={[0, 0, 0]}>
        {/* Left Portal Leg */}
        <mesh position={[-(W / 2 + pillarW / 2), prosH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[pillarW, prosH, pillarD]} />
          <meshStandardMaterial color="#1f2028" roughness={0.75} metalness={0.18} />
        </mesh>
        {/* Right Portal Leg */}
        <mesh position={[W / 2 + pillarW / 2, prosH / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[pillarW, prosH, pillarD]} />
          <meshStandardMaterial color="#1f2028" roughness={0.75} metalness={0.18} />
        </mesh>
        {/* Proscenium Header / Valance Beam */}
        <mesh position={[0, prosH + headerH / 2, 0]} castShadow>
          <boxGeometry args={[W + pillarW * 2 + wingW * 0.6, headerH, pillarD * 1.1]} />
          <meshStandardMaterial color="#181820" roughness={0.82} metalness={0.15} />
        </mesh>
        {/* Subtle warm trim accent along proscenium opening */}
        <mesh position={[0, prosH + 0.05, pillarD * 0.56]}>
          <boxGeometry args={[W + 0.1, 0.1, 0.06]} />
          <meshStandardMaterial color="#52525b" roughness={0.5} metalness={0.4} />
        </mesh>
      </group>

      {/* Dynamic Cyclorama / Upstage Back Wall with Backlight Strip Wash at Z = -D */}
      <CycloramaBackdrop3D arch={arch} palette={cycPalette} />

      {/* 9-Zone Stage Floor Grid Lines */}
      {showGrid && (
        <group position={[0, 0.008, 0]}>
          {[-W / 6, W / 6].map((x, idx) => (
            <mesh key={`zone-v-${idx}`} position={[x, 0, -D / 2]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.04, D]} />
              <meshBasicMaterial color="#71717a" transparent opacity={0.28} />
            </mesh>
          ))}
          {[-D / 3, (-2 * D) / 3].map((z, idx) => (
            <mesh key={`zone-h-${idx}`} position={[0, 0, z]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[W, 0.04]} />
              <meshBasicMaterial color="#71717a" transparent opacity={0.28} />
            </mesh>
          ))}
        </group>
      )}

      {/* 5-Foot Architectural Grid Overlay (CL + 5' intervals) */}
      {fiveFootLines && (
        <group position={[0, 0.011, 0]}>
          {/* Center Line (CL) */}
          <mesh position={[0, 0, -D / 2]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.055, D]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.55} />
          </mesh>
          {fiveFootLines.verticalXs.map((x, idx) => (
            <mesh key={`arch-v-${idx}`} position={[x, 0, -D / 2]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.03, D]} />
              <meshBasicMaterial color="#38bdf8" transparent opacity={0.24} />
            </mesh>
          ))}
          {fiveFootLines.horizontalZs.map((z, idx) => (
            <mesh key={`arch-h-${idx}`} position={[0, 0, z]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[W, 0.03]} />
              <meshBasicMaterial color="#38bdf8" transparent opacity={0.24} />
            </mesh>
          ))}
        </group>
      )}

      {/* Venue Lighting Rig (FOH, Electrics, Ceiling Pucks, Rear Booth & Side Trees) */}
      <TheatricalLightingRig
        arch={arch}
        fixtures={spotFixtures}
        showLightBeams={showLightBeams}
        canEdit={canEdit}
        draggingFocusFixtureId={draggingFocusFixtureId}
        onStartFocusDrag={onStartFocusDrag}
      />
    </group>
  );
}
