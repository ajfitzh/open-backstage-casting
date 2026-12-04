"use client";

import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import type {
  CycloramaWashPalette,
  ResolvedVenueLightFixture,
  StageArchitectureMeters,
} from "./blocking-types";
import {
  evaluateFixtureEffect,
  formatStageFeetLabel,
  resolveColorTempOrHex,
  safeFiniteNumber,
} from "./blocking-math";
import { intersectRayWithDeck } from "./StageControls3D";

export const ANIMATED_FIXTURE_EFFECTS = new Set([
  "thunderstorm",
  "strobe",
  "pulse",
  "candle-flicker",
]);

export interface TheatricalSpotFixture3DProps {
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

export function TheatricalSpotFixture3D({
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

export interface TheatricalLightingRigProps {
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

export function TheatricalLightingRig({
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

export interface CycloramaBackdrop3DProps {
  arch: StageArchitectureMeters;
  palette: CycloramaWashPalette;
}

export function CycloramaBackdrop3D({ arch, palette }: CycloramaBackdrop3DProps) {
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

