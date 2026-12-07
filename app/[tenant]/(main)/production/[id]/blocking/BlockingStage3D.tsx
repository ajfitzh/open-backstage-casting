"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Camera,
  Eye,
  Lightbulb,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Tag,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  BlockingStage3DProps,
  CameraPresetId,
  CycloramaWashPalette,
  ResolvedVenueLightFixture,
  StageArchitectureMeters,
} from "./blocking-types";
import {
  DEFAULT_LIGHTING_RIG_ID,
  FIVE_FEET_METERS,
  computeCycloramaPalette,
  formatRigHudSummary,
  formatStageFeetLabel,
  getLightingRigPresetById,
  normalizedToWorldMeters,
  resolveColorTempOrHex,
  resolveVenueRigFixtures,
  sanitizeSetPieceFor3D,
  sanitizeStageActorFor3D,
  sanitizeStageArchitectureMeters,
  sanitizeVenueLightingRigFor3D,
} from "./blocking-math";
import {
  type TrafficFlowAnalysis,
  heatmapIntensityToColor,
} from "@/app/lib/traffic-flow";
import {
  type PovCameraTarget,
  POV_SEAT_PRESETS,
  formatEyeHeightFeetInches,
  parsePovTargetValue,
  cameraDistanceIsClose,
  resolvePovCameraPose,
  serializePovTargetValue,
} from "./pov-camera-math";
import {
  type ActiveDrag3D,
  type OrbitControlsInstance,
  BlockingStage3DErrorBoundary,
  CAMERA_PRESET_BUTTONS,
  CameraRig,
  StageDemandInvalidator,
  StageDragController3D,
} from "./StageControls3D";
import {
  CycloramaBackdrop3D,
  TheatricalLightingRig,
} from "./StageFixtures3D";
import {
  ActorMannequin3D,
  SetPiece3D,
} from "./StageCastAndSet3D";

export { BlockingStage3DErrorBoundary };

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


interface TrafficHeatmapAndCollisions3DProps {
  arch: StageArchitectureMeters;
  showTrafficHeatmap: boolean;
  trafficAnalysis: TrafficFlowAnalysis | null;
  activeBeatIndex: number;
}

