"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import { Camera, Lightbulb } from "lucide-react";
import type {
  BlockingStage3DProps,
  CameraPresetId,
  CycloramaWashPalette,
  NormalizedSetPiece,
  NormalizedStageCoord,
  ResolvedVenueLightFixture,
  StageActorMarker,
  StageArchitectureMeters,
} from "./blocking-types";
import {
  DEFAULT_LIGHTING_RIG_ID,
  FIVE_FEET_METERS,
  computeCycloramaPalette,
  computeFacingAngleFromWorldDelta,
  evaluateFixtureEffect,
  formatFacingReadout,
  formatRigHudSummary,
  formatStageFeetLabel,
  getLightingRigPresetById,
  normalizedToWorldMeters,
  resolveColorTempOrHex,
  resolveVenueRigFixtures,
  safeFiniteNumber,
  sanitizeSetPieceFor3D,
  sanitizeStageActorFor3D,
  sanitizeStageArchitectureMeters,
  sanitizeVenueLightingRigFor3D,
  worldMetersToNormalized,
} from "./blocking-math";

const DECK_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

type OrbitControlsInstance = React.ComponentRef<typeof OrbitControls>;

type ActiveDrag3D =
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

function intersectRayWithDeck(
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

const CAMERA_PRESET_BUTTONS: ReadonlyArray<{
  id: CameraPresetId;
  label: string;
}> = [
  { id: "house-center", label: "House Center" },
  { id: "balcony", label: "Balcony" },
  { id: "directors-table", label: "Director's Table" },
  { id: "stage-left-wing", label: "Stage Left Wing" },
  { id: "top-down", label: "Top-Down" },
];

function getCameraPoseForPreset(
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

interface CameraRigProps {
  pose: CameraPose;
  transitionNonce: number;
  maxDistance: number;
  orbitEnabled: boolean;
  controlsRef: React.MutableRefObject<OrbitControlsInstance | null>;
}

function CameraRig({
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

interface StageDragController3DProps {
  activeDrag: ActiveDrag3D;
  arch: StageArchitectureMeters;
  onMoveActor?: (personId: string, coord: NormalizedStageCoord) => void;
  onRotateActor?: (personId: string, facingDeg: number) => void;
  onMovePiece?: (pieceId: string, coord: NormalizedStageCoord) => void;
  onMoveFixtureFocus?: (fixtureId: string, coord: NormalizedStageCoord) => void;
  onEndDrag: (finishedDrag: NonNullable<ActiveDrag3D>) => void;
}

function StageDragController3D({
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

const ANIMATED_FIXTURE_EFFECTS = new Set([
  "thunderstorm",
  "strobe",
  "pulse",
  "candle-flicker",
]);

function StageDemandInvalidator({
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

interface TheatricalSpotFixture3DProps {
  fixture: ResolvedVenueLightFixture;
  arch: StageArchitectureMeters;
  seedIndex: number;
  showLightBeams: boolean;
  canEdit: boolean;
  isDraggingFocus: boolean;
  onStartFocusDrag: (
    fixtureId: string,
    offsetXMeters: number,
    offsetZMeters: number
  ) => void;
}

function TheatricalSpotFixture3D({
  fixture,
  arch,
  seedIndex,
  showLightBeams,
  canEdit,
  isDraggingFocus,
  onStartFocusDrag,
}: TheatricalSpotFixture3DProps) {
  const { invalidate } = useThree();
  const lightRef = useRef<THREE.SpotLight | null>(null);
  const lensMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const outerBeamMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const innerBeamMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const targetObject = useMemo(() => new THREE.Object3D(), []);
  const { scene } = useThree();

  const [fx, fy, fz] = fixture.fixturePosition;
  const [tx, ty, tz] = fixture.targetPosition;

  const baseColor = useMemo(() => new THREE.Color(fixture.color), [fixture.color]);
  const secondaryColorHex =
    fixture.effect?.secondaryColor
      ? resolveColorTempOrHex(fixture.effect.secondaryColor)
      : fixture.effect?.type === "thunderstorm"
      ? "#f8fafc"
      : fixture.effect?.type === "candle-flicker"
      ? "#ea580c"
      : "#ffffff";
  const secondaryColor = useMemo(
    () => new THREE.Color(secondaryColorHex),
    [secondaryColorHex]
  );
  const mixedColor = useMemo(() => new THREE.Color(), []);

  // Mount SpotLight target into the scene graph and clean it up on unmount
  useEffect(() => {
    scene.add(targetObject);
    return () => {
      scene.remove(targetObject);
    };
  }, [scene, targetObject]);

  // Keep target world matrix, shadow frustum, and steady intensity/color synchronized
  useEffect(() => {
    targetObject.position.set(tx, ty, tz);
    targetObject.updateMatrixWorld();

    const light = lightRef.current;
    if (light) {
      light.target = targetObject;
      light.target.updateMatrixWorld();
      light.intensity = fixture.intensity;
      light.color.copy(baseColor);
      if (light.castShadow) {
        light.shadow.camera.near = Math.max(0.5, fixture.throwDistance * 0.12);
        light.shadow.camera.far = Math.max(24, fixture.throwDistance * 2.3);
        light.shadow.camera.updateProjectionMatrix();
      }
    }
    if (lensMatRef.current) {
      lensMatRef.current.color.copy(baseColor);
    }
    if (outerBeamMatRef.current) {
      outerBeamMatRef.current.color.copy(baseColor);
      outerBeamMatRef.current.opacity = 0.075;
    }
    if (innerBeamMatRef.current) {
      innerBeamMatRef.current.color.copy(baseColor);
      innerBeamMatRef.current.opacity = 0.048;
    }
    invalidate();
  }, [
    targetObject,
    tx,
    ty,
    tz,
    fx,
    fy,
    fz,
    fixture.angle,
    fixture.castShadow,
    fixture.intensity,
    fixture.throwDistance,
    fixture.effect,
    baseColor,
    invalidate,
  ]);

  // Animate dynamic per-fixture theatrical effects only while an animated effect is active
  useFrame(({ clock }) => {
    const effect = fixture.effect;
    if (!effect || !ANIMATED_FIXTURE_EFFECTS.has(effect.type)) return;

    const sample = evaluateFixtureEffect(effect, clock.elapsedTime, seedIndex);
    mixedColor.copy(baseColor).lerp(secondaryColor, sample.secondaryColorMix);

    if (lightRef.current) {
      lightRef.current.intensity = fixture.intensity * sample.intensityMultiplier;
      lightRef.current.color.copy(mixedColor);
    }
    if (lensMatRef.current) {
      lensMatRef.current.color.copy(mixedColor);
    }
    if (outerBeamMatRef.current) {
      outerBeamMatRef.current.color.copy(mixedColor);
      outerBeamMatRef.current.opacity = Math.min(
        0.22,
        0.075 * sample.intensityMultiplier
      );
    }
    if (innerBeamMatRef.current) {
      innerBeamMatRef.current.color.copy(mixedColor);
      innerBeamMatRef.current.opacity = Math.min(
        0.16,
        0.048 * sample.intensityMultiplier
      );
    }
    invalidate();
  });

  // Orient ConeGeometry (apex at +Y/2, base at -Y/2) from fixture down to target
  const beamTransform = useMemo(() => {
    const sFx = safeFiniteNumber(fx, 0);
    const sFy = safeFiniteNumber(fy, 5.5);
    const sFz = safeFiniteNumber(fz, 4);
    const sTx = safeFiniteNumber(tx, 0);
    const sTy = safeFiniteNumber(ty, 0);
    const sTz = safeFiniteNumber(tz, 0);

    const start = new THREE.Vector3(sFx, sFy, sFz);
    const end = new THREE.Vector3(sTx, sTy, sTz);
    const midpoint = start.clone().add(end).multiplyScalar(0.5);
    const length = start.distanceTo(end);
    if (!Number.isFinite(length) || length < 1e-4) {
      return { midpoint, quaternion: new THREE.Quaternion(), length: 0.01 };
    }
    const up = new THREE.Vector3(0, 1, 0);
    const toFixture = start.clone().sub(end).normalize();
    const quaternion =
      toFixture.y < -0.9999
        ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)
        : new THREE.Quaternion().setFromUnitVectors(up, toFixture);
    return { midpoint, quaternion, length };
  }, [fx, fy, fz, tx, ty, tz]);

  const handleFocusPuckPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (!canEdit || !fixture.isAimable) return;
    const hit = intersectRayWithDeck(e.ray, e.point);
    onStartFocusDrag(fixture.id, tx - hit.x, tz - hit.z);
  };

  const spotDistance = Math.max(24, fixture.throwDistance * 2.4);

  return (
    <group>
      {/* Theatrical Venue SpotLight */}
      <spotLight
        ref={lightRef}
        position={[fx, fy, fz]}
        target={targetObject}
        color={fixture.color}
        intensity={fixture.intensity}
        distance={spotDistance}
        angle={fixture.angle}
        penumbra={fixture.penumbra}
        decay={2}
        castShadow={fixture.castShadow}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0004}
        shadow-normalBias={0.035}
        shadow-radius={3}
      />

      {/* Instrument Hardware Geometry by FixtureType */}
      <group position={[fx, fy, fz]} quaternion={beamTransform.quaternion}>
        {fixture.type === "house-puck" ? (
          <>
            <mesh position={[0, 0.05, 0]}>
              <cylinderGeometry args={[0.22, 0.24, 0.1, 18]} />
              <meshStandardMaterial
                color="#27272a"
                roughness={0.65}
                metalness={0.35}
              />
            </mesh>
            <mesh position={[0, -0.005, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.17, 18]} />
              <meshBasicMaterial
                ref={lensMatRef}
                color={fixture.color}
                side={THREE.DoubleSide}
              />
            </mesh>
          </>
        ) : fixture.type === "effect-bar" || fixture.type === "cyc-bar" ? (
          <>
            <mesh position={[0, 0.09, 0]}>
              <boxGeometry args={[0.92, 0.14, 0.16]} />
              <meshStandardMaterial
                color="#18181b"
                roughness={0.45}
                metalness={0.75}
              />
            </mesh>
            <mesh position={[0, 0.015, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.84, 0.1]} />
              <meshBasicMaterial
                ref={lensMatRef}
                color={fixture.color}
                side={THREE.DoubleSide}
              />
            </mesh>
          </>
        ) : fixture.type === "led-wash" ? (
          <>
            <mesh position={[0, 0.1, 0]}>
              <cylinderGeometry args={[0.15, 0.17, 0.22, 14]} />
              <meshStandardMaterial
                color="#18181b"
                roughness={0.5}
                metalness={0.65}
              />
            </mesh>
            <mesh position={[0, -0.015, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.14, 16]} />
              <meshBasicMaterial
                ref={lensMatRef}
                color={fixture.color}
                side={THREE.DoubleSide}
              />
            </mesh>
          </>
        ) : (
          <>
            <mesh position={[0, 0.12, 0]}>
              <cylinderGeometry args={[0.1, 0.13, 0.34, 12]} />
              <meshStandardMaterial
                color="#18181b"
                roughness={0.55}
                metalness={0.65}
              />
            </mesh>
            <mesh position={[0, -0.055, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.115, 16]} />
              <meshBasicMaterial
                ref={lensMatRef}
                color={fixture.color}
                side={THREE.DoubleSide}
              />
            </mesh>
          </>
        )}
      </group>

      {/* Optional Volumetric-Style Translucent Light Cone Mesh & Draggable Focus Puck */}
      {showLightBeams && (
        <>
          <group
            position={beamTransform.midpoint}
            quaternion={beamTransform.quaternion}
          >
            <mesh renderOrder={2}>
              <coneGeometry
                args={[fixture.beamRadius, beamTransform.length, 28, 1, true]}
              />
              <meshBasicMaterial
                ref={outerBeamMatRef}
                color={fixture.color}
                transparent
                opacity={0.075}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh renderOrder={2}>
              <coneGeometry
                args={[
                  fixture.beamRadius * 0.48,
                  beamTransform.length,
                  20,
                  1,
                  true,
                ]}
              />
              <meshBasicMaterial
                ref={innerBeamMatRef}
                color={fixture.color}
                transparent
                opacity={0.048}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>

          {/* Subtle additive floor beam spread ring */}
          <mesh
            position={[tx, 0.007, tz]}
            rotation={[-Math.PI / 2, 0, 0]}
            renderOrder={1}
          >
            <ringGeometry
              args={[
                Math.max(0.2, fixture.beamRadius * 0.92),
                fixture.beamRadius,
                32,
              ]}
            />
            <meshBasicMaterial
              color={fixture.color}
              transparent
              opacity={isDraggingFocus ? 0.42 : 0.22}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>

          {/* Draggable Ground Focus Puck for Aimable Instruments */}
          {canEdit && fixture.isAimable && (
            <group
              position={[tx, 0.028, tz]}
              onPointerDown={handleFocusPuckPointerDown}
            >
              {/* Wide invisible grab handle */}
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.42, 24]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
              {/* Tactile Focus Puck */}
              <mesh>
                <cylinderGeometry args={[0.2, 0.22, 0.045, 20]} />
                <meshStandardMaterial
                  color={isDraggingFocus ? "#38bdf8" : fixture.color}
                  emissive={isDraggingFocus ? "#0284c7" : fixture.color}
                  emissiveIntensity={isDraggingFocus ? 0.9 : 0.55}
                  roughness={0.3}
                />
              </mesh>
              {/* Outer Target Ring */}
              <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.26, 0.34, 24]} />
                <meshBasicMaterial
                  color={isDraggingFocus ? "#38bdf8" : "#ffffff"}
                  transparent
                  opacity={isDraggingFocus ? 0.95 : 0.72}
                  depthWrite={false}
                />
              </mesh>
              <Html
                position={[0, 0.28, 0]}
                center
                zIndexRange={[10, 0]}
                style={{ pointerEvents: "none" }}
              >
                <div
                  className={`flex flex-col items-center px-2 py-0.5 rounded-md border text-[9.5px] font-bold whitespace-nowrap shadow-lg backdrop-blur-sm ${
                    isDraggingFocus
                      ? "bg-sky-950/95 border-sky-400/80 text-sky-100"
                      : "bg-zinc-950/88 border-zinc-700/90 text-zinc-200"
                  }`}
                >
                  <span>
                    {fixture.label}
                    {fixture.dmxChannel ? ` · DMX ${fixture.dmxChannel}` : ""}
                  </span>
                  {isDraggingFocus && (
                    <span className="font-mono text-[9px] text-sky-300">
                      {formatStageFeetLabel(fixture.targetNormalized, arch)}
                    </span>
                  )}
                </div>
              </Html>
            </group>
          )}
        </>
      )}
    </group>
  );
}

interface TheatricalLightingRigProps {
  arch: StageArchitectureMeters;
  fixtures: readonly ResolvedVenueLightFixture[];
  showLightBeams: boolean;
  canEdit: boolean;
  draggingFocusFixtureId: string | null;
  onStartFocusDrag: (
    fixtureId: string,
    offsetXMeters: number,
    offsetZMeters: number
  ) => void;
}

function TheatricalLightingRig({
  arch,
  fixtures,
  showLightBeams,
  canEdit,
  draggingFocusFixtureId,
  onStartFocusDrag,
}: TheatricalLightingRigProps) {
  const battenY = Math.max(3.2, arch.prosceniumHeightMeters - 0.18) + 0.16;
  const battenSpan = arch.widthMeters + 1.2;

  // Deduplicate overhead batten Z rows for instruments mounted near trim height
  const rigSupports = useMemo(() => {
    const battenZs: number[] = [];
    const treePoles: Array<{ id: string; x: number; y: number; z: number }> = [];
    const boothMounts: Array<{ id: string; x: number; y: number; z: number }> = [];

    for (const f of fixtures) {
      const [fx, fy, fz] = f.fixturePosition;
      if (f.type === "house-puck") continue;

      if (fz > arch.apronDepthMeters + 3.5) {
        boothMounts.push({ id: f.id, x: fx, y: fy, z: fz });
      } else if (Math.abs(fx) > arch.widthMeters / 2 - 0.3 && fy < battenY - 0.9) {
        treePoles.push({ id: f.id, x: fx, y: fy, z: fz });
      } else if (Math.abs(fy - battenY) < 1.2) {
        if (!battenZs.some((existing) => Math.abs(existing - fz) < 0.25)) {
          battenZs.push(fz);
        }
      }
    }

    return { battenZs, treePoles, boothMounts };
  }, [fixtures, arch.apronDepthMeters, arch.widthMeters, battenY]);

  if (fixtures.length === 0) return null;

  return (
    <group>
      {/* Overhead FOH Catwalk & Electric Batten Pipes */}
      {rigSupports.battenZs.map((z, idx) => (
        <mesh
          key={`batten-${idx}-${z.toFixed(2)}`}
          position={[0, battenY, z]}
          rotation={[0, 0, Math.PI / 2]}
        >
          <cylinderGeometry args={[0.038, 0.038, battenSpan, 10]} />
          <meshStandardMaterial
            color="#27272a"
            roughness={0.5}
            metalness={0.75}
          />
        </mesh>
      ))}

      {/* Portable Side Light Tree Stands */}
      {rigSupports.treePoles.map((tree) => (
        <group key={`tree-${tree.id}`} position={[tree.x, 0, tree.z]}>
          <mesh position={[0, tree.y / 2, 0]}>
            <cylinderGeometry args={[0.035, 0.045, tree.y, 10]} />
            <meshStandardMaterial color="#27272a" roughness={0.55} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <cylinderGeometry args={[0.28, 0.34, 0.08, 14]} />
            <meshStandardMaterial color="#18181b" roughness={0.7} metalness={0.5} />
          </mesh>
          <mesh position={[0, tree.y + 0.05, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.025, 0.025, 0.75, 8]} />
            <meshStandardMaterial color="#27272a" roughness={0.55} metalness={0.7} />
          </mesh>
        </group>
      ))}

      {/* Rear Sound Booth Mount Brackets for Long-Throw Fixtures */}
      {rigSupports.boothMounts.map((booth) => (
        <mesh key={`booth-${booth.id}`} position={[booth.x, booth.y + 0.2, booth.z]}>
          <boxGeometry args={[1.6, 0.08, 0.45]} />
          <meshStandardMaterial color="#27272a" roughness={0.65} metalness={0.5} />
        </mesh>
      ))}

      {/* Active Venue Fixtures */}
      {fixtures.map((fixture, idx) => (
        <TheatricalSpotFixture3D
          key={fixture.id}
          fixture={fixture}
          arch={arch}
          seedIndex={idx + 1}
          showLightBeams={showLightBeams}
          canEdit={canEdit}
          isDraggingFocus={draggingFocusFixtureId === fixture.id}
          onStartFocusDrag={onStartFocusDrag}
        />
      ))}
    </group>
  );
}

interface CycloramaBackdrop3DProps {
  arch: StageArchitectureMeters;
  palette: CycloramaWashPalette;
}

function CycloramaBackdrop3D({ arch, palette }: CycloramaBackdrop3DProps) {
  const {
    widthMeters: W,
    depthMeters: D,
    wingWidthMeters: wingW,
    prosceniumHeightMeters: prosH,
  } = arch;
  const cycW = W + wingW * 0.35;
  const cycH = prosH + 1.2;

  const gradientGeometry = useMemo(() => {
    const geom = new THREE.PlaneGeometry(cycW - 0.08, cycH - 0.06, 2, 2);
    const colors = new Float32Array(9 * 3);
    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geom;
  }, [cycW, cycH]);

  useEffect(() => {
    return () => {
      gradientGeometry.dispose();
    };
  }, [gradientGeometry]);

  useEffect(() => {
    const colorAttr = gradientGeometry.getAttribute("color");
    if (!(colorAttr instanceof THREE.BufferAttribute)) return;

    const cLeft = new THREE.Color(palette.leftColor);
    const cCenter = new THREE.Color(palette.centerColor);
    const cRight = new THREE.Color(palette.rightColor);
    const cZenith = new THREE.Color(palette.zenithColor);
    const tmp = new THREE.Color();
    const columns = [cLeft, cCenter, cRight];

    // PlaneGeometry(w, h, 2, 2): row 0 = top (zenith), row 1 = mid, row 2 = bottom (groundrow)
    for (let iy = 0; iy < 3; iy += 1) {
      for (let ix = 0; ix < 3; ix += 1) {
        const col = columns[ix];
        if (iy === 0) {
          tmp.copy(cZenith).lerp(col, 0.25);
        } else if (iy === 1) {
          tmp.copy(col).lerp(cZenith, 0.22);
        } else {
          tmp.copy(col);
        }
        const vIdx = iy * 3 + ix;
        colorAttr.setXYZ(vIdx, tmp.r, tmp.g, tmp.b);
      }
    }
    colorAttr.needsUpdate = true;
  }, [
    gradientGeometry,
    palette.leftColor,
    palette.centerColor,
    palette.rightColor,
    palette.zenithColor,
  ]);

  const stripLightIntensity = Math.max(8, prosH * 2.1) * palette.stripIntensity;
  const stripLightDistance = Math.max(W * 0.44, prosH * 1.05);
  const stripSegmentW = (W - 0.4) / 3;

  return (
    <group>
      {/* Matte Muslin Cyclorama Back Wall at Z = -D */}
      <mesh position={[0, cycH / 2, -D - 0.12]} receiveShadow>
        <boxGeometry args={[cycW, cycH, 0.18]} />
        <meshStandardMaterial
          color={palette.hasActive ? "#2a2e3d" : "#12141c"}
          emissive={palette.hasActive ? palette.baseEmissiveColor : "#000000"}
          emissiveIntensity={palette.hasActive ? 0.28 : 0}
          roughness={0.94}
          metalness={0.02}
        />
      </mesh>

      {/* Dynamic Backlight Strip Wash Gradient Overlay across the Cyclorama */}
      {palette.hasActive && (
        <mesh
          geometry={gradientGeometry}
          position={[0, cycH / 2, -D - 0.02]}
        >
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={0.44 * palette.stripIntensity}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Groundrow Cyc Strip Housing & 3-Zone Backlight Strip Wash */}
      <mesh position={[0, 0.045, -D + 0.07]}>
        <boxGeometry args={[W - 0.15, 0.09, 0.14]} />
        <meshStandardMaterial color="#111116" roughness={0.8} metalness={0.4} />
      </mesh>

      {palette.hasActive && (
        <>
          {(
            [
              { x: -W / 3, color: palette.leftColor, key: "cyc-l" },
              { x: 0, color: palette.centerColor, key: "cyc-c" },
              { x: W / 3, color: palette.rightColor, key: "cyc-r" },
            ] as const
          ).map((cell) => (
            <group key={cell.key} position={[cell.x, 0, 0]}>
              <mesh
                position={[0, 0.095, -D + 0.06]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <planeGeometry args={[stripSegmentW * 0.92, 0.08]} />
                <meshBasicMaterial color={cell.color} />
              </mesh>
              <pointLight
                position={[0, prosH * 0.36, -D + 0.85]}
                color={cell.color}
                intensity={stripLightIntensity}
                distance={stripLightDistance}
                decay={2}
              />
            </group>
          ))}
        </>
      )}
    </group>
  );
}

interface ProsceniumArchitectureProps {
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

function ProsceniumArchitecture({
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

interface SetPiece3DProps {
  piece: NormalizedSetPiece;
  arch: StageArchitectureMeters;
  isSelected: boolean;
  canEdit: boolean;
  isDragging: boolean;
  onSelect: (pieceId: string) => void;
  onStartDrag: (pieceId: string, offsetXMeters: number, offsetZMeters: number) => void;
}

function SetPiece3D({
  piece,
  arch,
  isSelected,
  canEdit,
  isDragging,
  onSelect,
  onStartDrag,
}: SetPiece3DProps) {
  const { xMeters, zMeters } = normalizedToWorldMeters(
    { x: piece.x, z: piece.z },
    arch
  );
  const wM = Math.max(0.25, piece.w * arch.widthMeters);
  const dM = Math.max(0.2, piece.d * arch.depthMeters);
  const rotY = -(piece.rotation * Math.PI) / 180;

  const heightM =
    piece.shape === "block"
      ? 0.46
      : piece.shape === "circle"
      ? 0.9
      : dM < 0.55
      ? 2.75
      : 0.76;

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onSelect(piece.id);
    if (!canEdit) return;
    const hit = intersectRayWithDeck(e.ray, e.point);
    onStartDrag(piece.id, xMeters - hit.x, zMeters - hit.z);
  };

  const footprintY = -heightM / 2 + 0.018;
  const borderThickness = 0.055;
  const showFootprint = isDragging || (isSelected && canEdit);
  const footprintColor = isDragging ? "#38bdf8" : "#60a5fa";
  const footprintOpacity = isDragging ? 0.92 : 0.45;

  return (
    <group
      position={[xMeters, heightM / 2, zMeters]}
      rotation={[0, rotY, 0]}
      onPointerDown={handlePointerDown}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(piece.id);
      }}
    >
      {piece.shape === "circle" ? (
        <mesh castShadow receiveShadow scale={[1, 1, dM / wM]}>
          <cylinderGeometry args={[wM / 2, wM / 2, heightM, 24]} />
          <meshStandardMaterial
            color={piece.color}
            roughness={0.72}
            emissive={isDragging ? "#0284c7" : isSelected ? "#2563eb" : "#000000"}
            emissiveIntensity={isDragging ? 0.45 : isSelected ? 0.35 : 0}
          />
        </mesh>
      ) : (
        <mesh castShadow receiveShadow>
          <boxGeometry args={[wM, heightM, dM]} />
          <meshStandardMaterial
            color={piece.color}
            roughness={0.75}
            emissive={isDragging ? "#0284c7" : isSelected ? "#2563eb" : "#000000"}
            emissiveIntensity={isDragging ? 0.45 : isSelected ? 0.35 : 0}
          />
        </mesh>
      )}

      {/* Subtle Ground Footprint Outline on Stage Deck while Dragging / Selected */}
      {showFootprint && (
        <group position={[0, footprintY, 0]}>
          {piece.shape === "circle" ? (
            <group scale={[1, 1, dM / wM]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[wM / 2 + 0.03, 32]} />
                <meshBasicMaterial
                  color={footprintColor}
                  transparent
                  opacity={isDragging ? 0.16 : 0.08}
                  depthWrite={false}
                />
              </mesh>
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[wM / 2 + 0.02, wM / 2 + 0.08, 32]} />
                <meshBasicMaterial
                  color={footprintColor}
                  transparent
                  opacity={footprintOpacity}
                  depthWrite={false}
                />
              </mesh>
            </group>
          ) : (
            <>
              <mesh rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[wM + 0.08, dM + 0.08]} />
                <meshBasicMaterial
                  color={footprintColor}
                  transparent
                  opacity={isDragging ? 0.14 : 0.07}
                  depthWrite={false}
                />
              </mesh>
              {/* 4 Perimeter Footprint Outline Edges */}
              <mesh position={[0, 0.002, -(dM / 2 + 0.04)]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[wM + 0.12, borderThickness]} />
                <meshBasicMaterial
                  color={footprintColor}
                  transparent
                  opacity={footprintOpacity}
                  depthWrite={false}
                />
              </mesh>
              <mesh position={[0, 0.002, dM / 2 + 0.04]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[wM + 0.12, borderThickness]} />
                <meshBasicMaterial
                  color={footprintColor}
                  transparent
                  opacity={footprintOpacity}
                  depthWrite={false}
                />
              </mesh>
              <mesh position={[-(wM / 2 + 0.04), 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[borderThickness, dM + 0.12]} />
                <meshBasicMaterial
                  color={footprintColor}
                  transparent
                  opacity={footprintOpacity}
                  depthWrite={false}
                />
              </mesh>
              <mesh position={[wM / 2 + 0.04, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[borderThickness, dM + 0.12]} />
                <meshBasicMaterial
                  color={footprintColor}
                  transparent
                  opacity={footprintOpacity}
                  depthWrite={false}
                />
              </mesh>
            </>
          )}
        </group>
      )}

      {(isSelected || isDragging) && (
        <Html
          position={[0, heightM / 2 + 0.34, 0]}
          center
          zIndexRange={[10, 0]}
          style={{ pointerEvents: "none" }}
        >
          {isDragging ? (
            <div className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-lg bg-sky-950/95 border border-sky-400/80 text-[10px] font-bold text-sky-100 whitespace-nowrap shadow-xl backdrop-blur-sm">
              <span>{piece.label}</span>
              <span className="font-mono text-[9.5px] text-sky-300">
                {formatStageFeetLabel({ x: piece.x, z: piece.z }, arch)}
              </span>
            </div>
          ) : (
            <div className="px-2 py-0.5 rounded-md bg-blue-950/90 border border-blue-400/70 text-[10px] font-bold text-blue-100 whitespace-nowrap shadow">
              {piece.label}
            </div>
          )}
        </Html>
      )}
    </group>
  );
}

interface ActorMannequin3DProps {
  actor: StageActorMarker;
  arch: StageArchitectureMeters;
  isSelected: boolean;
  canEdit: boolean;
  isDragging: boolean;
  isRotating: boolean;
  onSelect: (personId: string) => void;
  onStartMove: (personId: string, offsetXMeters: number, offsetZMeters: number) => void;
  onStartRotate: (personId: string, centerXMeters: number, centerZMeters: number) => void;
}

function ActorMannequin3D({
  actor,
  arch,
  isSelected,
  canEdit,
  isDragging,
  isRotating,
  onSelect,
  onStartMove,
  onStartRotate,
}: ActorMannequin3DProps) {
  const { xMeters, zMeters } = normalizedToWorldMeters(actor.position, arch);
  const rotY = -(actor.facingDeg * Math.PI) / 180;

  const H = actor.dimensions.heightMeters;
  const S = actor.dimensions.shoulderWidthMeters;
  const D = actor.dimensions.depthMeters;

  const legH = H * 0.46;
  const legR = Math.max(0.052, S * 0.135);
  const legOffsetX = S * 0.2;

  const torsoH = H * 0.32;
  const torsoW = S * 0.78;
  const torsoD = D * 0.9;
  const torsoY = legH + torsoH / 2;

  const shoulderH = H * 0.085;
  const shoulderY = legH + torsoH - shoulderH * 0.32;

  const headR = H * 0.068;
  const headY = H - headR;
  const neckH = Math.max(0.04, headY - headR - (legH + torsoH));
  const neckY = legH + torsoH + neckH / 2;

  const isTransparent = actor.opacity < 0.999;
  const castsShadow = actor.opacity > 0.15;
  const emissiveColor = isRotating
    ? "#d97706"
    : actor.isHighlighted
    ? "#d97706"
    : isSelected || isDragging
    ? "#2563eb"
    : "#000000";
  const emissiveIntensity = isRotating
    ? 0.42
    : actor.isHighlighted
    ? 0.35
    : isSelected || isDragging
    ? 0.32
    : 0;

  const yawInnerR = Math.max(0.36, S * 0.8);
  const yawOuterR = yawInnerR + 0.11;
  const showYawRing = canEdit && (isSelected || isRotating);
  const yawRingColor = isRotating ? "#f59e0b" : "#38bdf8";

  const handleBodyPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onSelect(actor.personId);
    if (!canEdit) return;

    if (e.nativeEvent.shiftKey) {
      onStartRotate(actor.personId, xMeters, zMeters);
      return;
    }

    const hit = intersectRayWithDeck(e.ray, e.point);
    onStartMove(actor.personId, xMeters - hit.x, zMeters - hit.z);
  };

  const handleYawRingPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onSelect(actor.personId);
    if (!canEdit) return;
    onStartRotate(actor.personId, xMeters, zMeters);
  };

  return (
    <group position={[xMeters, 0, zMeters]} rotation={[0, rotY, 0]}>
      {/* Interactive Yaw Rotation Ring & Directional Tick Handle around Selected Actor */}
      {showYawRing && (
        <group onPointerDown={handleYawRingPointerDown}>
          {/* Wide invisible hit target for easy grabbing at any camera angle */}
          <mesh position={[0, 0.024, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[yawInnerR - 0.06, yawOuterR + 0.16, 32]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>

          {/* Visible Yaw Ring */}
          <mesh position={[0, 0.022, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[yawInnerR, yawOuterR, 36]} />
            <meshBasicMaterial
              color={yawRingColor}
              transparent
              opacity={isRotating ? 0.95 : 0.72}
              depthWrite={false}
            />
          </mesh>

          {/* Subtle Side & Rear Cardinal Reference Ticks */}
          <mesh position={[-yawOuterR, 0.024, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.09, 0.035]} />
            <meshBasicMaterial color={yawRingColor} transparent opacity={0.65} depthWrite={false} />
          </mesh>
          <mesh position={[yawOuterR, 0.024, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.09, 0.035]} />
            <meshBasicMaterial color={yawRingColor} transparent opacity={0.65} depthWrite={false} />
          </mesh>
          <mesh position={[0, 0.024, -yawOuterR]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.035, 0.09]} />
            <meshBasicMaterial color={yawRingColor} transparent opacity={0.5} depthWrite={false} />
          </mesh>

          {/* Front Directional Tick Handle (+Z = actor facing direction) */}
          <mesh position={[0, 0.065, yawOuterR + 0.02]}>
            <sphereGeometry args={[0.075, 14, 12]} />
            <meshStandardMaterial
              color={isRotating ? "#fbbf24" : "#38bdf8"}
              emissive={isRotating ? "#f59e0b" : "#0284c7"}
              emissiveIntensity={0.65}
              roughness={0.35}
            />
          </mesh>
          <mesh
            position={[0, 0.055, yawOuterR + 0.16]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <coneGeometry args={[0.1, 0.22, 12]} />
            <meshStandardMaterial
              color={isRotating ? "#fbbf24" : "#38bdf8"}
              emissive={isRotating ? "#f59e0b" : "#0284c7"}
              emissiveIntensity={0.65}
              roughness={0.35}
            />
          </mesh>
        </group>
      )}

      {/* Draggable / Shift-Rotatable Actor Mannequin Body */}
      <group
        onPointerDown={handleBodyPointerDown}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(actor.personId);
        }}
      >
        {/* Ground Footprint / Selection Ring */}
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[
              Math.max(0.22, S * 0.56),
              Math.max(0.3, S * 0.72),
              28,
            ]}
          />
          <meshBasicMaterial
            color={
              actor.movement?.paceTier === "sprint"
                ? "#ef4444"
                : actor.movement?.paceTier === "brisk"
                ? "#f59e0b"
                : actor.isHighlighted
                ? "#fbbf24"
                : isSelected
                ? "#60a5fa"
                : actor.color
            }
            transparent
            opacity={
              (actor.movement?.paceTier === "sprint" ||
              actor.movement?.paceTier === "brisk" ||
              actor.isHighlighted ||
              isSelected
                ? 0.9
                : 0.35) * actor.opacity
            }
          />
        </mesh>

        {/* Left & Right Legs */}
        <mesh position={[-legOffsetX, legH / 2, 0]} castShadow={castsShadow} receiveShadow>
          <cylinderGeometry args={[legR * 0.95, legR * 0.85, legH, 12]} />
          <meshStandardMaterial
            color="#27272a"
            roughness={0.85}
            transparent={isTransparent}
            opacity={actor.opacity}
          />
        </mesh>
        <mesh position={[legOffsetX, legH / 2, 0]} castShadow={castsShadow} receiveShadow>
          <cylinderGeometry args={[legR * 0.95, legR * 0.85, legH, 12]} />
          <meshStandardMaterial
            color="#27272a"
            roughness={0.85}
            transparent={isTransparent}
            opacity={actor.opacity}
          />
        </mesh>

        {/* Stylized Torso */}
        <mesh position={[0, torsoY, 0]} castShadow={castsShadow} receiveShadow>
          <boxGeometry args={[torsoW, torsoH, torsoD]} />
          <meshStandardMaterial
            color={actor.color}
            roughness={0.62}
            emissive={emissiveColor}
            emissiveIntensity={emissiveIntensity}
            transparent={isTransparent}
            opacity={actor.opacity}
          />
        </mesh>

        {/* True-Scale Shoulders Capsule */}
        <mesh
          position={[0, shoulderY, 0]}
          rotation={[0, 0, Math.PI / 2]}
          castShadow={castsShadow}
          receiveShadow
        >
          <capsuleGeometry
            args={[
              Math.max(0.06, D * 0.46),
              Math.max(0.05, S - D * 0.92),
              6,
              12,
            ]}
          />
          <meshStandardMaterial
            color={actor.color}
            roughness={0.58}
            emissive={emissiveColor}
            emissiveIntensity={emissiveIntensity}
            transparent={isTransparent}
            opacity={actor.opacity}
          />
        </mesh>

        {/* Neck */}
        <mesh position={[0, neckY, 0]} castShadow={castsShadow} receiveShadow>
          <cylinderGeometry args={[headR * 0.42, headR * 0.48, neckH, 10]} />
          <meshStandardMaterial
            color="#d4d4d8"
            roughness={0.75}
            transparent={isTransparent}
            opacity={actor.opacity}
          />
        </mesh>

        {/* Head */}
        <mesh position={[0, headY, 0]} castShadow={castsShadow} receiveShadow>
          <sphereGeometry args={[headR, 16, 14]} />
          <meshStandardMaterial
            color={actor.isHighlighted ? "#fef08a" : "#e4e4e7"}
            roughness={0.65}
            transparent={isTransparent}
            opacity={actor.opacity}
          />
        </mesh>

        {/* Subtle Nose / Visor Facing Direction Indicator (+Z = front) */}
        <mesh
          position={[0, headY - headR * 0.05, headR * 0.92]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow={castsShadow}
        >
          <coneGeometry args={[headR * 0.36, headR * 0.72, 10]} />
          <meshStandardMaterial
            color={actor.isHighlighted ? "#f59e0b" : actor.color}
            roughness={0.45}
            transparent={isTransparent}
            opacity={actor.opacity}
          />
        </mesh>
      </group>

      {/* Floating Billboard Tag & Live Move/Rotate Readouts */}
      <Html
        position={[0, H + 0.28, 0]}
        center
        zIndexRange={[10, 0]}
        style={{ pointerEvents: "none" }}
      >
        <div className="flex flex-col items-center gap-1" style={{ opacity: actor.opacity }}>
          {actor.movement &&
            (actor.movement.paceTier === "sprint" ||
              actor.movement.paceTier === "brisk") && (
              <div
                className={`px-1.5 py-0.5 rounded-md border text-[9.5px] font-mono font-bold whitespace-nowrap shadow-lg backdrop-blur-sm ${
                  actor.movement.paceTier === "sprint"
                    ? "bg-red-950/95 border-red-400/90 text-red-200"
                    : "bg-amber-950/95 border-amber-400/80 text-amber-200"
                }`}
              >
                {actor.movement.paceTier === "sprint" ? "⚠ " : ""}
                {actor.movement.speedFtPerSec.toFixed(1)} ft/s
              </div>
            )}
          {isRotating && (
            <div className="px-2 py-0.5 rounded-md bg-amber-950/95 border border-amber-400/80 text-[10px] font-mono font-bold text-amber-200 whitespace-nowrap shadow-lg backdrop-blur-sm">
              {formatFacingReadout(actor.facingDeg)}
            </div>
          )}
          {isDragging && (
            <div className="px-2 py-0.5 rounded-md bg-sky-950/95 border border-sky-400/80 text-[10px] font-mono font-bold text-sky-200 whitespace-nowrap shadow-lg backdrop-blur-sm">
              {formatStageFeetLabel(actor.position, arch)}
            </div>
          )}
          <div
            className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap shadow-lg backdrop-blur-sm ${
              isRotating
                ? "bg-amber-600/95 text-amber-50 border-amber-300"
                : actor.movement?.paceTier === "sprint"
                ? "bg-red-950/95 text-red-100 border-red-400/90"
                : actor.movement?.paceTier === "brisk"
                ? "bg-amber-950/95 text-amber-100 border-amber-400/80"
                : actor.isHighlighted
                ? "bg-amber-600/95 text-amber-50 border-amber-300"
                : isSelected || isDragging
                ? "bg-blue-600/95 text-white border-blue-300"
                : "bg-zinc-950/88 text-zinc-100 border-zinc-700/90"
            }`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: actor.color }}
            />
            <span>{actor.initials}</span>
            <span className="opacity-85 font-semibold">{actor.shortLabel}</span>
            {actor.micChannel && (
              <span className="px-1 rounded bg-emerald-500/25 text-emerald-300 font-mono text-[9px]">
                M{actor.micChannel}
              </span>
            )}
          </div>
        </div>
      </Html>
    </group>
  );
}

interface BlockingStage3DErrorBoundaryProps {
  onSwitchTo2D?: () => void;
  children: React.ReactNode;
}

interface BlockingStage3DErrorBoundaryState {
  error: Error | null;
  retryKey: number;
}

class BlockingStage3DErrorBoundary extends React.Component<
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

function BlockingStage3DInner({
  stageConfig,
  stageArchitecture,
  stagePresetLabel,
  showFiveFootGrid = false,
  lightingZones,
  venueRig,
  fixtureOverrides,
  setPieces,
  actors,
  selectedActorId,
  selectedPieceId,
  canEdit = false,
  isPlaying = false,
  isScrubbing = false,
  onSelectActor,
  onSelectPiece,
  onClearSelection,
  onMoveActor,
  onRotateActor,
  onMovePiece,
  onMoveFixtureFocus,
  onActorDragEnd,
  onActorRotateEnd,
  onPieceDragEnd,
  onFixtureFocusDragEnd,
  onSwitchTo2D,
}: BlockingStage3DProps) {
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>("house-center");
  const [transitionNonce, setTransitionNonce] = useState(0);
  const [showLightBeams, setShowLightBeams] = useState(false);
  const [activeDrag, setActiveDrag] = useState<ActiveDrag3D>(null);
  const [contextLost, setContextLost] = useState(false);

  const orbitControlsRef = useRef<OrbitControlsInstance | null>(null);
  const lastDragEndAtRef = useRef(0);

  const safeArch = useMemo(
    () => sanitizeStageArchitectureMeters(stageArchitecture),
    [stageArchitecture]
  );

  const safeStageConfig = useMemo(
    () => ({
      showGrid: stageConfig?.showGrid ?? true,
      showApron: stageConfig?.showApron ?? true,
    }),
    [stageConfig]
  );

  const safeLightingZones = useMemo(
    () => lightingZones ?? {},
    [lightingZones]
  );

  const safeFixtureOverrides = useMemo(
    () => (Array.isArray(fixtureOverrides) ? fixtureOverrides : []),
    [fixtureOverrides]
  );

  const safeSetPieces = useMemo(
    () =>
      Array.isArray(setPieces)
        ? setPieces.filter(Boolean).map(sanitizeSetPieceFor3D)
        : [],
    [setPieces]
  );

  const safeActors = useMemo(
    () =>
      Array.isArray(actors)
        ? actors.filter(Boolean).map(sanitizeStageActorFor3D)
        : [],
    [actors]
  );

  const isEditable = Boolean(canEdit && !isPlaying && !isScrubbing);
  const effectiveDrag: ActiveDrag3D = isEditable ? activeDrag : null;
  const orbitEnabled = effectiveDrag === null;

  const activeRig = useMemo(
    () => sanitizeVenueLightingRigFor3D(venueRig),
    [venueRig]
  );

  const rigHudSummary = useMemo(
    () => formatRigHudSummary(activeRig),
    [activeRig]
  );

  const activePose = useMemo(
    () => getCameraPoseForPreset(cameraPreset, safeArch),
    [cameraPreset, safeArch]
  );

  const maxOrbitDistance = useMemo(() => {
    const baseDist =
      Math.max(safeArch.widthMeters, safeArch.depthMeters) * 2.6;
    const farthestMountZ = activeRig.fixtures.reduce(
      (maxZ, f) => Math.max(maxZ, Math.abs(f.mountPositionMeters.z)),
      0
    );
    return Math.max(baseDist, farthestMountZ * 2.4);
  }, [safeArch, activeRig]);

  const spotFixtures = useMemo(
    () =>
      resolveVenueRigFixtures({
        rig: activeRig,
        lightingZones: safeLightingZones,
        fixtureOverrides: safeFixtureOverrides,
        arch: safeArch,
      }),
    [activeRig, safeLightingZones, safeFixtureOverrides, safeArch]
  );

  const cycPalette = useMemo(
    () => computeCycloramaPalette(safeLightingZones),
    [safeLightingZones]
  );

  const hasActiveLightingCues = spotFixtures.length > 0;
  const isExplicitBlackout = cycPalette.isBlackout;

  const handleSelectCameraPreset = (presetId: CameraPresetId) => {
    setCameraPreset(presetId);
    setTransitionNonce((n) => n + 1);
  };

  const beginDrag = useCallback((nextDrag: NonNullable<ActiveDrag3D>) => {
    // Synchronously lock OrbitControls before the browser dispatches pointermove
    if (orbitControlsRef.current) {
      orbitControlsRef.current.enabled = false;
    }
    setActiveDrag(nextDrag);
  }, []);

  const handleStartPieceDrag = useCallback(
    (pieceId: string, offsetXMeters: number, offsetZMeters: number) => {
      beginDrag({ kind: "piece-move", pieceId, offsetXMeters, offsetZMeters });
    },
    [beginDrag]
  );

  const handleStartActorMove = useCallback(
    (personId: string, offsetXMeters: number, offsetZMeters: number) => {
      beginDrag({ kind: "actor-move", personId, offsetXMeters, offsetZMeters });
    },
    [beginDrag]
  );

  const handleStartActorRotate = useCallback(
    (personId: string, centerXMeters: number, centerZMeters: number) => {
      beginDrag({ kind: "actor-rotate", personId, centerXMeters, centerZMeters });
    },
    [beginDrag]
  );

  const handleStartFocusDrag = useCallback(
    (fixtureId: string, offsetXMeters: number, offsetZMeters: number) => {
      beginDrag({ kind: "fixture-focus", fixtureId, offsetXMeters, offsetZMeters });
    },
    [beginDrag]
  );

  const handleEndDrag = useCallback(
    (finishedDrag: NonNullable<ActiveDrag3D>) => {
      lastDragEndAtRef.current = performance.now();
      setActiveDrag(null);
      if (orbitControlsRef.current) {
        orbitControlsRef.current.enabled = true;
      }

      if (finishedDrag.kind === "actor-move") {
        onActorDragEnd?.(finishedDrag.personId);
      } else if (finishedDrag.kind === "actor-rotate") {
        onActorRotateEnd?.(finishedDrag.personId);
      } else if (finishedDrag.kind === "piece-move") {
        onPieceDragEnd?.(finishedDrag.pieceId);
      } else if (finishedDrag.kind === "fixture-focus") {
        onFixtureFocusDragEnd?.(finishedDrag.fixtureId);
      }
    },
    [onActorDragEnd, onActorRotateEnd, onPieceDragEnd, onFixtureFocusDragEnd]
  );

  const handleClearSelectionSafe = useCallback(() => {
    if (performance.now() - lastDragEndAtRef.current < 140) return;
    onClearSelection();
  }, [onClearSelection]);

  const ambientFill = activeRig.ambientFill;
  const ambientColor = resolveColorTempOrHex(activeRig.ambientColor);
  const hasHighSpill = ambientFill >= 0.22;

  return (
    <div className="relative w-full bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl">
      {/* 3D HUD Strip: Camera Presets & Light Beam Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-zinc-800/90 bg-zinc-900/90">
        <div className="flex flex-wrap items-center gap-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400 mr-1">
            <Camera className="w-3 h-3 text-blue-400" />
            Camera
          </span>
          {CAMERA_PRESET_BUTTONS.map((preset) => {
            const isActive = cameraPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectCameraPreset(preset.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition ${
                  isActive
                    ? "bg-blue-500/20 text-blue-200 border-blue-500/45"
                    : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLightBeams((prev) => !prev)}
            aria-pressed={showLightBeams}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition ${
              showLightBeams
                ? "bg-amber-500/20 text-amber-200 border-amber-500/45"
                : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700"
            }`}
            title="Toggle translucent spotlight beams and draggable aim pucks"
          >
            <Lightbulb className="w-3 h-3" />
            Show Light Beams
          </button>

          <span className="text-[10px] font-mono text-zinc-500">
            {stagePresetLabel ? `${stagePresetLabel} · ` : ""}
            {safeArch.widthMeters.toFixed(1)}m ×{" "}
            {safeArch.depthMeters.toFixed(1)}m
          </span>
        </div>
      </div>

      {/* Interactive 3D Stage Canvas */}
      <div
        className="relative w-full aspect-[100/65] min-h-[320px] bg-zinc-950"
        style={{
          cursor: effectiveDrag
            ? effectiveDrag.kind === "actor-rotate"
              ? "ew-resize"
              : "grabbing"
            : undefined,
        }}
      >
        {/* Compact 3D HUD Pill: Active Rig, Fixture Count & Spill Level */}
        <div className="pointer-events-none absolute top-2.5 left-3 z-20 flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border shadow-lg backdrop-blur-sm ${
              hasHighSpill
                ? "bg-sky-950/85 border-sky-500/45 text-sky-100"
                : "bg-zinc-950/85 border-zinc-700/80 text-zinc-200"
            }`}
          >
            <Lightbulb
              className={`w-3 h-3 shrink-0 ${
                hasHighSpill ? "text-sky-300" : "text-amber-400"
              }`}
            />
            <span>{rigHudSummary}</span>
          </span>
        </div>

        {isEditable && (
          <div className="pointer-events-none absolute bottom-2.5 left-3 z-20 px-2 py-0.5 rounded-md bg-zinc-950/75 border border-zinc-800/80 text-[10px] text-zinc-400 backdrop-blur-sm">
            {showLightBeams
              ? "Drag floor focus pucks to aim lights · Drag actors/pieces · Shift+Drag or ring to rotate"
              : "Drag actors or set pieces to stage · Use ring or Shift+Drag on actor to rotate"}
          </div>
        )}

        {contextLost ? (
          <div
            role="alert"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-zinc-950/95 p-6 text-center"
          >
            <p className="text-sm font-bold text-zinc-100">
              WebGL Context Interrupted
            </p>
            <p className="text-xs text-zinc-400 max-w-sm">
              Your browser released the 3D graphics context to save memory. Tap below to restore or switch to 2D.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setContextLost(false)}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
              >
                Restore 3D View
              </button>
              {onSwitchTo2D && (
                <button
                  type="button"
                  onClick={onSwitchTo2D}
                  className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition"
                >
                  Switch to 2D View
                </button>
              )}
            </div>
          </div>
        ) : (
        <Canvas
          frameloop="demand"
          shadows
          dpr={[1, 1.5]}
          gl={{
            antialias: true,
            alpha: false,
            powerPreference: "default",
            failIfMajorPerformanceCaveat: false,
          }}
          onCreated={({ gl }) => {
            const canvas = gl.domElement;
            const handleContextLost = (event: Event) => {
              event.preventDefault();
              setContextLost(true);
            };
            const handleContextRestored = () => {
              setContextLost(false);
            };
            canvas.addEventListener("webglcontextlost", handleContextLost, false);
            canvas.addEventListener("webglcontextrestored", handleContextRestored, false);
          }}
          camera={{
            position: activePose.position,
            fov: 45,
            near: 0.1,
            far: 160,
          }}
        >
          <StageDemandInvalidator
            isPlaying={isPlaying}
            isScrubbing={isScrubbing}
            actors={safeActors}
            setPieces={safeSetPieces}
            lightingZones={safeLightingZones}
            fixtureOverrides={safeFixtureOverrides}
            showLightBeams={showLightBeams}
            showFiveFootGrid={showFiveFootGrid}
            selectedActorId={selectedActorId}
            selectedPieceId={selectedPieceId}
            stageArchitecture={safeArch}
          />
          <color attach="background" args={["#09090d"]} />
          <fog attach="fog" args={["#09090d", 28, 76]} />

          {/* Venue-Calibrated Ambient Spill & Fill */}
          {hasActiveLightingCues ? (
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
          ) : isExplicitBlackout ? (
            <>
              <ambientLight intensity={ambientFill} color={ambientColor} />
              <hemisphereLight
                args={[ambientColor, "#09090b", Math.min(0.32, ambientFill * 0.9)]}
              />
            </>
          ) : (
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
          )}

          <CameraRig
            pose={activePose}
            transitionNonce={transitionNonce}
            maxDistance={maxOrbitDistance}
            orbitEnabled={orbitEnabled}
            controlsRef={orbitControlsRef}
          />

          <StageDragController3D
            activeDrag={effectiveDrag}
            arch={safeArch}
            onMoveActor={onMoveActor}
            onRotateActor={onRotateActor}
            onMovePiece={onMovePiece}
            onMoveFixtureFocus={onMoveFixtureFocus}
            onEndDrag={handleEndDrag}
          />

          <ProsceniumArchitecture
            arch={safeArch}
            showGrid={safeStageConfig.showGrid}
            showApron={safeStageConfig.showApron}
            showFiveFootGrid={showFiveFootGrid}
            showLightBeams={showLightBeams}
            canEdit={isEditable}
            draggingFocusFixtureId={
              effectiveDrag?.kind === "fixture-focus"
                ? effectiveDrag.fixtureId
                : null
            }
            spotFixtures={spotFixtures}
            cycPalette={cycPalette}
            onStartFocusDrag={handleStartFocusDrag}
            onClearSelection={handleClearSelectionSafe}
          />

          {safeSetPieces.map((piece) => (
            <SetPiece3D
              key={piece.id}
              piece={piece}
              arch={safeArch}
              isSelected={selectedPieceId === piece.id}
              canEdit={isEditable}
              isDragging={
                effectiveDrag?.kind === "piece-move" &&
                effectiveDrag.pieceId === piece.id
              }
              onSelect={onSelectPiece}
              onStartDrag={handleStartPieceDrag}
            />
          ))}

          {safeActors.map((actor) => (
            <ActorMannequin3D
              key={actor.personId}
              actor={actor}
              arch={safeArch}
              isSelected={selectedActorId === actor.personId}
              canEdit={isEditable}
              isDragging={
                effectiveDrag?.kind === "actor-move" &&
                effectiveDrag.personId === actor.personId
              }
              isRotating={
                effectiveDrag?.kind === "actor-rotate" &&
                effectiveDrag.personId === actor.personId
              }
              onSelect={onSelectActor}
              onStartMove={handleStartActorMove}
              onStartRotate={handleStartActorRotate}
            />
          ))}
        </Canvas>
        )}
      </div>
    </div>
  );
}

export default function BlockingStage3D(props: BlockingStage3DProps) {
  return (
    <BlockingStage3DErrorBoundary onSwitchTo2D={props.onSwitchTo2D}>
      <BlockingStage3DInner {...props} />
    </BlockingStage3DErrorBoundary>
  );
}
