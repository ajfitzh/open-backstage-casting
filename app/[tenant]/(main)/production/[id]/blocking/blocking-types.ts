import type {
  BlockingBeat,
  BlockingSetPiece,
  BlockingStageConfig,
  FixtureCapability,
  FixtureCueOverride,
  FixtureEffectConfig,
  FixtureEffectType,
  FixtureType,
  SceneBlockingData,
  ScriptBlockingToken,
  ScriptLineBlockingState,
  ScriptLineType,
  StageZoneKey,
  VenueLightFixture,
  VenueLightingRig,
} from "@/db/schema/operations";
import type { VenueStageProfile } from "@/db/schema/productions";
import type {
  BlockingCastMember,
  BlockingSceneItem,
  BlockingVenueInfo,
} from "@/app/lib/db/blocking-repo";
import type {
  ActiveMicEntry,
  ExportableScene,
  LightingWashPreset,
} from "@/app/lib/blocking-export";
import type {
  ResolvedBlockingAtLine,
  SceneScriptLineDto,
} from "@/app/lib/blocking-script";
import type { ShowCallerBootstrapDto } from "@/app/lib/show-week-types";
import type { TrafficFlowAnalysis } from "@/app/lib/traffic-flow";

export type {
  ActiveMicEntry,
  BlockingBeat,
  BlockingCastMember,
  BlockingSceneItem,
  BlockingSetPiece,
  BlockingStageConfig,
  BlockingVenueInfo,
  ExportableScene,
  FixtureCapability,
  FixtureCueOverride,
  FixtureEffectConfig,
  FixtureEffectType,
  FixtureType,
  LightingWashPreset,
  ResolvedBlockingAtLine,
  SceneBlockingData,
  SceneScriptLineDto,
  ScriptBlockingToken,
  ScriptLineBlockingState,
  ScriptLineType,
  ShowCallerBootstrapDto,
  StageZoneKey,
  VenueLightFixture,
  VenueLightingRig,
  VenueStageProfile,
};

import type {
  ChoreoDirection,
  ChoreoMoveId,
  ChoreoRippleOffset,
  StepTouchTuningConfig,
} from "@/app/lib/choreo-motion-helpers";

/**
 * Persisted stage coordinates stored in scene blocking beats and script keyframes.
 * Values span 0..100 across stage width (x) and upstage-to-downstage depth (y).
 */
export interface StagePercentPosition {
  x: number;
  y: number;
  facingDeg?: number;
  choreoMove?: ChoreoMoveId;
  choreoDirection?: ChoreoDirection;
  choreoRippleOffset?: ChoreoRippleOffset;
}

export type StagePositionsMap = Record<string, StagePercentPosition>;

/**
 * Renderer-agnostic normalized stage coordinates on the horizontal stage plane.
 * - x: 0.0 (stage left / viewer left edge) to 1.0 (stage right / viewer right edge)
 * - z: 0.0 (upstage / back wall) to 1.0 (downstage / plaster line)
 */
export interface NormalizedStageCoord {
  x: number;
  z: number;
}

export type NormalizedPositionsMap = Record<string, NormalizedStageCoord>;

/**
 * Physical stage coordinates in feet relative to the center-stage plaster line.
 * - xFt: negative toward viewer-left, 0 at center stage, positive toward viewer-right
 * - zFt: -depthFt at upstage wall, 0 at downstage plaster line
 */
export interface StageFeetCoord {
  xFt: number;
  zFt: number;
}

/**
 * Physical stage coordinates in meters relative to the center-stage plaster line.
 * - xMeters: negative toward viewer-left, 0 at center stage, positive toward viewer-right
 * - zMeters: -depthMeters at upstage wall, 0 at downstage plaster line
 */
export interface StageMetersCoord {
  xMeters: number;
  zMeters: number;
}

/** Real-world stage dimensions in meters derived from BlockingStageConfig. */
export interface StageDimensionsMeters {
  widthMeters: number;
  depthMeters: number;
}

export type ActorBuildType = "slim" | "average" | "broad";

/** Real-world actor silhouette dimensions in meters shared by 2D and 3D renderers. */
export interface ActorPhysicalDimensions {
  heightMeters: number;
  shoulderWidthMeters: number;
  depthMeters: number;
}