function TrafficHeatmapAndCollisions3D({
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

function CameraLabelProximity({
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

function StageCanvasResize({ layoutKey }: { layoutKey: string }) {
  const invalidate = useThree((state) => state.invalidate);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);

  useEffect(() => {
    invalidate();
  }, [layoutKey, width, height, invalidate]);

  return null;
}

function BlockingStage3DInner({
  stageConfig,
  stageArchitecture,
  stagePresetLabel,
  showFiveFootGrid = false,
  showTrafficHeatmap = false,
  trafficAnalysis = null,
  activeBeatIndex = 0,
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
  choreoBeatRef,
  choreoIsPlaying = false,
  selectedActorIds = [],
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
  onTogglePlayPause,
  onRestart,
  isMuted = false,
  onToggleMute,
  activeBeatLabel,
  activeBeatCount = 1,
  hasSyncedMusic = false,
}: BlockingStage3DProps) {
  const selectedActorIdSet = useMemo(
    () => new Set(selectedActorIds),
    [selectedActorIds]
  );
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>("house-center");
  const [povEnabled, setPovEnabled] = useState(false);
  const [povTarget, setPovTarget] = useState<PovCameraTarget>({
    kind: "seat",
    seatId: "front-row-center",
  });
  const [transitionNonce, setTransitionNonce] = useState(0);
  const [showLightBeams, setShowLightBeams] = useState(false);
  const [showActorNames, setShowActorNames] = useState(false);
  const [cameraIsClose, setCameraIsClose] = useState(false);
  const [stageExpanded, setStageExpanded] = useState(false);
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

  const povResolution = useMemo(
    () =>
      resolvePovCameraPose({
        povEnabled,
        povTarget,
        orbitPreset: cameraPreset,
        actors: safeActors,
        arch: safeArch,
      }),
    [povEnabled, povTarget, cameraPreset, safeActors, safeArch]
  );

  const activePose = povResolution.pose;
  const isPovActive = povResolution.isPovActive;
  const povTargetKey = useMemo(
    () => (isPovActive ? serializePovTargetValue(povTarget) : `orbit:${cameraPreset}`),
    [isPovActive, povTarget, cameraPreset]
  );

  const isEditable = Boolean(canEdit && !isPlaying && !isScrubbing && !isPovActive);
  const effectiveDrag: ActiveDrag3D = isEditable ? activeDrag : null;
  const orbitEnabled = effectiveDrag === null && !isPovActive;

  const activeRig = useMemo(
    () => sanitizeVenueLightingRigFor3D(venueRig),
    [venueRig]
  );

  const rigHudSummary = useMemo(
    () => formatRigHudSummary(activeRig),
    [activeRig]
  );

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

  const handleExitPov = useCallback(() => {
    setPovEnabled(false);
    setTransitionNonce((n) => n + 1);
  }, []);

  const handleTogglePov = useCallback(() => {
    if (povEnabled) {
      handleExitPov();
      return;
    }

    if (
      selectedActorId &&
      safeActors.some((actor) => actor.personId === selectedActorId)
    ) {
      setPovTarget({ kind: "actor", personId: selectedActorId });
    } else if (
      povTarget.kind === "actor" &&
      !safeActors.some((actor) => actor.personId === povTarget.personId)
    ) {
      if (safeActors.length > 0) {
        setPovTarget({ kind: "actor", personId: safeActors[0].personId });
      } else {
        setPovTarget({ kind: "seat", seatId: "front-row-center" });
      }
    }

    setActiveDrag(null);
    setPovEnabled(true);
    setTransitionNonce((n) => n + 1);
  }, [povEnabled, handleExitPov, selectedActorId, safeActors, povTarget]);

  const handleSelectPovTarget = useCallback(
    (event: React.ChangeEvent<HTMLSelectElement>) => {
      const parsed = parsePovTargetValue(event.target.value);
      if (!parsed) return;
      setActiveDrag(null);
      setPovTarget(parsed);
      setPovEnabled(true);
      setTransitionNonce((n) => n + 1);
    },
    []
  );

  const handleSelectCameraPreset = (presetId: CameraPresetId) => {
    setPovEnabled(false);
    setCameraPreset(presetId);
    setTransitionNonce((n) => n + 1);
  };

  useEffect(() => {
    if (!povEnabled || stageExpanded) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleExitPov();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [povEnabled, stageExpanded, handleExitPov]);

  useEffect(() => {
    if (!stageExpanded) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setStageExpanded(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [stageExpanded]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const scrollRoot = document.querySelector<HTMLElement>("[data-app-scroll-root]");
    if (!stageExpanded) {
      delete root.dataset.stageExpanded;
      return;
    }

    const previousHtmlOverflow = root.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    const previousScrollOverflow = scrollRoot?.style.overflow ?? "";
    root.dataset.stageExpanded = "true";
    root.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    if (scrollRoot) scrollRoot.style.overflow = "hidden";

    return () => {
      delete root.dataset.stageExpanded;
      root.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
      if (scrollRoot) scrollRoot.style.overflow = previousScrollOverflow;
    };
  }, [stageExpanded]);

  useEffect(() => {
    let frame = 0;
    let id = 0;
    const pump = () => {
      window.dispatchEvent(new Event("resize"));
      frame += 1;
      if (frame < 3) id = window.requestAnimationFrame(pump);
    };
    id = window.requestAnimationFrame(pump);
    return () => window.cancelAnimationFrame(id);
  }, [stageExpanded]);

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
        orbitControlsRef.current.enabled = !isPovActive;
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
    [
      isPovActive,
      onActorDragEnd,
      onActorRotateEnd,
      onPieceDragEnd,
      onFixtureFocusDragEnd,
    ]
  );

  const handleClearSelectionSafe = useCallback(() => {
    if (performance.now() - lastDragEndAtRef.current < 140) return;
    onClearSelection();
  }, [onClearSelection]);

  const ambientFill = activeRig.ambientFill;
  const ambientColor = resolveColorTempOrHex(activeRig.ambientColor);
  const hasHighSpill = ambientFill >= 0.22;
  const serializedPovValue = serializePovTargetValue(povTarget);

  return (
    <div
      data-stage-shell=""
      data-stage-expanded={stageExpanded ? "true" : "false"}
      className={
        stageExpanded
          ? "fixed inset-0 z-50 flex flex-col overflow-hidden bg-zinc-950 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
          : "relative w-full bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl"
      }
    >
      {/* 3D HUD Strip: Camera Presets, POV Sightline Selector & Light Beam Toggle.
          Below md this is one horizontal scroll row instead of a wrapped stack. */}
      {!stageExpanded && (
      <div className="flex flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain px-2 py-1.5 border-b border-zinc-800/90 bg-zinc-900/90 md:flex-wrap md:justify-between md:gap-2 md:overflow-visible md:px-3 md:py-2">
        <div className="flex flex-nowrap items-center gap-1 shrink-0 md:flex-wrap">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400 mr-1">
            <Camera className="w-3 h-3 text-blue-400" />
            Camera
          </span>
          {CAMERA_PRESET_BUTTONS.map((preset) => {
            const isActive = !isPovActive && cameraPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectCameraPreset(preset.id)}
                className={`shrink-0 px-2 py-1 rounded-md text-[11px] font-semibold border transition whitespace-nowrap ${
                  isActive
                    ? "bg-blue-500/20 text-blue-200 border-blue-500/45"
                    : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700"
                }`}
              >
                {preset.label}
              </button>
            );
          })}

          <span className="mx-1 h-4 w-px bg-zinc-800 hidden sm:inline-block" />

          <button
            type="button"
            onClick={handleTogglePov}
            aria-pressed={isPovActive}
            className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition whitespace-nowrap ${
              isPovActive
                ? "bg-emerald-500/20 text-emerald-200 border-emerald-500/50"
                : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:text-zinc-100 hover:border-zinc-700"
            }`}
            title="Toggle first-person Actor or Auditorium Seat POV sightline camera (Esc to exit)"
          >
            <Eye className="w-3 h-3" />
            POV
          </button>

          <select
            aria-label="POV actor or auditorium seat"
            value={serializedPovValue}
            onChange={handleSelectPovTarget}
            className={`max-w-[9.5rem] shrink-0 px-2 py-1 rounded-md text-[11px] font-semibold border transition focus:outline-none focus:ring-1 focus:ring-emerald-500/60 md:max-w-[190px] ${
              isPovActive
                ? "bg-emerald-950/60 text-emerald-100 border-emerald-500/45"
                : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700"
            }`}
          >
            {safeActors.length > 0 && (
              <optgroup label="Actor POV (On Stage)">
                {safeActors.map((actor) => (
                  <option
                    key={actor.personId}
                    value={serializePovTargetValue({
                      kind: "actor",
                      personId: actor.personId,
                    })}
                  >
                    {actor.roleName ? `${actor.roleName} · ${actor.name}` : actor.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Auditorium & Booth Seats">
              {POV_SEAT_PRESETS.map((seat) => (
                <option
                  key={seat.id}
                  value={serializePovTargetValue({
                    kind: "seat",
                    seatId: seat.id,
                  })}
                >
                  {seat.label}
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        <div className="flex flex-nowrap items-center gap-1 shrink-0 md:flex-wrap md:gap-2">
          <button
            type="button"
            onClick={() => setShowActorNames((prev) => !prev)}
            aria-pressed={showActorNames}
            className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition whitespace-nowrap ${
              showActorNames
                ? "bg-violet-500/20 text-violet-100 border-violet-500/45"
                : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700"
            }`}
            title={
              showActorNames
                ? "Showing names up close. Zoomed out tags stay initials. Full names also appear on the selected actor."
                : "Show actor names when the camera is close. Zoomed-out tags stay initials."
            }
          >
            <Tag className="w-3 h-3" />
            Labels
          </button>

          <button
            type="button"
            onClick={() => setShowLightBeams((prev) => !prev)}
            aria-pressed={showLightBeams}
            className={`inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition whitespace-nowrap ${
              showLightBeams
                ? "bg-amber-500/20 text-amber-200 border-amber-500/45"
                : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:border-zinc-700"
            }`}
            title="Toggle translucent spotlight beams and draggable aim pucks"
          >
            <Lightbulb className="w-3 h-3" />
            Show Light Beams
          </button>

          <span className="hidden md:inline text-[10px] font-mono text-zinc-500 whitespace-nowrap">
            {stagePresetLabel ? `${stagePresetLabel} · ` : ""}
            {safeArch.widthMeters.toFixed(1)}m ×{" "}
            {safeArch.depthMeters.toFixed(1)}m
          </span>
        </div>
      </div>
      )}

      <div
        data-lighting-readout=""
        className={`flex items-center gap-1.5 border-b border-zinc-800/80 bg-zinc-950 px-3 py-1 text-[10px] font-semibold ${
          hasHighSpill ? "text-sky-100" : "text-zinc-300"
        }`}
      >
        <Lightbulb
          className={`w-3 h-3 shrink-0 ${hasHighSpill ? "text-sky-300" : "text-amber-400"}`}
        />
        <span className="truncate">{rigHudSummary}</span>
      </div>

      {/* Interactive 3D Stage Canvas. touch-action is only here so the page still scrolls. */}
      <div
        data-stage-canvas=""
        className={
          stageExpanded
            ? "relative min-h-0 w-full flex-1 bg-zinc-950"
            : "relative w-full min-h-[58vh] bg-zinc-950 md:aspect-[100/65] md:min-h-[320px] md:h-auto h-[58vh]"
        }
        style={{
          touchAction: "none",
          cursor: effectiveDrag
            ? effectiveDrag.kind === "actor-rotate"
              ? "ew-resize"
              : "grabbing"
            : undefined,
        }}
      >
        <button
          type="button"
          onClick={() => setStageExpanded((expanded) => !expanded)}
          aria-label={stageExpanded ? "Exit Fullscreen" : "Expand Stage"}
          title={stageExpanded ? "Exit Fullscreen" : "Expand Stage"}
          className="absolute top-2 right-2 z-30 inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700 bg-zinc-950/90 text-zinc-100 shadow-lg backdrop-blur-sm touch-manipulation"
        >
          {stageExpanded ? (
            <Minimize2 className="w-4 h-4" />
          ) : (
            <Maximize2 className="w-4 h-4" />
          )}
        </button>

        {/* Active POV Status Pill & Quick Exit */}
        {isPovActive && (
          <div className="absolute top-2.5 left-3 z-20 flex max-w-[calc(100%-3.5rem)] items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border shadow-lg backdrop-blur-sm ${
                povResolution.isActorOffstageFallback
                  ? "bg-amber-950/90 border-amber-500/50 text-amber-100"
                  : "bg-emerald-950/90 border-emerald-500/50 text-emerald-100"
              }`}
            >
              <Eye className="w-3 h-3 shrink-0" />
              <span>
                POV: {povResolution.label}
                {povResolution.eyeHeightMeters !== null &&
                povResolution.activeActorId !== null
                  ? ` · Eye ${formatEyeHeightFeetInches(povResolution.eyeHeightMeters)}`
                  : ""}
              </span>
            </span>
            <button
              type="button"
              onClick={handleExitPov}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold bg-zinc-950/90 hover:bg-zinc-800 text-zinc-200 border border-zinc-700/90 shadow-lg backdrop-blur-sm transition"
              title="Exit POV mode and restore orbit camera (Esc)"
            >
              <X className="w-3 h-3" />
              Exit POV
            </button>
          </div>
        )}

        {isPovActive && !stageExpanded ? (
          <div className="pointer-events-none hidden sm:block absolute bottom-2.5 left-3 z-20 px-2 py-0.5 rounded-md bg-zinc-950/75 border border-emerald-800/70 text-[10px] text-emerald-200/90 backdrop-blur-sm">
            POV sightline active · Switch actors/seats above or press Esc to return to Director Orbit
          </div>
        ) : isEditable && !stageExpanded ? (
          <div className="pointer-events-none hidden md:block absolute bottom-2.5 left-3 z-20 px-2 py-0.5 rounded-md bg-zinc-950/75 border border-zinc-800/80 text-[10px] text-zinc-400 backdrop-blur-sm">
            {showLightBeams
              ? "Drag floor focus pucks to aim lights · Drag actors/pieces · Shift+Drag or ring to rotate"
              : "Drag actors or set pieces to stage · Use ring or Shift+Drag on actor to rotate"}
          </div>
        ) : null}

        {stageExpanded && onTogglePlayPause && !contextLost && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center gap-1.5">
            {activeBeatLabel && (
              <div className="max-w-[80%] truncate rounded-full border border-zinc-700/80 bg-zinc-950/85 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-100 shadow-lg backdrop-blur-md">
                {activeBeatLabel}
              </div>
            )}
            <button
              type="button"
              onClick={onTogglePlayPause}
              aria-label={isPlaying ? "Pause" : "Play"}
              title={isPlaying ? "Pause" : "Play"}
              className={`pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full shadow-lg touch-manipulation ${
                isPlaying
                  ? "bg-amber-400 text-zinc-950"
                  : "bg-emerald-500 text-zinc-950"
              }`}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
            </button>
          </div>
        )}

        {/* Prominent On-Stage Playback Overlay (Mobile-First & First-Time-User Friendly) */}
        {!stageExpanded && onTogglePlayPause && !contextLost && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 max-w-[94%] pointer-events-none">
            {activeBeatLabel && (
              <div className="px-3 py-0.5 rounded-full bg-zinc-950/85 border border-zinc-700/80 text-[11px] font-semibold text-zinc-100 shadow-lg backdrop-blur-md truncate max-w-[88vw] sm:max-w-md">
                {activeBeatLabel}
              </div>
            )}
            <div className="pointer-events-auto inline-flex items-center gap-1.5 p-1 rounded-full bg-zinc-950/90 border border-zinc-700/90 shadow-2xl backdrop-blur-md">
              {onRestart && (
                <button
                  type="button"
                  onClick={onRestart}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700/80 transition touch-manipulation"
                  title="Restart from Measure 1"
                  aria-label="Restart from Measure 1"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onTogglePlayPause}
                className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-sm font-bold shadow-lg transition active:scale-[0.98] touch-manipulation ${
                  isPlaying
                    ? "bg-amber-400 hover:bg-amber-300 text-zinc-950"
                    : "bg-emerald-500 hover:bg-emerald-400 text-zinc-950"
                }`}
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>{hasSyncedMusic ? "Play Dance & Music" : "Play Stage"}</span>
                  </>
                )}
              </button>

              {isPlaying && (
                <div
                  className="hidden xs:inline-flex sm:inline-flex items-center gap-1 px-2"
                  aria-label={`Beat ${activeBeatCount} of 4`}
                >
                  {([1, 2, 3, 4] as const).map((n) => (
                    <span
                      key={n}
                      className={`w-2 h-2 rounded-full transition-transform ${
                        activeBeatCount === n
                          ? "bg-emerald-400 scale-125"
                          : "bg-zinc-600"
                      }`}
                    />
                  ))}
                </div>
              )}

              {onToggleMute && (
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`inline-flex items-center justify-center w-9 h-9 rounded-full border transition touch-manipulation ${
                    isMuted
                      ? "bg-rose-950/80 border-rose-500/60 text-rose-200 hover:bg-rose-900"
                      : "bg-zinc-900 border-zinc-700/80 text-zinc-200 hover:bg-zinc-800"
                  }`}
                  title={isMuted ? "Unmute Music" : "Mute Music"}
                  aria-label={isMuted ? "Unmute Music" : "Mute Music"}
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}
            </div>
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
          shadows="percentage"
          style={{ display: "block", touchAction: "none" }}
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
            fov: activePose.fov,
            near: 0.1,
            far: 160,
          }}
        >
          <StageCanvasResize layoutKey={stageExpanded ? "expanded" : "docked"} />
          <CameraLabelProximity onChange={setCameraIsClose} />
          <StageDemandInvalidator
            isPlaying={isPlaying}
            isScrubbing={isScrubbing}
            choreoIsPlaying={choreoIsPlaying}
            actors={safeActors}
            setPieces={safeSetPieces}
            lightingZones={safeLightingZones}
            fixtureOverrides={safeFixtureOverrides}
            showLightBeams={showLightBeams}
            showFiveFootGrid={showFiveFootGrid}
            selectedActorId={selectedActorId}
            selectedPieceId={selectedPieceId}
            stageArchitecture={safeArch}
            isPovActive={isPovActive}
            povTargetKey={povTargetKey}
            showTrafficHeatmap={showTrafficHeatmap}
            trafficAnalysis={trafficAnalysis}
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
            orbitEnabled={orbitEnabled}
            isPovActive={isPovActive}
            followLive={isPlaying || isScrubbing}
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

          <TrafficHeatmapAndCollisions3D
            arch={safeArch}
            showTrafficHeatmap={showTrafficHeatmap}
            trafficAnalysis={trafficAnalysis}
            activeBeatIndex={activeBeatIndex}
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

          {safeActors
            .filter((actor) => actor.personId !== povResolution.activeActorId)
            .map((actor) => (
              <ActorMannequin3D
                key={actor.personId}
                actor={actor}
                arch={safeArch}
                isSelected={selectedActorId === actor.personId}
                isGroupSelected={selectedActorIdSet.has(actor.personId)}
                canEdit={isEditable}
                isDragging={
                  effectiveDrag?.kind === "actor-move" &&
                  effectiveDrag.personId === actor.personId
                }
                isRotating={
                  effectiveDrag?.kind === "actor-rotate" &&
                  effectiveDrag.personId === actor.personId
                }
                choreoBeatRef={choreoBeatRef}
                choreoIsPlaying={choreoIsPlaying}
                showActorNames={showActorNames}
                cameraIsClose={cameraIsClose}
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
