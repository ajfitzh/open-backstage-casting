export interface TrafficStageDimensionsMeters {
  widthMeters: number;
  depthMeters: number;
}

export interface TrafficBeatInput {
  id: string;
  label?: string;
  durationSec?: number | null;
  positions: Record<string, { x: number; y: number; facingDeg?: number }>;
}

export interface NormalizedTrafficPoint {
  x: number;
  z: number;
}

export interface TrafficMovementSegment {
  personId: string;
  actorName: string;
  fromBeatIndex: number;
  toBeatIndex: number;
  from: NormalizedTrafficPoint;
  to: NormalizedTrafficPoint;
  distanceMeters: number;
  durationSec: number;
  isStationary: boolean;
}

export interface HeatmapCell {
  col: number;
  row: number;
  centerX: number;
  centerZ: number;
  rawDensity: number;
  intensity: number;
  uniqueActorCount: number;
  isBottleneck: boolean;
}

export type TrafficCollisionKind = "path-intersection" | "proximity";
export type TrafficCollisionSeverity = "critical" | "warning";

export interface TrafficCollisionWarning {
  id: string;
  kind: TrafficCollisionKind;
  severity: TrafficCollisionSeverity;
  fromBeatIndex: number;
  toBeatIndex: number;
  beatLabel: string;
  actorAId: string;
  actorAName: string;
  actorBId: string;
  actorBName: string;
  point: NormalizedTrafficPoint;
  timeT: number;
  minDistanceMeters: number;
  timeGapSec: number;
}

export interface TrafficBottleneckZone {
  col: number;
  row: number;
  centerX: number;
  centerZ: number;
  intensity: number;
  uniqueActorCount: number;
  zoneLabel: string;
}

export interface TrafficFlowOptions {
  gridCols?: number;
  gridRows?: number;
  collisionDistanceMeters?: number;
  criticalDistanceMeters?: number;
  intersectionTimeWindowSec?: number;
  bottleneckIntensityThreshold?: number;
  bottleneckMinActors?: number;
  samplesPerSegment?: number;
  actorNames?: Readonly<Record<string, string>>;
}

export interface TrafficFlowAnalysis {
  gridCols: number;
  gridRows: number;
  segments: TrafficMovementSegment[];
  cells: HeatmapCell[];
  maxRawDensity: number;
  collisions: TrafficCollisionWarning[];
  collisionsByBeatIndex: Record<number, TrafficCollisionWarning[]>;
  bottlenecks: TrafficBottleneckZone[];
}

export interface SegmentIntersectionResult {
  point: NormalizedTrafficPoint;
  tA: number;
  tB: number;
}

export interface ClosestApproachResult {
  timeT: number;
  minDistanceMeters: number;
  midpoint: NormalizedTrafficPoint;
}

export const DEFAULT_HEATMAP_COLS = 12;
export const DEFAULT_HEATMAP_ROWS = 8;
export const DEFAULT_COLLISION_DISTANCE_METERS = 0.85;
export const DEFAULT_CRITICAL_DISTANCE_METERS = 0.45;
export const DEFAULT_INTERSECTION_WINDOW_SEC = 0.75;
export const DEFAULT_BOTTLENECK_INTENSITY = 0.72;
export const DEFAULT_BOTTLENECK_MIN_ACTORS = 2;
export const DEFAULT_SAMPLES_PER_SEGMENT = 16;
const DEFAULT_TRANSITION_DURATION_SEC = 4.0;
const STATIONARY_THRESHOLD_METERS = 0.08;

