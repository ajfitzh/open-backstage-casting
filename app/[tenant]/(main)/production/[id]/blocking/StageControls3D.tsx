"use client";

import React, { useCallback, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type {
  CameraPresetId,
  NormalizedStageCoord,
  StageArchitectureMeters,
} from "./blocking-types";
import {
  computeFacingAngleFromWorldDelta,
  worldMetersToNormalized,
} from "./blocking-math";

export const DECK_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export type OrbitControlsInstance = React.ComponentRef<typeof OrbitControls>;

export type ActiveDrag3D =
  | {
      kind: "actor-move";
      personId: string;
      offsetXMeters: number;
      offsetZMeters: number;
    }
  | {
      kind: "actor-rotate";
      personId: string;
      centerXMeters: number;
      centerZMeters: number;
    }
  | {
      kind: "piece-move";
      pieceId: string;
      offsetXMeters: number;
      offsetZMeters: number;
    }
  | {
      kind: "fixture-focus";
      fixtureId: string;
      offsetXMeters: number;
      offsetZMeters: number;
    }
  | null;

export function intersectRayWithDeck(
  ray: THREE.Ray,
  fallbackPoint: THREE.Vector3
): { x: number; z: number } {
  const hit = new THREE.Vector3();
  if (ray.intersectPlane(DECK_PLANE, hit) !== null) {
    return { x: hit.x, z: hit.z };
  }
  return { x: fallbackPoint.x, z: fallbackPoint.z };
}

interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESET_BUTTONS: ReadonlyArray<{
  id: CameraPresetId;
  label: string;
}> = [
  { id: "house-center", label: "House Center" },
  { id: "balcony", label: "Balcony" },
  { id: "directors-table", label: "Director's Table" },
  { id: "stage-left-wing", label: "Stage Left Wing" },
  { id: "top-down", label: "Top-Down" },
];

export function getCameraPoseForPreset(
  preset: CameraPresetId,
  arch: StageArchitectureMeters
): CameraPose {
  const {
    widthMeters: W,
    depthMeters: D,
    apronDepthMeters: apron,
    wingWidthMeters: wingW,
    prosceniumHeightMeters: prosH,
    deckElevationMeters: deckElev,
  } = arch;

  const midZ = -D * 0.44;
  // Audience standing/mid-house eye height (~1.65m above house floor) relative to stage deck (y=0)
  const houseEyeY = Math.max(0.55, 1.65 - deckElev);

  switch (preset) {
    case "house-center":
      return {
        position: [0, houseEyeY, apron + Math.max(9.5, D * 1.05)],
        target: [0, 1.45, midZ],
      };
    case "balcony":
      return {
        position: [0, prosH * 0.95 + 1.4, apron + Math.max(12.5, D * 1.45)],
        target: [0, 0.85, midZ],
      };
    case "directors-table":
      return {
        position: [W * 0.12, 2.65, apron + Math.max(6.5, D * 0.78)],
        target: [0, 1.15, midZ],
      };
    case "stage-left-wing":
      return {
        position: [-(W / 2 + Math.max(1.8, wingW * 0.58)), 2.35, -D * 0.34],
        target: [W * 0.14, 1.25, -D * 0.48],
      };
    case "top-down":
      return {
        position: [0, Math.max(W, D) * 1.25 + 3.5, midZ + 0.02],
        target: [0, 0, midZ],
      };
  }
}

export interface CameraRigProps {
  pose: CameraPose;
  transitionNonce: number;
  maxDistance: number;
  orbitEnabled: boolean;
  controlsRef: React.MutableRefObject<OrbitControlsInstance | null>;
}

export function CameraRig({
  pose,
  transitionNonce,
  maxDistance,
  orbitEnabled,
  controlsRef,
}: CameraRigProps) {
  const { camera, invalidate } = useThree();
  const desiredPosRef = useRef(new THREE.Vector3(...pose.position));
  const desiredTargetRef = useRef(new THREE.Vector3(...pose.target));
  const isTransitioningRef = useRef(true);

  useEffect(() => {
    desiredPosRef.current.set(...pose.position);
    desiredTargetRef.current.set(...pose.target);
    isTransitioningRef.current = true;
    invalidate();
  }, [pose, transitionNonce, invalidate]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = orbitEnabled;
    }
  }, [controlsRef, orbitEnabled]);

  const handleOrbitStart = useCallback(() => {
    isTransitioningRef.current = false;
  }, []);

  const handleOrbitChange = useCallback(() => {
    invalidate();
  }, [invalidate]);

  useFrame((_, delta) => {
    if (!isTransitioningRef.current) return;
    const controls = controlsRef.current;
    const alpha = Math.min(1, delta * 6.5);

    camera.position.lerp(desiredPosRef.current, alpha);
    if (controls) {
      controls.target.lerp(desiredTargetRef.current, alpha);
      controls.update();
    }

    const posDone = camera.position.distanceTo(desiredPosRef.current) < 0.04;
    const targetDone =
      !controls || controls.target.distanceTo(desiredTargetRef.current) < 0.04;
    if (posDone && targetDone) {
      camera.position.copy(desiredPosRef.current);
      if (controls) {
        controls.target.copy(desiredTargetRef.current);
        controls.update();
      }
      isTransitioningRef.current = false;
    }
    // Keep requesting frames only while this camera transition is actively interpolating
    invalidate();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={orbitEnabled}
      enableDamping
      dampingFactor={0.08}
      minDistance={2.5}
      maxDistance={maxDistance}
      minPolarAngle={0.04}
      maxPolarAngle={Math.PI / 2 - 0.03}
      onStart={handleOrbitStart}
      onChange={handleOrbitChange}
    />
  );
}

