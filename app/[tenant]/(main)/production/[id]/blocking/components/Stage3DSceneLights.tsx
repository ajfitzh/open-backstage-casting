"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { StageArchitectureMeters } from "../blocking-types";
import { cameraDistanceIsClose } from "../pov-camera-math";

export function CameraLabelProximity({
  onChange,
}: {
  onChange: (close: boolean) => void;
}) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls);
  const closeRef = useRef(false);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useFrame(() => {
    const target = (controls as { target?: THREE.Vector3 } | null)?.target;
    const distance = target
      ? camera.position.distanceTo(target)
      : Math.hypot(camera.position.x, camera.position.y, camera.position.z);
    const next = cameraDistanceIsClose(distance, closeRef.current);
    if (next === closeRef.current) return;
    closeRef.current = next;
    onChangeRef.current(next);
  });

  return null;
}

export function StageCanvasResize({ layoutKey }: { layoutKey: string }) {
  const invalidate = useThree((state) => state.invalidate);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);

  useEffect(() => {
    invalidate();
  }, [layoutKey, width, height, invalidate]);

  return null;
}

export interface Stage3DSceneLightsProps {
  safeArch: StageArchitectureMeters;
  hasActiveLightingCues: boolean;
  isExplicitBlackout: boolean;
  ambientFill: number;
  ambientColor: string;
  hasHighSpill: boolean;
}

export function Stage3DSceneLights({
  safeArch,
  hasActiveLightingCues,
  isExplicitBlackout,
  ambientFill,
  ambientColor,
  hasHighSpill,
}: Stage3DSceneLightsProps) {
  if (hasActiveLightingCues) {
    return (
      <>
        <ambientLight intensity={ambientFill} color={ambientColor} />
        <hemisphereLight
          args={[ambientColor, "#1c1917", Math.min(0.45, ambientFill * 1.15)]}
        />
        {/* Side-window matinee spill fill when ambientFill models uncurtained sanctuary windows */}
        {hasHighSpill ? (
          <directionalLight
            position={[
              safeArch.widthMeters * 0.9,
              safeArch.prosceniumHeightMeters * 0.85,
              4,
            ]}
            intensity={ambientFill * 1.1}
            color={ambientColor}
          />
        ) : (
          <directionalLight
            position={[6, safeArch.prosceniumHeightMeters + 6, 12]}
            intensity={0.14}
            color="#e2e8f0"
          />
        )}
      </>
    );
  }

  if (isExplicitBlackout) {
    return (
      <>
        <ambientLight intensity={ambientFill} color={ambientColor} />
        <hemisphereLight
          args={[ambientColor, "#09090b", Math.min(0.32, ambientFill * 0.9)]}
        />
      </>
    );
  }

  return (
    <>
      {/* Rehearsal Worklight fallback when no lighting cues are programmed */}
      <ambientLight intensity={Math.max(0.28, ambientFill)} color={ambientColor} />
      <hemisphereLight args={[ambientColor, "#1c1917", 0.34]} />
      <directionalLight
        position={[6, safeArch.prosceniumHeightMeters + 6, 10]}
        intensity={0.82}
        color="#fff7ed"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
      />
    </>
  );
}
