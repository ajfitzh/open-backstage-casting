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
import {
  type PovCameraPose,
  ORBIT_MAX_DISTANCE_METERS,
  ORBIT_MIN_DISTANCE_METERS,
  clampPoseToOrbitDistance,
  computeOrbitPresetPose,
} from "./pov-camera-math";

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

export type CameraPose = PovCameraPose;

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
  return computeOrbitPresetPose(preset, arch);
}

export interface CameraRigProps {
  pose: CameraPose;
  transitionNonce: number;
  orbitEnabled: boolean;
  isPovActive: boolean;
  followLive?: boolean;
  controlsRef: React.MutableRefObject<OrbitControlsInstance | null>;
}

export function CameraRig({
  pose,
  transitionNonce,
  orbitEnabled,
  isPovActive,
  followLive = false,
  controlsRef,
}: CameraRigProps) {
  const invalidate = useThree((state) => state.invalidate);
  const gl = useThree((state) => state.gl);
  const desiredPosRef = useRef(new THREE.Vector3(...pose.position));
  const desiredTargetRef = useRef(new THREE.Vector3(...pose.target));
  const desiredFovRef = useRef(pose.fov);
  const currentLookAtRef = useRef(new THREE.Vector3(...pose.target));
  const isTransitioningRef = useRef(true);
  const wasPovActiveRef = useRef(isPovActive);

  const effectiveOrbitEnabled = orbitEnabled && !isPovActive;

  useEffect(() => {
    const controls = controlsRef.current;
    // When exiting POV mode, seed OrbitControls target from the current POV lookAt vector
    // so the return transition back to the default orbit/director view is seamless.
    if (wasPovActiveRef.current && !isPovActive && controls) {
      controls.target.copy(currentLookAtRef.current);
      controls.update();
    } else if (!wasPovActiveRef.current && isPovActive && controls) {
      currentLookAtRef.current.copy(controls.target);
    }
    wasPovActiveRef.current = isPovActive;

    // POV keeps its own sightline and disables OrbitControls, so dolly limits
    // do not apply. Orbit presets are pulled onto the 2.5–32m ray so the
    // transition target and controls.update() agree and don't snap at the end.
    const orbitPose = isPovActive ? pose : clampPoseToOrbitDistance(pose);
    desiredPosRef.current.set(...orbitPose.position);
    desiredTargetRef.current.set(...orbitPose.target);
    desiredFovRef.current = orbitPose.fov;
    isTransitioningRef.current = true;
    invalidate();
  }, [pose, transitionNonce, isPovActive, controlsRef, invalidate]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = effectiveOrbitEnabled;
    }
  }, [controlsRef, effectiveOrbitEnabled]);

  const handleOrbitStart = useCallback(() => {
    if (!isPovActive) {
      isTransitioningRef.current = false;
    }
  }, [isPovActive]);

  const handleOrbitChange = useCallback(() => {
    invalidate();
  }, [invalidate]);

  useFrame((state, delta) => {
    if (!isTransitioningRef.current) return;
    const frameCamera = state.camera;
    const controls = controlsRef.current;
    const lerpSpeed = isPovActive && followLive ? 14 : 6.5;
    const alpha = Math.min(1, delta * lerpSpeed);

    frameCamera.position.lerp(desiredPosRef.current, alpha);

    let fovDone = true;
    if (frameCamera instanceof THREE.PerspectiveCamera) {
      const nextFov = THREE.MathUtils.lerp(
        frameCamera.fov,
        desiredFovRef.current,
        alpha
      );
      if (Math.abs(nextFov - frameCamera.fov) > 0.001) {
        frameCamera.fov = nextFov;
        frameCamera.updateProjectionMatrix();
      }
      fovDone = Math.abs(frameCamera.fov - desiredFovRef.current) < 0.2;
    }

    if (isPovActive) {
      currentLookAtRef.current.lerp(desiredTargetRef.current, alpha);
      frameCamera.lookAt(currentLookAtRef.current);
    } else if (controls) {
      controls.target.lerp(desiredTargetRef.current, alpha);
      currentLookAtRef.current.copy(controls.target);
      controls.update();
    } else {
      currentLookAtRef.current.lerp(desiredTargetRef.current, alpha);
      frameCamera.lookAt(currentLookAtRef.current);
    }

    const posDone = frameCamera.position.distanceTo(desiredPosRef.current) < 0.04;
    const targetDone = isPovActive
      ? currentLookAtRef.current.distanceTo(desiredTargetRef.current) < 0.04
      : !controls || controls.target.distanceTo(desiredTargetRef.current) < 0.04;

    if (posDone && targetDone && fovDone) {
      frameCamera.position.copy(desiredPosRef.current);
      if (frameCamera instanceof THREE.PerspectiveCamera) {
        if (frameCamera.fov !== desiredFovRef.current) {
          frameCamera.fov = desiredFovRef.current;
          frameCamera.updateProjectionMatrix();
        }
      }
      if (isPovActive) {
        currentLookAtRef.current.copy(desiredTargetRef.current);
        frameCamera.lookAt(currentLookAtRef.current);
      } else if (controls) {
        controls.target.copy(desiredTargetRef.current);
        currentLookAtRef.current.copy(desiredTargetRef.current);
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
      domElement={gl.domElement}
      makeDefault
      enabled={effectiveOrbitEnabled}
      enableDamping
      dampingFactor={0.08}
      enableZoom
      enablePan
      minDistance={ORBIT_MIN_DISTANCE_METERS}
      maxDistance={ORBIT_MAX_DISTANCE_METERS}
      minPolarAngle={0.04}
      maxPolarAngle={Math.PI / 2 - 0.03}
      touches={{
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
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
  isPovActive,
  povTargetKey,
  showTrafficHeatmap = false,
  trafficAnalysis,
  choreoIsPlaying = false,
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
  isPovActive: boolean;
  povTargetKey: string;
  showTrafficHeatmap?: boolean;
  trafficAnalysis?: unknown;
  choreoIsPlaying?: boolean;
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
    isPovActive,
    povTargetKey,
    showTrafficHeatmap,
    trafficAnalysis,
    choreoIsPlaying,
  ]);

  // Targeted frame invalidation loop while D4 BPM choreography playback is active
  useEffect(() => {
    if (!choreoIsPlaying) return;
    let rafId = 0;
    const step = () => {
      invalidate();
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [choreoIsPlaying, invalidate]);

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
          className="relative w-full min-h-[58vh] md:aspect-[100/65] md:min-h-[320px] bg-zinc-950 border border-zinc-800 rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-3 shadow-xl"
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