export interface StageDragController3DProps {
  activeDrag: ActiveDrag3D;
  arch: StageArchitectureMeters;
  onMoveActor?: (personId: string, coord: NormalizedStageCoord) => void;
  onRotateActor?: (personId: string, facingDeg: number) => void;
  onMovePiece?: (pieceId: string, coord: NormalizedStageCoord) => void;
  onMoveFixtureFocus?: (fixtureId: string, coord: NormalizedStageCoord) => void;
  onEndDrag: (finishedDrag: NonNullable<ActiveDrag3D>) => void;
}

export function StageDragController3D({
  activeDrag,
  arch,
  onMoveActor,
  onRotateActor,
  onMovePiece,
  onMoveFixtureFocus,
  onEndDrag,
}: StageDragController3DProps) {
  const { camera, gl, invalidate } = useThree();
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);

  const callbacksRef = useRef({
    onMoveActor,
    onRotateActor,
    onMovePiece,
    onMoveFixtureFocus,
    onEndDrag,
  });

  useEffect(() => {
    callbacksRef.current = {
      onMoveActor,
      onRotateActor,
      onMovePiece,
      onMoveFixtureFocus,
      onEndDrag,
    };
  }, [onMoveActor, onRotateActor, onMovePiece, onMoveFixtureFocus, onEndDrag]);

  useEffect(() => {
    invalidate();
  }, [activeDrag, invalidate]);

  useEffect(() => {
    if (!activeDrag) return;
    const domElement = gl.domElement;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      ndc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(DECK_PLANE, hitPoint) === null) return;

      if (activeDrag.kind === "piece-move") {
        const coord = worldMetersToNormalized(
          {
            xMeters: hitPoint.x + activeDrag.offsetXMeters,
            zMeters: hitPoint.z + activeDrag.offsetZMeters,
          },
          arch
        );
        callbacksRef.current.onMovePiece?.(activeDrag.pieceId, coord);
        invalidate();
      } else if (activeDrag.kind === "actor-move") {
        const coord = worldMetersToNormalized(
          {
            xMeters: hitPoint.x + activeDrag.offsetXMeters,
            zMeters: hitPoint.z + activeDrag.offsetZMeters,
          },
          arch
        );
        callbacksRef.current.onMoveActor?.(activeDrag.personId, coord);
        invalidate();
      } else if (activeDrag.kind === "actor-rotate") {
        const dx = hitPoint.x - activeDrag.centerXMeters;
        const dz = hitPoint.z - activeDrag.centerZMeters;
        if (Math.hypot(dx, dz) >= 0.04) {
          const nextFacingDeg = computeFacingAngleFromWorldDelta(dx, dz);
          callbacksRef.current.onRotateActor?.(
            activeDrag.personId,
            nextFacingDeg
          );
          invalidate();
        }
      } else if (activeDrag.kind === "fixture-focus") {
        const coord = worldMetersToNormalized(
          {
            xMeters: hitPoint.x + activeDrag.offsetXMeters,
            zMeters: hitPoint.z + activeDrag.offsetZMeters,
          },
          arch
        );
        callbacksRef.current.onMoveFixtureFocus?.(activeDrag.fixtureId, coord);
        invalidate();
      }
    };

    const handleFinish = () => {
      callbacksRef.current.onEndDrag(activeDrag);
      invalidate();
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handleFinish);
    window.addEventListener("pointercancel", handleFinish);
    window.addEventListener("blur", handleFinish);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handleFinish);
      window.removeEventListener("pointercancel", handleFinish);
      window.removeEventListener("blur", handleFinish);
    };
  }, [activeDrag, arch, camera, gl, hitPoint, invalidate, ndc, raycaster]);

  return null;
}