export interface HeightFallbackContext {
  ageYears?: number | null;
  dateOfBirth?: string | null;
  grade?: string | null;
  referenceDate?: Date;
}

export interface ActorPhysicalInput extends HeightFallbackContext {
  heightInches?: number | string | null;
  buildType?: ActorBuildType | null;
  tShirtSize?: string | null;
  chestInches?: number | null;
  waistInches?: number | null;
}

/** Minimal beat-like input accepted by interpolateBlockingFrame. */
export interface BlockingFrameLike {
  positions: StagePositionsMap;
  lightingZones?: Partial<Record<StageZoneKey, string>>;
}

export interface InterpolatedActorPose {
  position: NormalizedStageCoord;
  facingDeg: number;
  opacity: number;
}

export interface InterpolatedBlockingFrame {
  progress: number;
  positions: StagePositionsMap;
  normalizedPositions: NormalizedPositionsMap;
  facingAngles: Record<string, number>;
  actors: Record<string, InterpolatedActorPose>;
  lightingZones: Partial<Record<StageZoneKey, string>>;
}

/** Coordinates in the 2D SVG viewBox coordinate space. */
export interface SvgPoint {
  sx: number;
  sy: number;
}

export interface MotionArrowSvgGeometry {
  fromSvg: SvgPoint;
  endSvg: SvgPoint;
}

/** True-scale top-down actor footprint geometry in 2D SVG viewBox units. */
export interface ActorFootprintSvg {
  shoulderRx: number;
  depthRy: number;
  headR: number;
  noseTipY: number;
  selectionRx: number;
  selectionRy: number;
}

export interface ArchitecturalGridLine {
  feetFromOrigin: number;
  label: string;
  svgCoord: number;
}

export interface ArchitecturalGridGeometry {
  centerLineSvgX: number;
  plasterLineSvgY: number;
  verticalLines: ArchitecturalGridLine[];
  horizontalLines: ArchitecturalGridLine[];
}

/**
 * Renderer-agnostic set piece representation using normalized (x, z) coordinates
 * and normalized (w, d) footprint dimensions in [0.0, 1.0].
 */
export interface NormalizedSetPiece {
  id: string;
  label: string;
  shape: BlockingSetPiece["shape"];
  x: number;
  z: number;
  w: number;
  d: number;
  rotation: number;
  color: string;
  heightFt?: number;
  visibility?: BlockingSetPiece["visibility"];
  attachedToId?: string;
}

export type MovementPaceTier = "stationary" | "normal" | "brisk" | "sprint";

export type PlaybackSpeed = 0.5 | 1 | 2;

export type PlaybackPacingMode = "auto" | "manual";

export interface ResolvedBeatDuration {
  durationSec: number;
  isEstimated: boolean;
}

export interface BeatTimingInfo {
  beatId: string;
  beatIndex: number;
  label: string;
  durationSec: number;
  isEstimated: boolean;
  startTimeSec: number;
  endTimeSec: number;
}

export interface SceneTimeline {
  beats: BeatTimingInfo[];
  totalDurationSec: number;
}

export interface TimelineSample {
  beatIndex: number;
  nextBeatIndex: number;
  progress: number;
  clampedTimeSec: number;
}

export interface ActorMovementMetric {
  personId: string;
  actorName: string;
  fromBeatIndex: number;
  beatIndex: number;
  distanceFt: number;
  durationSec: number;
  speedFtPerSec: number;
  paceTier: MovementPaceTier;
  warning: string | null;
}

export interface SceneMovementAnalysis {
  timeline: SceneTimeline;
  /** Keyed by fromBeatIndex -> personId -> metric (active during transition i -> i+1). */
  outgoingByBeat: Record<number, Record<string, ActorMovementMetric>>;
  /** Keyed by beatIndex (i+1) -> personId -> metric (incoming motion arrow into beat i+1). */
  incomingByBeat: Record<number, Record<string, ActorMovementMetric>>;
  /** All sprint (> 7.5 ft/s) warnings across the scene, sorted by beat order. */
  warnings: ActorMovementMetric[];
  /** All brisk (4.8..7.5 ft/s) crosses across the scene. */
  briskMetrics: ActorMovementMetric[];
}

/**
 * Renderer-agnostic actor marker placed on the stage using normalized (x, z) coordinates
 * and real-world physical silhouette metadata derived from the people table.
 */
