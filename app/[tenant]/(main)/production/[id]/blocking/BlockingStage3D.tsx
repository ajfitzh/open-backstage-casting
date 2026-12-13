"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Lightbulb, Maximize2, Minimize2 } from "lucide-react";
import type {
  BlockingStage3DProps,
  CameraPresetId,
} from "./blocking-types";
import {
  computeCycloramaPalette,
  formatRigHudSummary,
  resolveColorTempOrHex,
  resolveVenueRigFixtures,
  sanitizeSetPieceFor3D,
  sanitizeStageActorFor3D,
  sanitizeStageArchitectureMeters,
  sanitizeVenueLightingRigFor3D,
} from "./blocking-math";
import {
  type PovCameraTarget,
  parsePovTargetValue,
  resolvePovCameraPose,
  serializePovTargetValue,
} from "./pov-camera-math";
import {
  type ActiveDrag3D,
  type OrbitControlsInstance,
  BlockingStage3DErrorBoundary,
  CameraRig,
  StageDemandInvalidator,
  StageDragController3D,
} from "./StageControls3D";
import {
  ActorMannequin3D,
  SetPiece3D,
} from "./StageCastAndSet3D";
import { ProsceniumArchitecture } from "./components/ProsceniumArchitecture3D";
import { TrafficHeatmapAndCollisions3D } from "./components/TrafficHeatmap3D";
import {
  CameraLabelProximity,
  Stage3DSceneLights,
  StageCanvasResize,
} from "./components/Stage3DSceneLights";
import { Stage3DHudBar } from "./components/Stage3DHudBar";
import { Stage3DViewportOverlays } from "./components/Stage3DViewportOverlays";

export { BlockingStage3DErrorBoundary };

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
      <Stage3DHudBar
        stageExpanded={stageExpanded}
        isPovActive={isPovActive}
        cameraPreset={cameraPreset}
        onSelectCameraPreset={handleSelectCameraPreset}
        onTogglePov={handleTogglePov}
        serializedPovValue={serializedPovValue}
        onSelectPovTarget={handleSelectPovTarget}
        safeActors={safeActors}
        showActorNames={showActorNames}
        onToggleActorNames={() => setShowActorNames((prev) => !prev)}
        showLightBeams={showLightBeams}
        onToggleLightBeams={() => setShowLightBeams((prev) => !prev)}
        stagePresetLabel={stagePresetLabel}
        safeArch={safeArch}
      />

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

        <Stage3DViewportOverlays
          stageExpanded={stageExpanded}
          isPovActive={isPovActive}
          povResolution={povResolution}
          onExitPov={handleExitPov}
          isEditable={isEditable}
          showLightBeams={showLightBeams}
          contextLost={contextLost}
          onRestoreContext={() => setContextLost(false)}
          onSwitchTo2D={onSwitchTo2D}
          onTogglePlayPause={onTogglePlayPause}
          onRestart={onRestart}
          isPlaying={isPlaying}
          isMuted={isMuted}
          onToggleMute={onToggleMute}
          activeBeatLabel={activeBeatLabel}
          activeBeatCount={activeBeatCount}
          hasSyncedMusic={hasSyncedMusic}
        />

        {!contextLost && (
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

            <Stage3DSceneLights
              safeArch={safeArch}
              hasActiveLightingCues={hasActiveLightingCues}
              isExplicitBlackout={isExplicitBlackout}
              ambientFill={ambientFill}
              ambientColor={ambientColor}
              hasHighSpill={hasHighSpill}
            />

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
