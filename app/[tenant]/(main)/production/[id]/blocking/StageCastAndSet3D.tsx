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
import { resolveActorLabelDetail } from "./pov-camera-math";
import {
  evaluateChoreoPose,
  evaluateWalkCyclePose,
  solveGroundedLegIk,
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

  const isOffstage = Boolean(piece.visibility && piece.visibility !== "onstage");
  const heightM =
    piece.heightFt && piece.heightFt > 0
      ? Math.max(0.25, piece.heightFt * 0.3048)
      : piece.shape === "block"
        ? 0.46
        : piece.shape === "circle"
          ? 0.9
          : piece.shape === "stairs"
            ? 1.524
            : dM < 0.55
              ? 2.75
              : 0.76;

  const wedgeGeometry = useMemo(() => {
    if (piece.shape !== "wedge") return null;
    const shape = new THREE.Shape();
    shape.moveTo(-wM / 2, -dM / 2);
    shape.lineTo(wM / 2, -dM / 2);
    shape.lineTo(-wM / 2, dM / 2);
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, { depth: heightM, bevelEnabled: false });
    geom.rotateX(-Math.PI / 2);
    geom.translate(0, -heightM / 2, 0);
    return geom;
  }, [piece.shape, wM, dM, heightM]);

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
  const materialOpacity = isOffstage ? 0.38 : 1;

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
        <mesh castShadow={!isOffstage} receiveShadow scale={[1, 1, dM / wM]}>
          <cylinderGeometry args={[wM / 2, wM / 2, heightM, 24]} />
          <meshStandardMaterial
            color={piece.color}
            roughness={0.72}
            transparent={isOffstage}
            opacity={materialOpacity}
            emissive={isDragging ? "#0284c7" : isSelected ? "#2563eb" : "#000000"}
            emissiveIntensity={isDragging ? 0.45 : isSelected ? 0.35 : 0}
          />
        </mesh>
      ) : piece.shape === "wedge" && wedgeGeometry ? (
        <mesh geometry={wedgeGeometry} castShadow={!isOffstage} receiveShadow>
          <meshStandardMaterial
            color={piece.color}
            roughness={0.75}
            transparent={isOffstage}
            opacity={materialOpacity}
            emissive={isDragging ? "#0284c7" : isSelected ? "#2563eb" : "#000000"}
            emissiveIntensity={isDragging ? 0.45 : isSelected ? 0.35 : 0}
          />
        </mesh>
      ) : piece.shape === "stairs" ? (
        <group>
          {Array.from({ length: 8 }, (_, idx) => {
            const stepCount = 8;
            const stepH = ((idx + 1) / stepCount) * heightM;
            const stepD = dM / stepCount;
            const stepZ = -dM / 2 + stepD * (idx + 0.5);
            return (
              <mesh
                key={idx}
                position={[0, -heightM / 2 + stepH / 2, stepZ]}
                castShadow={!isOffstage}
                receiveShadow
              >
                <boxGeometry args={[wM, stepH, stepD]} />
                <meshStandardMaterial
                  color={piece.color}
                  roughness={0.78}
                  transparent={isOffstage}
                  opacity={materialOpacity}
                  emissive={isDragging ? "#0284c7" : isSelected ? "#2563eb" : "#000000"}
                  emissiveIntensity={isDragging ? 0.45 : isSelected ? 0.35 : 0}
                />
              </mesh>
            );
          })}
        </group>
      ) : (
        <mesh castShadow={!isOffstage} receiveShadow>
          <boxGeometry args={[wM, heightM, dM]} />
          <meshStandardMaterial
            color={piece.color}
            roughness={0.75}
            transparent={isOffstage}
            opacity={materialOpacity}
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
  showActorNames?: boolean;
  cameraIsClose?: boolean;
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
  showActorNames = false,
  cameraIsClose = false,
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
  const thighLen = legH * 0.52;
  const shinLen = legH * 0.44;
  const footH = Math.max(0.055, legH * 0.11);
  const footLen = Math.max(0.22, H * 0.145);
  const footW = Math.max(0.1, S * 0.25);
  const legR = Math.max(0.055, S * 0.14);
  const legOffsetX = S * 0.22;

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

  const floorAnchorRef = useRef<THREE.Group | null>(null);
  const leftWeightPadMeshRef = useRef<THREE.Mesh | null>(null);
  const rightWeightPadMeshRef = useRef<THREE.Mesh | null>(null);
  const choreoRootRef = useRef<THREE.Group | null>(null);
  const torsoGroupRef = useRef<THREE.Group | null>(null);
  const leftArmRef = useRef<THREE.Group | null>(null);
  const rightArmRef = useRef<THREE.Group | null>(null);
  const leftForearmRef = useRef<THREE.Group | null>(null);
  const rightForearmRef = useRef<THREE.Group | null>(null);
  const leftLegRef = useRef<THREE.Group | null>(null);
  const rightLegRef = useRef<THREE.Group | null>(null);
  const leftShinRef = useRef<THREE.Group | null>(null);
  const rightShinRef = useRef<THREE.Group | null>(null);
  const leftShoeMeshRef = useRef<THREE.Mesh | null>(null);
  const rightShoeMeshRef = useRef<THREE.Mesh | null>(null);
  const leftWeightMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const rightWeightMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const leftShoeMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const rightShoeMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const prevWorldPosRef = useRef<{ x: number; z: number } | null>(null);
  const walkPhaseRef = useRef<number>(0);
  const walkIntensityRef = useRef<number>(0);

  const choreoMove: ChoreoMoveId = actor.choreoMove || "idle";
  const choreoDirection = actor.choreoDirection || "right";
  const choreoRippleOffset = actor.choreoRippleOffset ?? 0;

  useFrame((_state, delta) => {
    const floorAnchor = floorAnchorRef.current;
    const lPad = leftWeightPadMeshRef.current;
    const rPad = rightWeightPadMeshRef.current;
    const root = choreoRootRef.current;
    const torso = torsoGroupRef.current;
    const lArm = leftArmRef.current;
    const rArm = rightArmRef.current;
    const lForearm = leftForearmRef.current;
    const rForearm = rightForearmRef.current;
    const lLeg = leftLegRef.current;
    const rLeg = rightLegRef.current;
    const lShin = leftShinRef.current;
    const rShin = rightShinRef.current;
    const lShoe = leftShoeMeshRef.current;
    const rShoe = rightShoeMeshRef.current;
    if (
      !root ||
      !torso ||
      !lArm ||
      !rArm ||
      !lForearm ||
      !rForearm ||
      !lLeg ||
      !rLeg ||
      !lShin ||
      !rShin
    ) {
      return;
    }

    // Track horizontal stage travel so moving actors step naturally instead of floating
    const prevPos = prevWorldPosRef.current;
    let stepDist = 0;
    if (prevPos) {
      stepDist = Math.hypot(xMeters - prevPos.x, zMeters - prevPos.z);
    }
    prevWorldPosRef.current = { x: xMeters, z: zMeters };

    const safeDt = Math.min(0.1, Math.max(0.001, delta || 0.016));
    const speedMps = stepDist / safeDt;
    if (stepDist > 0.0005 && stepDist < 2.0) {
      walkPhaseRef.current += (stepDist / 0.5) * Math.PI;
    }
    const targetWalkIntensity =
      choreoIsPlaying && !isDragging && !isRotating && speedMps > 0.12 && stepDist < 2.0
        ? Math.min(1, speedMps / 0.85)
        : 0;
    walkIntensityRef.current +=
      (targetWalkIntensity - walkIntensityRef.current) * Math.min(1, safeDt * 12);

    const resetWeightPadOffsets = () => {
      if (lPad) lPad.position.set(-legOffsetX, 0.018, footLen * 0.12);
      if (rPad) rPad.position.set(legOffsetX, 0.018, footLen * 0.12);
      if (lShoe) lShoe.rotation.set(0, 0, 0);
      if (rShoe) rShoe.rotation.set(0, 0, 0);
    };

    const updateWeightIndicators = (weightBalance: number, active: boolean) => {
      const leftWeight = active ? Math.max(0, Math.min(1, 0.5 - weightBalance * 0.5)) : 0.35;
      const rightWeight = active ? Math.max(0, Math.min(1, 0.5 + weightBalance * 0.5)) : 0.35;
      if (leftWeightMatRef.current) {
        leftWeightMatRef.current.opacity = active ? (0.14 + leftWeight * 0.72) * actor.opacity : 0.2 * actor.opacity;
        leftWeightMatRef.current.color.set(leftWeight > 0.62 ? "#34d399" : "#71717a");
      }
      if (rightWeightMatRef.current) {
        rightWeightMatRef.current.opacity = active ? (0.14 + rightWeight * 0.72) * actor.opacity : 0.2 * actor.opacity;
        rightWeightMatRef.current.color.set(rightWeight > 0.62 ? "#34d399" : "#71717a");
      }
      if (leftShoeMatRef.current) {
        leftShoeMatRef.current.emissive.set(active && leftWeight > 0.62 ? "#10b981" : "#000000");
        leftShoeMatRef.current.emissiveIntensity = active && leftWeight > 0.62 ? 0.45 : 0;
      }
      if (rightShoeMatRef.current) {
        rightShoeMatRef.current.emissive.set(active && rightWeight > 0.62 ? "#10b981" : "#000000");
        rightShoeMatRef.current.emissiveIntensity = active && rightWeight > 0.62 ? 0.45 : 0;
      }
    };

    if (!choreoIsPlaying || isDragging || isRotating) {
      if (floorAnchor) {
        floorAnchor.position.set(0, 0, 0);
        floorAnchor.rotation.y = 0;
      }
      resetWeightPadOffsets();
      root.position.set(0, 0, 0);
      root.rotation.y = 0;
      torso.rotation.set(0, 0, 0);
      lArm.rotation.set(0, 0, -0.08);
      rArm.rotation.set(0, 0, 0.08);
      lForearm.rotation.set(-0.14, 0, 0);
      rForearm.rotation.set(-0.14, 0, 0);
      lLeg.rotation.set(0, 0, 0);
      rLeg.rotation.set(0, 0, 0);
      lShin.rotation.set(0, 0, 0);
      rShin.rotation.set(0, 0, 0);
      updateWeightIndicators(0, false);
      return;
    }

    const beat = choreoBeatRef?.current ?? 0;
    const pose = evaluateChoreoPose({
      move: choreoMove,
      beat,
      direction: choreoDirection,
      rippleOffsetBeats: choreoRippleOffset,
      stepTouchTuning: actor.stepTouchTuning,
    });

    const applyGroundedFootTargetsIk = (params: {
      pelvisDx: number;
      pelvisDy: number;
      pelvisDz: number;
      yawRad: number;
      torsoPitchRad: number;
      torsoRollRad: number;
      leftArmPitch: number;
      rightArmPitch: number;
      leftArmRoll: number;
      rightArmRoll: number;
      leftElbowBend: number;
      rightElbowBend: number;
      leftForearmInward: number;
      rightForearmInward: number;
      weightBalance: number;
      ft: NonNullable<typeof pose.footTargets>;
    }) => {
      const {
        pelvisDx,
        pelvisDy,
        pelvisDz,
        yawRad,
        torsoPitchRad,
        torsoRollRad,
        leftArmPitch,
        rightArmPitch,
        leftArmRoll,
        rightArmRoll,
        leftElbowBend,
        rightElbowBend,
        leftForearmInward,
        rightForearmInward,
        weightBalance,
        ft,
      } = params;

      const pelvisY = Math.max(-0.2, pelvisDy);
      const cosNegYaw = Math.cos(-yawRad);
      const sinNegYaw = Math.sin(-yawRad);
      const toBodyFrame = (wx: number, wz: number) => ({
        x: wx * cosNegYaw - wz * sinNegYaw,
        z: wx * sinNegYaw + wz * cosNegYaw,
      });

      if (floorAnchor) {
        floorAnchor.position.set(pelvisDx, 0, pelvisDz);
        floorAnchor.rotation.y = yawRad;
      }

      // Transform world-locked foot offsets into yaw-rotated floorAnchor / choreoRoot coordinates
      const lDeltaBody = toBodyFrame(ft.leftFootLocalX - pelvisDx, ft.leftFootLocalZ - pelvisDz);
      const rDeltaBody = toBodyFrame(ft.rightFootLocalX - pelvisDx, ft.rightFootLocalZ - pelvisDz);

      if (lPad) {
        lPad.position.set(
          -legOffsetX + lDeltaBody.x,
          0.018,
          footLen * 0.12 + lDeltaBody.z
        );
      }
      if (rPad) {
        rPad.position.set(
          legOffsetX + rDeltaBody.x,
          0.018,
          footLen * 0.12 + rDeltaBody.z
        );
      }

      const leftIk = solveGroundedLegIk({
        side: "left",
        pelvisDx: 0,
        pelvisDy: pelvisY,
        pelvisDz: 0,
        footLocalX: lDeltaBody.x,
        footLiftY: ft.leftFootLiftY,
        footLocalZ: lDeltaBody.z,
        thighLen,
        shinLen,
      });
      const rightIk = solveGroundedLegIk({
        side: "right",
        pelvisDx: 0,
        pelvisDy: pelvisY,
        pelvisDz: 0,
        footLocalX: rDeltaBody.x,
        footLiftY: ft.rightFootLiftY,
        footLocalZ: rDeltaBody.z,
        thighLen,
        shinLen,
      });

      root.position.set(pelvisDx, pelvisY, pelvisDz);
      root.rotation.y = yawRad;
      torso.rotation.set(torsoPitchRad, 0, torsoRollRad);

      lArm.rotation.set(-leftArmPitch, 0, -leftArmRoll);
      rArm.rotation.set(-rightArmPitch, 0, rightArmRoll);
      lForearm.rotation.set(-leftElbowBend, 0, leftForearmInward);
      rForearm.rotation.set(-rightElbowBend, 0, -rightForearmInward);

      lLeg.rotation.set(-leftIk.legPitch, 0, -leftIk.legRoll);
      rLeg.rotation.set(-rightIk.legPitch, 0, rightIk.legRoll);
      lShin.rotation.set(leftIk.kneeBend, 0, 0);
      rShin.rotation.set(rightIk.kneeBend, 0, 0);

      if (lShoe) {
        const lPitchDelta =
          typeof ft.leftShoePitchRad === "number"
            ? ft.leftShoePitchRad
            : ft.leftFootLiftY > 0.005
            ? 0.16
            : 0;
        lShoe.rotation.set(leftIk.legPitch - leftIk.kneeBend + lPitchDelta, 0, leftIk.legRoll);
      }
      if (rShoe) {
        const rPitchDelta =
          typeof ft.rightShoePitchRad === "number"
            ? ft.rightShoePitchRad
            : ft.rightFootLiftY > 0.005
            ? 0.16
            : 0;
        rShoe.rotation.set(rightIk.legPitch - rightIk.kneeBend + rPitchDelta, 0, -rightIk.legRoll);
      }

      updateWeightIndicators(weightBalance, true);
    };

    // When on an idle/blocking beat and walking across stage (or previewing walk in the move harness),
    // render grounded walking strides with alternating planted stance feet and heel-toe pitch
    if (
      actor.forceWalkCyclePreview ||
      (choreoMove === "idle" && walkIntensityRef.current > 0.05)
    ) {
      const effectivePhase = actor.forceWalkCyclePreview
        ? beat * Math.PI
        : walkPhaseRef.current;
      const effectiveIntensity = actor.forceWalkCyclePreview ? 1 : walkIntensityRef.current;
      const walk = evaluateWalkCyclePose(
        effectivePhase,
        effectiveIntensity,
        actor.stepTouchTuning
      );

      if (walk.footTargets) {
        applyGroundedFootTargetsIk({
          pelvisDx: walk.dx,
          pelvisDy: walk.dy,
          pelvisDz: 0,
          yawRad: 0,
          torsoPitchRad: walk.torsoPitchRad,
          torsoRollRad: walk.torsoRollRad,
          leftArmPitch: walk.leftArmPitch,
          rightArmPitch: walk.rightArmPitch,
          leftArmRoll: walk.leftArmRoll,
          rightArmRoll: walk.rightArmRoll,
          leftElbowBend: walk.leftElbowBend,
          rightElbowBend: walk.rightElbowBend,
          leftForearmInward: 0,
          rightForearmInward: 0,
          weightBalance: walk.weightBalance,
          ft: walk.footTargets,
        });
        return;
      }

      if (floorAnchor) {
        floorAnchor.position.set(walk.dx, 0, 0);
        floorAnchor.rotation.y = 0;
      }
      resetWeightPadOffsets();
      root.position.set(walk.dx, walk.dy, 0);
      root.rotation.y = 0;
      torso.rotation.set(walk.torsoPitchRad, 0, walk.torsoRollRad);
      lArm.rotation.set(-walk.leftArmPitch, 0, -walk.leftArmRoll);
      rArm.rotation.set(-walk.rightArmPitch, 0, walk.rightArmRoll);
      lForearm.rotation.set(-walk.leftElbowBend, 0, 0);
      rForearm.rotation.set(-walk.rightElbowBend, 0, 0);
      lLeg.rotation.set(-walk.leftLegPitch, 0, -walk.leftLegRoll);
      rLeg.rotation.set(-walk.rightLegPitch, 0, walk.rightLegRoll);
      lShin.rotation.set(walk.leftKneeBend, 0, 0);
      rShin.rotation.set(walk.rightKneeBend, 0, 0);
      updateWeightIndicators(walk.weightBalance, true);
      return;
    }

    if (pose.footTargets) {
      applyGroundedFootTargetsIk({
        pelvisDx: pose.dx,
        pelvisDy: pose.dy,
        pelvisDz: pose.dz,
        yawRad: pose.yawRad,
        torsoPitchRad: pose.torsoPitchRad,
        torsoRollRad: pose.torsoRollRad,
        leftArmPitch: pose.leftArmPitch,
        rightArmPitch: pose.rightArmPitch,
        leftArmRoll: pose.leftArmRoll,
        rightArmRoll: pose.rightArmRoll,
        leftElbowBend: pose.leftElbowBend,
        rightElbowBend: pose.rightElbowBend,
        leftForearmInward: pose.leftForearmInward,
        rightForearmInward: pose.rightForearmInward,
        weightBalance: pose.weightBalance,
        ft: pose.footTargets,
      });
      return;
    }

    // Keep floor ring + weight pads firmly on the deck while body jumps or dips into plie
    if (floorAnchor) {
      floorAnchor.position.set(pose.dx, 0, pose.dz);
      floorAnchor.rotation.y = pose.yawRad;
    }
    resetWeightPadOffsets();
    const crouchDip =
      pose.dy < 0.02
        ? Math.min(pose.leftKneeBend, pose.rightKneeBend) * thighLen * 0.28
        : 0;
    root.position.set(pose.dx, Math.max(-0.16, pose.dy - crouchDip), pose.dz);
    root.rotation.y = pose.yawRad;
    torso.rotation.set(pose.torsoPitchRad, 0, pose.torsoRollRad);

    // Shoulder pitch (X) + outward/inward flare (Z)
    lArm.rotation.set(-pose.leftArmPitch, 0, -pose.leftArmRoll);
    rArm.rotation.set(-pose.rightArmPitch, 0, pose.rightArmRoll);

    // Elbow flexion (X) + inward clap convergence (Z)
    lForearm.rotation.set(-pose.leftElbowBend, 0, pose.leftForearmInward);
    rForearm.rotation.set(-pose.rightElbowBend, 0, -pose.rightForearmInward);

    // Hip stride (X) + lateral side-step abduction (Z) + natural knee flexion (+X bends shin back)
    lLeg.rotation.set(-pose.leftLegPitch, 0, -pose.leftLegRoll);
    rLeg.rotation.set(-pose.rightLegPitch, 0, pose.rightLegRoll);
    lShin.rotation.set(pose.leftKneeBend, 0, 0);
    rShin.rotation.set(pose.rightKneeBend, 0, 0);

    updateWeightIndicators(pose.weightBalance, true);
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

      {/* Grounded Floor Anchor (stays flat on deck during jumps — shows footprint ring + live weight-bearing foot) */}
      <group ref={floorAnchorRef}>
        <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[
              Math.max(0.24, S * 0.6),
              Math.max(0.32, S * 0.74),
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
                ? 0.85
                : 0.32) * actor.opacity
            }
          />
        </mesh>

        {/* Left Foot Weight-Transfer Pad (glows emerald when weight is planted on Left foot) */}
        <mesh
          ref={leftWeightPadMeshRef}
          position={[-legOffsetX, 0.018, footLen * 0.12]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <circleGeometry args={[Math.max(0.08, footW * 0.82), 16]} />
          <meshBasicMaterial
            ref={leftWeightMatRef}
            color="#71717a"
            transparent
            opacity={0.2 * actor.opacity}
            depthWrite={false}
          />
        </mesh>

        {/* Right Foot Weight-Transfer Pad (glows emerald when weight is planted on Right foot) */}
        <mesh
          ref={rightWeightPadMeshRef}
          position={[legOffsetX, 0.018, footLen * 0.12]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <circleGeometry args={[Math.max(0.08, footW * 0.82), 16]} />
          <meshBasicMaterial
            ref={rightWeightMatRef}
            color="#71717a"
            transparent
            opacity={0.2 * actor.opacity}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Draggable / Shift-Rotatable Articulated Actor Mannequin Body */}
      <group
        ref={choreoRootRef}
        onPointerDown={handleBodyPointerDown}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(actor.personId);
        }}
      >
        {/* Articulated Left Leg (hip -> thigh -> knee -> shin -> forward-pointing shoe) */}
        <group ref={leftLegRef} position={[-legOffsetX, legH, 0]}>
          <mesh position={[0, -thighLen / 2, 0]} castShadow={castsShadow} receiveShadow>
            <capsuleGeometry args={[legR * 0.92, Math.max(0.05, thighLen - legR * 1.4), 4, 8]} />
            <meshStandardMaterial
              color="#52525b"
              roughness={0.78}
              transparent={isTransparent}
              opacity={actor.opacity}
            />
          </mesh>
          <group ref={leftShinRef} position={[0, -thighLen, 0]}>
            <mesh position={[0, -shinLen / 2, 0]} castShadow={castsShadow} receiveShadow>
              <capsuleGeometry args={[legR * 0.78, Math.max(0.05, shinLen - legR * 1.2), 4, 8]} />
              <meshStandardMaterial
                color="#71717a"
                roughness={0.75}
                transparent={isTransparent}
                opacity={actor.opacity}
              />
            </mesh>
            {/* Distinct Forward-Pointing Left Shoe (+Z toe) */}
            <mesh
              ref={leftShoeMeshRef}
              position={[0, -shinLen - footH * 0.25, footLen * 0.22]}
              castShadow={castsShadow}
              receiveShadow
            >
              <boxGeometry args={[footW, footH, footLen]} />
              <meshStandardMaterial
                ref={leftShoeMatRef}
                color="#e4e4e7"
                roughness={0.5}
                transparent={isTransparent}
                opacity={actor.opacity}
              />
            </mesh>
          </group>
        </group>

        {/* Articulated Right Leg (hip -> thigh -> knee -> shin -> forward-pointing shoe) */}
        <group ref={rightLegRef} position={[legOffsetX, legH, 0]}>
          <mesh position={[0, -thighLen / 2, 0]} castShadow={castsShadow} receiveShadow>
            <capsuleGeometry args={[legR * 0.92, Math.max(0.05, thighLen - legR * 1.4), 4, 8]} />
            <meshStandardMaterial
              color="#52525b"
              roughness={0.78}
              transparent={isTransparent}
              opacity={actor.opacity}
            />
          </mesh>
          <group ref={rightShinRef} position={[0, -thighLen, 0]}>
            <mesh position={[0, -shinLen / 2, 0]} castShadow={castsShadow} receiveShadow>
              <capsuleGeometry args={[legR * 0.78, Math.max(0.05, shinLen - legR * 1.2), 4, 8]} />
              <meshStandardMaterial
                color="#71717a"
                roughness={0.75}
                transparent={isTransparent}
                opacity={actor.opacity}
              />
            </mesh>
            {/* Distinct Forward-Pointing Right Shoe (+Z toe) */}
            <mesh
              ref={rightShoeMeshRef}
              position={[0, -shinLen - footH * 0.25, footLen * 0.22]}
              castShadow={castsShadow}
              receiveShadow
            >
              <boxGeometry args={[footW, footH, footLen]} />
              <meshStandardMaterial
                ref={rightShoeMatRef}
                color="#e4e4e7"
                roughness={0.5}
                transparent={isTransparent}
                opacity={actor.opacity}
              />
            </mesh>
          </group>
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

      {/* Name tag follows the body (including jumps) and hangs above the crown. */}
      <Html
        position={[0, H + 0.04, 0]}
        center={false}
        zIndexRange={[10, 0]}
        style={{ pointerEvents: "none" }}
      >
        <ActorNameTag
          actor={actor}
          arch={arch}
          isSelected={isSelected}
          isDragging={isDragging}
          isRotating={isRotating}
          showActorNames={showActorNames}
          cameraIsClose={cameraIsClose}
        />
      </Html>
      </group>

    </group>
  );
}

