"use client";

import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import type {
  NormalizedSetPiece,
  StageActorMarker,
  StageArchitectureMeters,
} from "./blocking-types";
import {
  formatFacingReadout,
  formatStageFeetLabel,
  normalizedToWorldMeters,
  safeFiniteNumber,
} from "./blocking-math";
import { intersectRayWithDeck } from "./StageControls3D";
import {
  evaluateChoreoPose,
  type ChoreoMoveId,
} from "@/app/lib/choreo-motion-helpers";

export interface SetPiece3DProps {
  piece: NormalizedSetPiece;
  arch: StageArchitectureMeters;
  isSelected: boolean;
  canEdit: boolean;
  isDragging: boolean;
  onSelect: (pieceId: string) => void;
  onStartDrag: (pieceId: string, offsetXMeters: number, offsetZMeters: number) => void;
}

export function SetPiece3D({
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

export interface ActorMannequin3DProps {
  actor: StageActorMarker;
  arch: StageArchitectureMeters;
  isSelected: boolean;
  isGroupSelected?: boolean;
  canEdit: boolean;
  isDragging: boolean;
  isRotating: boolean;
  choreoBeatRef?: { current: number };
  choreoIsPlaying?: boolean;
  onSelect: (personId: string) => void;
  onStartMove: (personId: string, offsetXMeters: number, offsetZMeters: number) => void;
  onStartRotate: (personId: string, centerXMeters: number, centerZMeters: number) => void;
}

export function ActorMannequin3D({
  actor,
  arch,
  isSelected,
  isGroupSelected = false,
  canEdit,
  isDragging,
  isRotating,
  choreoBeatRef,
  choreoIsPlaying = false,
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
  const torsoLocalY = torsoH / 2;

  const shoulderH = H * 0.085;
  const shoulderLocalY = torsoH - shoulderH * 0.32;

  const armLen = H * 0.36;
  const upperArmLen = armLen * 0.52;
  const forearmLen = armLen * 0.48;
  const armR = Math.max(0.04, S * 0.105);
  const handR = armR * 1.18;
  const armOffsetX = S * 0.52;

  const headR = H * 0.068;
  const headLocalY = H - legH - headR;
  const neckH = Math.max(0.04, headLocalY - headR - torsoH);
  const neckLocalY = torsoH + neckH / 2;

  const choreoRootRef = useRef<THREE.Group | null>(null);
  const torsoGroupRef = useRef<THREE.Group | null>(null);
  const leftArmRef = useRef<THREE.Group | null>(null);
  const rightArmRef = useRef<THREE.Group | null>(null);
  const leftForearmRef = useRef<THREE.Group | null>(null);
  const rightForearmRef = useRef<THREE.Group | null>(null);
  const leftLegRef = useRef<THREE.Group | null>(null);
  const rightLegRef = useRef<THREE.Group | null>(null);

  const choreoMove: ChoreoMoveId = actor.choreoMove || "idle";
  const choreoDirection = actor.choreoDirection || "right";
  const choreoRippleOffset = actor.choreoRippleOffset ?? 0;

  useFrame(() => {
    const root = choreoRootRef.current;
    const torso = torsoGroupRef.current;
    const lArm = leftArmRef.current;
    const rArm = rightArmRef.current;
    const lForearm = leftForearmRef.current;
    const rForearm = rightForearmRef.current;
    const lLeg = leftLegRef.current;
    const rLeg = rightLegRef.current;
    if (!root || !torso || !lArm || !rArm || !lForearm || !rForearm || !lLeg || !rLeg) return;

    if (!choreoIsPlaying || isDragging || isRotating) {
      root.position.set(0, 0, 0);
      root.rotation.y = 0;
      torso.rotation.set(0, 0, 0);
      lArm.rotation.set(0, 0, -0.08);
      rArm.rotation.set(0, 0, 0.08);
      lForearm.rotation.set(-0.14, 0, 0);
      rForearm.rotation.set(-0.14, 0, 0);
      lLeg.rotation.set(0, 0, 0);
      rLeg.rotation.set(0, 0, 0);
      return;
    }

    const beat = choreoBeatRef?.current ?? 0;
    const pose = evaluateChoreoPose({
      move: choreoMove,
      beat,
      direction: choreoDirection,
      rippleOffsetBeats: choreoRippleOffset,
    });

    root.position.set(pose.dx, pose.dy, pose.dz);
    root.rotation.y = pose.yawRad;
    torso.rotation.set(pose.torsoPitchRad, 0, pose.torsoRollRad);

    // Shoulder pitch (X) + outward/inward flare (Z)
    lArm.rotation.set(-pose.leftArmPitch, 0, -pose.leftArmRoll);
    rArm.rotation.set(-pose.rightArmPitch, 0, pose.rightArmRoll);

    // Elbow flexion (X) + inward clap convergence (Z)
    lForearm.rotation.set(-pose.leftElbowBend, 0, pose.leftForearmInward);
    rForearm.rotation.set(-pose.rightElbowBend, 0, -pose.rightForearmInward);

    // Hip stride (X) + lateral side-step abduction (Z)
    lLeg.rotation.set(-pose.leftLegPitch, 0, -pose.leftLegRoll);
    rLeg.rotation.set(-pose.rightLegPitch, 0, pose.rightLegRoll);
  });

  const isTransparent = actor.opacity < 0.999;
  const castsShadow = actor.opacity > 0.15;
  const emissiveColor = isRotating
    ? "#d97706"
    : actor.isHighlighted
    ? "#d97706"
    : isGroupSelected
    ? "#7c3aed"
    : isSelected || isDragging
    ? "#2563eb"
    : "#000000";
  const emissiveIntensity = isRotating
    ? 0.42
    : actor.isHighlighted
    ? 0.35
    : isGroupSelected
    ? 0.38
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

      {/* Draggable / Shift-Rotatable Articulated Actor Mannequin Body */}
      <group
        ref={choreoRootRef}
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
                : isGroupSelected
                ? "#a78bfa"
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
              isGroupSelected ||
              actor.isHighlighted ||
              isSelected
                ? 0.9
                : 0.35) * actor.opacity
            }
          />
        </mesh>

        {/* Articulated Left Leg (pivots from hip joint at y = legH) */}
        <group ref={leftLegRef} position={[-legOffsetX, legH, 0]}>
          <mesh position={[0, -legH / 2, 0]} castShadow={castsShadow} receiveShadow>
            <cylinderGeometry args={[legR * 0.95, legR * 0.85, legH, 10]} />
            <meshStandardMaterial
              color="#27272a"
              roughness={0.85}
              transparent={isTransparent}
              opacity={actor.opacity}
            />
          </mesh>
        </group>

        {/* Articulated Right Leg (pivots from hip joint at y = legH) */}
        <group ref={rightLegRef} position={[legOffsetX, legH, 0]}>
          <mesh position={[0, -legH / 2, 0]} castShadow={castsShadow} receiveShadow>
            <cylinderGeometry args={[legR * 0.95, legR * 0.85, legH, 10]} />
            <meshStandardMaterial
              color="#27272a"
              roughness={0.85}
              transparent={isTransparent}
              opacity={actor.opacity}
            />
          </mesh>
        </group>

        {/* Articulated Upper Body / Torso Group (pivots from waist at y = legH) */}
        <group ref={torsoGroupRef} position={[0, legH, 0]}>
          {/* Stylized Torso */}
          <mesh position={[0, torsoLocalY, 0]} castShadow={castsShadow} receiveShadow>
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
            position={[0, shoulderLocalY, 0]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow={castsShadow}
            receiveShadow
          >
            <capsuleGeometry
              args={[
                Math.max(0.06, D * 0.46),
                Math.max(0.05, S - D * 0.92),
                6,
                10,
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

          {/* Articulated Left Arm (shoulder -> upper arm -> elbow -> forearm -> hand) */}
          <group ref={leftArmRef} position={[-armOffsetX, shoulderLocalY, 0]}>
            <mesh position={[0, -upperArmLen / 2, 0]} castShadow={castsShadow} receiveShadow>
              <capsuleGeometry args={[armR, Math.max(0.04, upperArmLen - armR * 1.4), 4, 8]} />
              <meshStandardMaterial
                color={actor.color}
                roughness={0.62}
                emissive={emissiveColor}
                emissiveIntensity={emissiveIntensity * 0.8}
                transparent={isTransparent}
                opacity={actor.opacity}
              />
            </mesh>
            <group ref={leftForearmRef} position={[0, -upperArmLen, 0]}>
              <mesh position={[0, -forearmLen / 2, 0]} castShadow={castsShadow} receiveShadow>
                <capsuleGeometry args={[armR * 0.88, Math.max(0.04, forearmLen - armR * 1.4), 4, 8]} />
                <meshStandardMaterial
                  color={actor.color}
                  roughness={0.65}
                  emissive={emissiveColor}
                  emissiveIntensity={emissiveIntensity * 0.8}
                  transparent={isTransparent}
                  opacity={actor.opacity}
                />
              </mesh>
              <mesh position={[0, -forearmLen, 0]} castShadow={castsShadow}>
                <sphereGeometry args={[handR, 10, 8]} />
                <meshStandardMaterial
                  color={actor.isHighlighted ? "#fef08a" : "#f4f4f5"}
                  roughness={0.55}
                  transparent={isTransparent}
                  opacity={actor.opacity}
                />
              </mesh>
            </group>
          </group>

          {/* Articulated Right Arm (shoulder -> upper arm -> elbow -> forearm -> hand) */}
          <group ref={rightArmRef} position={[armOffsetX, shoulderLocalY, 0]}>
            <mesh position={[0, -upperArmLen / 2, 0]} castShadow={castsShadow} receiveShadow>
              <capsuleGeometry args={[armR, Math.max(0.04, upperArmLen - armR * 1.4), 4, 8]} />
              <meshStandardMaterial
                color={actor.color}
                roughness={0.62}
                emissive={emissiveColor}
                emissiveIntensity={emissiveIntensity * 0.8}
                transparent={isTransparent}
                opacity={actor.opacity}
              />
            </mesh>
            <group ref={rightForearmRef} position={[0, -upperArmLen, 0]}>
              <mesh position={[0, -forearmLen / 2, 0]} castShadow={castsShadow} receiveShadow>
                <capsuleGeometry args={[armR * 0.88, Math.max(0.04, forearmLen - armR * 1.4), 4, 8]} />
                <meshStandardMaterial
                  color={actor.color}
                  roughness={0.65}
                  emissive={emissiveColor}
                  emissiveIntensity={emissiveIntensity * 0.8}
                  transparent={isTransparent}
                  opacity={actor.opacity}
                />
              </mesh>
              <mesh position={[0, -forearmLen, 0]} castShadow={castsShadow}>
                <sphereGeometry args={[handR, 10, 8]} />
                <meshStandardMaterial
                  color={actor.isHighlighted ? "#fef08a" : "#f4f4f5"}
                  roughness={0.55}
                  transparent={isTransparent}
                  opacity={actor.opacity}
                />
              </mesh>
            </group>
          </group>

          {/* Neck */}
          <mesh position={[0, neckLocalY, 0]} castShadow={castsShadow} receiveShadow>
            <cylinderGeometry args={[headR * 0.42, headR * 0.48, neckH, 10]} />
            <meshStandardMaterial
              color="#d4d4d8"
              roughness={0.75}
              transparent={isTransparent}
              opacity={actor.opacity}
            />
          </mesh>

          {/* Head */}
          <mesh position={[0, headLocalY, 0]} castShadow={castsShadow} receiveShadow>
            <sphereGeometry args={[headR, 14, 12]} />
            <meshStandardMaterial
              color={actor.isHighlighted ? "#fef08a" : "#e4e4e7"}
              roughness={0.65}
              transparent={isTransparent}
              opacity={actor.opacity}
            />
          </mesh>

          {/* Subtle Nose / Visor Facing Direction Indicator (+Z = front) */}
          <mesh
            position={[0, headLocalY - headR * 0.05, headR * 0.92]}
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