export interface StageActorMarker {
  personId: string;
  name: string;
  roleName: string;
  initials: string;
  shortLabel: string;
  color: string;
  micChannel?: number;
  position: NormalizedStageCoord;
  previousPosition: NormalizedStageCoord | null;
  facingDeg: number;
  opacity: number;
  isSelected: boolean;
  isHighlighted: boolean;
  heightInches: number;
  buildType: ActorBuildType;
  dimensions: ActorPhysicalDimensions;
  movement?: ActorMovementMetric | null;
  choreoMove?: ChoreoMoveId;
  choreoDirection?: ChoreoDirection;
  choreoRippleOffset?: ChoreoRippleOffset;
  stepTouchTuning?: Partial<StepTouchTuningConfig>;
  forceWalkCyclePreview?: boolean;
  isGroupSelected?: boolean;
}

export type StageDragState =
  | { kind: "actor"; personId: string; offsetX: number; offsetZ: number }
  | { kind: "piece"; pieceId: string; offsetX: number; offsetZ: number }
  | null;

export interface PiecePreset {
  key: string;
  label: string;
  defaultName: string;
  shape: BlockingSetPiece["shape"];
  w: number;
  h: number;
  color: string;
}

export interface SaveToastState {
  type: "success" | "error";
  text: string;
}

export type MobileBlockingView = "stage" | "script";
export type SidePanelTab = "cast" | "notes";
export type AiModalTab = "prompt" | "json";
export type CopiedKey = "prompt" | "json" | null;

export interface ScriptLineDraftInput {
  lineType: ScriptLineType;
  characterName: string | null;
  lineText: string;
}

export interface ExportAudioFileEntry {
  sceneName: string;
  cueNum: string;
  filename: string;
  url: string;
}

export interface BlockingExportStats {
  totalScenes: number;
  totalBeats: number;
  totalSoundCues: number;
  assignedMics: number;
  audioFiles: ExportAudioFileEntry[];
}

export interface PresignedUploadResponse {
  uploadUrl?: string;
  publicUrl?: string;
  contentType?: string;
  error?: string;
}

export interface ShowMusicalCueOption {
  assetId: string;
  title: string;
  defaultBpm: number;
  originalKey?: string;
  sceneId: string;
  sceneTitle: string;
  inlineXml?: string;
}

export interface BlockingBoardClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  showSlug?: string;
  showMusicalCues?: ShowMusicalCueOption[];
  venue?: BlockingVenueInfo | null;
  initialScenes: BlockingSceneItem[];
  cast: BlockingCastMember[];
  canEdit: boolean;
  canSaveVenueDefaults?: boolean;
  highlightedPersonIds: number[];
  blockingFocusBanner?: { tone: "warning" | "info"; message: string } | null;
  focusedStudentName?: string | null;
  showCallerData?: ShowCallerBootstrapDto | null;
  initialSceneId?: number | null;
  initialViewMode?: StageViewMode;
  initialBeatIndex?: number;
  initialActiveLineIndex?: number;
  initialPlayheadSec?: number;
}

export type StageViewMode = "2d" | "3d";

export type CameraPresetId =
  | "house-center"
  | "balcony"
  | "directors-table"
  | "stage-left-wing"
  | "top-down";

export interface StageDimensionPreset {
  id: string;
  label: string;
  widthFt: number;
  depthFt: number;
  apronDepthFt: number;
  wingWidthFt: number;
  prosceniumHeightFt: number;
  deckElevationFt: number;
  defaultLightingRigId: string;
}

export interface StageArchitectureMeters extends StageDimensionsMeters {
  apronDepthMeters: number;
  wingWidthMeters: number;
  prosceniumHeightMeters: number;
  deckElevationMeters: number;
}

export interface BlockingStage2DProps {
  stageConfig: BlockingStageConfig;
  stageDimensionsMeters: StageDimensionsMeters;
  showFiveFootGrid?: boolean;
  showTrafficHeatmap?: boolean;
  trafficAnalysis?: TrafficFlowAnalysis | null;
  activeBeatIndex?: number;
  isScrubbing?: boolean;
  lightingZones?: Partial<Record<StageZoneKey, string>>;
  setPieces: NormalizedSetPiece[];
  actors: StageActorMarker[];
  selectedPieceId: string | null;
  canEdit: boolean;
  isPlaying: boolean;
  onSelectActor: (personId: string) => void;
  onSelectPiece: (pieceId: string) => void;
  onClearSelection: () => void;
  onMoveActor: (personId: string, coord: NormalizedStageCoord) => void;
  onMovePiece: (pieceId: string, coord: NormalizedStageCoord) => void;
  onActorDragEnd?: (personId: string) => void;
  onPieceDragEnd?: (pieceId: string) => void;
  onDropActor: (personId: string, coord: NormalizedStageCoord) => void;
}