export function StageDemandInvalidator({
  isPlaying,
  isScrubbing,
  actors,
  setPieces,
  lightingZones,
  fixtureOverrides,
  showLightBeams,
  showFiveFootGrid,
  selectedActorId,
  selectedPieceId,
  stageArchitecture,
}: {
  isPlaying: boolean;
  isScrubbing: boolean;
  actors: unknown;
  setPieces: unknown;
  lightingZones: unknown;
  fixtureOverrides: unknown;
  showLightBeams: boolean;
  showFiveFootGrid: boolean;
  selectedActorId: string | null;
  selectedPieceId: string | null;
  stageArchitecture: unknown;
}) {
  const { invalidate } = useThree();

  useEffect(() => {
    invalidate();
  }, [
    invalidate,
    isPlaying,
    isScrubbing,
    actors,
    setPieces,
    lightingZones,
    fixtureOverrides,
    showLightBeams,
    showFiveFootGrid,
    selectedActorId,
    selectedPieceId,
    stageArchitecture,
  ]);

  return null;
}

export interface BlockingStage3DErrorBoundaryProps {
  onSwitchTo2D?: () => void;
  children: React.ReactNode;
}

interface BlockingStage3DErrorBoundaryState {
  error: Error | null;
  retryKey: number;
}

export class BlockingStage3DErrorBoundary extends React.Component<
  BlockingStage3DErrorBoundaryProps,
  BlockingStage3DErrorBoundaryState
> {
  constructor(props: BlockingStage3DErrorBoundaryProps) {
    super(props);
    this.state = { error: null, retryKey: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<BlockingStage3DErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[BlockingStage3D] 3D render error:", error, info.componentStack);
  }

  handleRetry = () => {
    this.setState((prev) => ({ error: null, retryKey: prev.retryKey + 1 }));
  };

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="relative w-full aspect-[100/65] min-h-[320px] bg-zinc-950 border border-zinc-800 rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-3 shadow-xl"
        >
          <p className="text-sm font-bold text-zinc-100">
            3D Stage View Unavailable
          </p>
          <p className="text-xs text-zinc-400 max-w-md font-mono break-words">
            {this.state.error.message || "WebGL rendering failed on this device."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
            >
              Retry 3D View
            </button>
            {this.props.onSwitchTo2D && (
              <button
                type="button"
                onClick={this.props.onSwitchTo2D}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition"
              >
                Switch to 2D View
              </button>
            )}
          </div>
        </div>
      );
    }

    return <React.Fragment key={this.state.retryKey}>{this.props.children}</React.Fragment>;
  }
}