const STAGE_ZONE_MATRIX: readonly (readonly string[])[] = [
  ["USL", "USC", "USR"],
  ["CSL", "CS", "CSR"],
  ["DSL", "DSC", "DSR"],
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function roundThousandth(val: number): number {
  const rounded = Math.round(val * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function sanitizeStageDims(
  dims: TrafficStageDimensionsMeters
): TrafficStageDimensionsMeters {
  return {
    widthMeters:
      Number.isFinite(dims.widthMeters) && dims.widthMeters > 0
        ? dims.widthMeters
        : 10.973,
    depthMeters:
      Number.isFinite(dims.depthMeters) && dims.depthMeters > 0
        ? dims.depthMeters
        : 7.315,
  };
}

function percentToNormPoint(pos: { x: number; y: number }): NormalizedTrafficPoint {
  return {
    x: roundThousandth(clamp(Number.isFinite(pos.x) ? pos.x : 50, 0, 100) / 100),
    z: roundThousandth(clamp(Number.isFinite(pos.y) ? pos.y : 50, 0, 100) / 100),
  };
}

export function resolveStageZoneLabel(point: NormalizedTrafficPoint): string {
  const col = clamp(Math.floor(clamp(point.x, 0, 0.9999) * 3), 0, 2);
  const row = clamp(Math.floor(clamp(point.z, 0, 0.9999) * 3), 0, 2);
  return STAGE_ZONE_MATRIX[row][col];
}

/**
 * Extracts actor movement segments across consecutive beats (skipping offstage entrances/exits).
 */
export function extractActorMovementSegments(
  beats: readonly TrafficBeatInput[],
  stageDims: TrafficStageDimensionsMeters,
  actorNames: Readonly<Record<string, string>> = {}
): TrafficMovementSegment[] {
  if (beats.length < 2) return [];
  const dims = sanitizeStageDims(stageDims);
  const segments: TrafficMovementSegment[] = [];

  for (let i = 0; i < beats.length - 1; i += 1) {
    const prevBeat = beats[i];
    const nextBeat = beats[i + 1];
    const prevPositions = prevBeat?.positions ?? {};
    const nextPositions = nextBeat?.positions ?? {};
    const durationSec =
      typeof prevBeat.durationSec === "number" &&
      Number.isFinite(prevBeat.durationSec) &&
      prevBeat.durationSec > 0
        ? prevBeat.durationSec
        : DEFAULT_TRANSITION_DURATION_SEC;

    for (const [personId, prevPos] of Object.entries(prevPositions)) {
      const nextPos = nextPositions[personId];
      if (!prevPos || !nextPos) continue;

      const from = percentToNormPoint(prevPos);
      const to = percentToNormPoint(nextPos);
      const dxM = (to.x - from.x) * dims.widthMeters;
      const dzM = (to.z - from.z) * dims.depthMeters;
      const distanceMeters = roundThousandth(Math.hypot(dxM, dzM));

      segments.push({
        personId,
        actorName: actorNames[personId] || `Actor #${personId}`,
        fromBeatIndex: i,
        toBeatIndex: i + 1,
        from,
        to,
        distanceMeters,
        durationSec,
        isStationary: distanceMeters < STATIONARY_THRESHOLD_METERS,
      });
    }
  }

  return segments;
}

/**
 * Computes exact 2D intersection between line segments a0->a1 and b0->b1 in normalized stage space.
 */
export function computeSegmentIntersection2D(
  a0: NormalizedTrafficPoint,
  a1: NormalizedTrafficPoint,
  b0: NormalizedTrafficPoint,
  b1: NormalizedTrafficPoint
): SegmentIntersectionResult | null {
  const dax = a1.x - a0.x;
  const daz = a1.z - a0.z;
  const dbx = b1.x - b0.x;
  const dbz = b1.z - b0.z;

  const denom = dax * dbz - daz * dbx;
  if (Math.abs(denom) < 1e-9) return null;

  const qpx = b0.x - a0.x;
  const qpz = b0.z - a0.z;

  const tA = (qpx * dbz - qpz * dbx) / denom;
  const tB = (qpx * daz - qpz * dax) / denom;

  if (tA < 0 || tA > 1 || tB < 0 || tB > 1) return null;

  return {
    point: {
      x: roundThousandth(a0.x + tA * dax),
      z: roundThousandth(a0.z + tA * daz),
    },
    tA: roundThousandth(tA),
    tB: roundThousandth(tB),
  };
}

/**
 * Analytically computes the closest physical approach (in meters) between two actors
 * moving linearly across the same transition t in [0, 1].
 */
export function computeClosestApproachBetweenMovingActors(
  segA: Pick<TrafficMovementSegment, "from" | "to">,
  segB: Pick<TrafficMovementSegment, "from" | "to">,
  stageDims: TrafficStageDimensionsMeters
): ClosestApproachResult {
  const dims = sanitizeStageDims(stageDims);

  const a0x = segA.from.x * dims.widthMeters;
  const a0z = segA.from.z * dims.depthMeters;
  const dAx = (segA.to.x - segA.from.x) * dims.widthMeters;
  const dAz = (segA.to.z - segA.from.z) * dims.depthMeters;

  const b0x = segB.from.x * dims.widthMeters;
  const b0z = segB.from.z * dims.depthMeters;
  const dBx = (segB.to.x - segB.from.x) * dims.widthMeters;
  const dBz = (segB.to.z - segB.from.z) * dims.depthMeters;

  const p0x = a0x - b0x;
  const p0z = a0z - b0z;
  const vx = dAx - dBx;
  const vz = dAz - dBz;
  const vDotV = vx * vx + vz * vz;

  const t = vDotV > 1e-9 ? clamp(-(p0x * vx + p0z * vz) / vDotV, 0, 1) : 0;

  const sepX = p0x + t * vx;
  const sepZ = p0z + t * vz;
  const minDistanceMeters = roundThousandth(Math.hypot(sepX, sepZ));

  const axNorm = segA.from.x + t * (segA.to.x - segA.from.x);
  const azNorm = segA.from.z + t * (segA.to.z - segA.from.z);
  const bxNorm = segB.from.x + t * (segB.to.x - segB.from.x);
  const bzNorm = segB.from.z + t * (segB.to.z - segB.from.z);

  return {
    timeT: roundThousandth(t),
    minDistanceMeters,
    midpoint: {
      x: roundThousandth((axNorm + bxNorm) / 2),
      z: roundThousandth((azNorm + bzNorm) / 2),
    },
  };
}

/**
 * Maps a normalized heat intensity [0, 1] to a consistent hex color shared by 2D SVG and 3D WebGL overlays.
 */
export function heatmapIntensityToColor(intensity: number): string {
  const t = clamp(Number.isFinite(intensity) ? intensity : 0, 0, 1);
  if (t >= 0.8) return "#ef4444"; // red-500 (bottleneck hot spot)
  if (t >= 0.55) return "#f97316"; // orange-500
  if (t >= 0.3) return "#f59e0b"; // amber-500
  return "#38bdf8"; // sky-400 (light traffic)
}

/**
 * Runs full traffic-flow heatmap aggregation, collision detection, and bottleneck flagging for a scene.
 */
export function analyzeTrafficFlow(
  beats: readonly TrafficBeatInput[],
  stageDims: TrafficStageDimensionsMeters,
  options: TrafficFlowOptions = {}
): TrafficFlowAnalysis {
  const dims = sanitizeStageDims(stageDims);
  const gridCols = clamp(
    Math.trunc(options.gridCols ?? DEFAULT_HEATMAP_COLS),
    3,
    36
  );
  const gridRows = clamp(
    Math.trunc(options.gridRows ?? DEFAULT_HEATMAP_ROWS),
    3,
    24
  );
  const collisionDistanceMeters =
    Number.isFinite(options.collisionDistanceMeters) &&
    (options.collisionDistanceMeters as number) > 0
      ? (options.collisionDistanceMeters as number)
      : DEFAULT_COLLISION_DISTANCE_METERS;
  const criticalDistanceMeters = Math.min(
    collisionDistanceMeters,
    Number.isFinite(options.criticalDistanceMeters) &&
      (options.criticalDistanceMeters as number) > 0
      ? (options.criticalDistanceMeters as number)
      : DEFAULT_CRITICAL_DISTANCE_METERS
  );
  const intersectionTimeWindowSec =
    Number.isFinite(options.intersectionTimeWindowSec) &&
    (options.intersectionTimeWindowSec as number) >= 0
      ? (options.intersectionTimeWindowSec as number)
      : DEFAULT_INTERSECTION_WINDOW_SEC;
  const bottleneckIntensityThreshold = clamp(
    options.bottleneckIntensityThreshold ?? DEFAULT_BOTTLENECK_INTENSITY,
    0.1,
    1
  );
  const bottleneckMinActors = Math.max(
    1,
    Math.trunc(options.bottleneckMinActors ?? DEFAULT_BOTTLENECK_MIN_ACTORS)
  );
  const samplesPerSegment = clamp(
    Math.trunc(options.samplesPerSegment ?? DEFAULT_SAMPLES_PER_SEGMENT),
    4,
    64
  );
  const actorNames = options.actorNames ?? {};

  const segments = extractActorMovementSegments(beats, dims, actorNames);

  // 1. Aggregate spatial density into heatmap grid
  const cellCounts = new Array<number>(gridCols * gridRows).fill(0);
  const cellActors: Array<Set<string>> = Array.from(
    { length: gridCols * gridRows },
    () => new Set<string>()
  );

  const recordSample = (point: NormalizedTrafficPoint, personId: string, weight: number) => {
    const col = clamp(Math.floor(clamp(point.x, 0, 0.9999) * gridCols), 0, gridCols - 1);
    const row = clamp(Math.floor(clamp(point.z, 0, 0.9999) * gridRows), 0, gridRows - 1);
    const idx = row * gridCols + col;
    cellCounts[idx] += weight;
    cellActors[idx].add(personId);
  };

  // Record beat dwelling positions (handles single-beat scenes & entrances/exits too)
  for (const beat of beats) {
    const positions = beat?.positions ?? {};
    for (const [personId, pos] of Object.entries(positions)) {
      if (!pos) continue;
      recordSample(percentToNormPoint(pos), personId, 1);
    }
  }

  // Record interpolated movement path samples for moving actors
  for (const seg of segments) {
    if (seg.isStationary) continue;
    const stepWeight = 1 / samplesPerSegment;
    for (let s = 1; s < samplesPerSegment; s += 1) {
      const t = s / samplesPerSegment;
      recordSample(
        {
          x: seg.from.x + (seg.to.x - seg.from.x) * t,
          z: seg.from.z + (seg.to.z - seg.from.z) * t,
        },
        seg.personId,
        stepWeight
      );
    }
  }

  const maxRawDensity = cellCounts.reduce((max, val) => Math.max(max, val), 0);
  const cells: HeatmapCell[] = [];
  const bottlenecks: TrafficBottleneckZone[] = [];

  for (let row = 0; row < gridRows; row += 1) {
    for (let col = 0; col < gridCols; col += 1) {
      const idx = row * gridCols + col;
      const rawDensity = roundThousandth(cellCounts[idx]);
      if (rawDensity <= 0) continue;
      const intensity =
        maxRawDensity > 0 ? roundThousandth(rawDensity / maxRawDensity) : 0;
      const uniqueActorCount = cellActors[idx].size;
      const centerX = roundThousandth((col + 0.5) / gridCols);
      const centerZ = roundThousandth((row + 0.5) / gridRows);
      const isBottleneck =
        intensity >= bottleneckIntensityThreshold &&
        uniqueActorCount >= bottleneckMinActors;

      cells.push({
        col,
        row,
        centerX,
        centerZ,
        rawDensity,
        intensity,
        uniqueActorCount,
        isBottleneck,
      });

      if (isBottleneck) {
        bottlenecks.push({
          col,
          row,
          centerX,
          centerZ,
          intensity,
          uniqueActorCount,
          zoneLabel: resolveStageZoneLabel({ x: centerX, z: centerZ }),
        });
      }
    }
  }

  bottlenecks.sort((a, b) => b.intensity - a.intensity || b.uniqueActorCount - a.uniqueActorCount);

  // 2. Detect simultaneous path intersections & proximity collisions per transition
  const collisions: TrafficCollisionWarning[] = [];
  const collisionsByBeatIndex: Record<number, TrafficCollisionWarning[]> = {};

  const segmentsByBeat = new Map<number, TrafficMovementSegment[]>();
  for (const seg of segments) {
    const list = segmentsByBeat.get(seg.fromBeatIndex) ?? [];
    list.push(seg);
    segmentsByBeat.set(seg.fromBeatIndex, list);
  }

  for (const [fromBeatIndex, beatSegments] of segmentsByBeat.entries()) {
    const beatLabel =
      beats[fromBeatIndex]?.label?.trim() || `Beat ${fromBeatIndex + 1}`;
    for (let aIdx = 0; aIdx < beatSegments.length; aIdx += 1) {
      for (let bIdx = aIdx + 1; bIdx < beatSegments.length; bIdx += 1) {
        const segA = beatSegments[aIdx];
        const segB = beatSegments[bIdx];

        const approach = computeClosestApproachBetweenMovingActors(segA, segB, dims);
        const intersection =
          !segA.isStationary && !segB.isStationary
            ? computeSegmentIntersection2D(segA.from, segA.to, segB.from, segB.to)
            : null;
        const intersectionTimeGapSec = intersection
          ? roundThousandth(Math.abs(intersection.tA - intersection.tB) * segA.durationSec)
          : Number.POSITIVE_INFINITY;

        // Skip stationary pairs unless they are directly overlapping (< critical distance)
        const bothStationary = segA.isStationary && segB.isStationary;
        const isProximityHit = bothStationary
          ? approach.minDistanceMeters <= criticalDistanceMeters
          : approach.minDistanceMeters <= collisionDistanceMeters;
        const isIntersectionHit =
          intersection !== null && intersectionTimeGapSec <= intersectionTimeWindowSec;

        if (!isProximityHit && !isIntersectionHit) continue;

        const kind: TrafficCollisionKind =
          intersection !== null && isIntersectionHit
            ? "path-intersection"
            : "proximity";
        const severity: TrafficCollisionSeverity =
          approach.minDistanceMeters <= criticalDistanceMeters
            ? "critical"
            : "warning";

        const warning: TrafficCollisionWarning = {
          id: `col-${fromBeatIndex}-${segA.personId}-${segB.personId}`,
          kind,
          severity,
          fromBeatIndex,
          toBeatIndex: segA.toBeatIndex,
          beatLabel,
          actorAId: segA.personId,
          actorAName: segA.actorName,
          actorBId: segB.personId,
          actorBName: segB.actorName,
          point: kind === "path-intersection" && intersection ? intersection.point : approach.midpoint,
          timeT: approach.timeT,
          minDistanceMeters: approach.minDistanceMeters,
          timeGapSec: Number.isFinite(intersectionTimeGapSec) ? intersectionTimeGapSec : 0,
        };

        collisions.push(warning);
        if (!collisionsByBeatIndex[fromBeatIndex]) {
          collisionsByBeatIndex[fromBeatIndex] = [];
        }
        collisionsByBeatIndex[fromBeatIndex].push(warning);
      }
    }
  }

  collisions.sort(
    (a, b) =>
      a.fromBeatIndex - b.fromBeatIndex ||
      a.minDistanceMeters - b.minDistanceMeters
  );

  return {
    gridCols,
    gridRows,
    segments,
    cells,
    maxRawDensity: roundThousandth(maxRawDensity),
    collisions,
    collisionsByBeatIndex,
    bottlenecks,
  };
}