export interface TheatricalSpotFixture {
  zoneKey: StageZoneKey;
  color: string;
  luminance: number;
  castShadow: boolean;
  fixturePosition: [number, number, number];
  targetPosition: [number, number, number];
  throwDistance: number;
  angle: number;
  intensity: number;
  beamRadius: number;
  poolRadius: number;
  rigPositionLabel: "FOH" | "1st Electric";
}

export interface ResolvedVenueLightFixture {
  id: string;
  label: string;
  type: FixtureType;
  dmxChannel?: number;
  color: string;
  luminance: number;
  castShadow: boolean;
  isAimable: boolean;
  fixturePosition: [number, number, number];
  targetPosition: [number, number, number];
  targetNormalized: NormalizedStageCoord;
  throwDistance: number;
  angle: number;
  penumbra: number;
  intensity: number;
  beamRadius: number;
  effect?: FixtureEffectConfig;
}

export interface FixtureEffectFrameSample {
  intensityMultiplier: number;
  secondaryColorMix: number;
}

export type VenueRigValidationResult =
  | { ok: true; rig: VenueLightingRig }
  | { ok: false; error: string };

export interface CycloramaWashPalette {
  hasActive: boolean;
  isBlackout: boolean;
  leftColor: string;
  centerColor: string;
  rightColor: string;
  zenithColor: string;
  baseEmissiveColor: string;
  stripIntensity: number;
}

export interface BlockingStage3DProps {
  stageConfig: BlockingStageConfig;
  stageArchitecture: StageArchitectureMeters;
  stagePresetLabel?: string;
  showFiveFootGrid?: boolean;
  showTrafficHeatmap?: boolean;
  trafficAnalysis?: TrafficFlowAnalysis | null;
  activeBeatIndex?: number;
  lightingZones?: Partial<Record<StageZoneKey, string>>;
  venueRig?: VenueLightingRig;
  fixtureOverrides?: FixtureCueOverride[];
  setPieces: NormalizedSetPiece[];
  actors: StageActorMarker[];
  selectedActorId: string | null;
  selectedPieceId: string | null;
  canEdit?: boolean;
  isPlaying?: boolean;
  isScrubbing?: boolean;
  choreoBeatRef?: { current: number };
  choreoIsPlaying?: boolean;
  choreoBpm?: number;
  selectedActorIds?: string[];
  onSelectActor: (personId: string) => void;
  onSelectPiece: (pieceId: string) => void;
  onClearSelection: () => void;
  onMoveActor?: (personId: string, coord: NormalizedStageCoord) => void;
  onRotateActor?: (personId: string, facingDeg: number) => void;
  onMovePiece?: (pieceId: string, coord: NormalizedStageCoord) => void;
  onMoveFixtureFocus?: (fixtureId: string, coord: NormalizedStageCoord) => void;
  onActorDragEnd?: (personId: string) => void;
  onActorRotateEnd?: (personId: string) => void;
  onPieceDragEnd?: (pieceId: string) => void;
  onFixtureFocusDragEnd?: (fixtureId: string) => void;
  onSwitchTo2D?: () => void;
  onTogglePlayPause?: () => void;
  onRestart?: () => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  activeBeatLabel?: string;
  activeBeatCount?: 1 | 2 | 3 | 4;
  hasSyncedMusic?: boolean;
}

export interface BlockingTeleprompterPanelProps {
  beats: readonly BlockingBeat[];
  timeline: SceneTimeline;
  activeBeatIndex: number;
  beatProgress: number;
  playheadSec: number;
  movementMetrics: SceneMovementAnalysis;
  pacingMode: PlaybackPacingMode;
  isPlaying: boolean;
  isHoldingCue: boolean;
  onJumpToBeat: (beatIndex: number) => void;
  onAdvanceManualCue?: () => void;
  onClose?: () => void;
}