function ActorNameTag({
  actor,
  arch,
  isSelected,
  isDragging,
  isRotating,
  showActorNames,
  cameraIsClose,
}: {
  actor: StageActorMarker;
  arch: StageArchitectureMeters;
  isSelected: boolean;
  isDragging: boolean;
  isRotating: boolean;
  showActorNames: boolean;
  cameraIsClose: boolean;
}) {
  const detail = resolveActorLabelDetail({
    showNames: showActorNames,
    cameraIsClose,
    isSelected,
    isDragging,
  });
  const fullName = actor.roleName ? `${actor.roleName} · ${actor.name}` : actor.name;

  return (
        <div
          className="flex flex-col items-center gap-0.5"
          style={{ opacity: actor.opacity, transform: "translate(-50%, -100%)" }}
        >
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
            title={fullName}
            aria-label={fullName}
            style={{ pointerEvents: "auto" }}
            className={`inline-flex items-center gap-1 rounded-full border font-bold whitespace-nowrap shadow-lg backdrop-blur-sm ${
              detail === "name" ? "px-1.5 py-0.5 text-[10px]" : "h-5 min-w-5 justify-center px-1 text-[9px] leading-none"
            } ${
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
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: actor.color }}
            />
            <span>{detail === "name" ? actor.shortLabel : actor.initials}</span>
            {detail === "name" && actor.micChannel ? (
              <span className="px-1 rounded bg-emerald-500/25 text-emerald-300 font-mono text-[9px]">
                M{actor.micChannel}
              </span>
            ) : null}
          </div>
        </div>
  );
}
