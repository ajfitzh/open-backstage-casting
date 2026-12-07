import {
  DEFAULT_HEIGHT_INCHES,
  INCHES_TO_METERS,
  clamp,
  lerp,
  normalizeAngleDeg,
  normalizedToWorldMeters,
  roundToThousandth,
} from "./blocking-math.ts";
import type {
  CameraPresetId,
  NormalizedStageCoord,
  StageActorMarker,
  StageArchitectureMeters,
} from "./blocking-types";

export type Vec3Tuple = [number, number, number];

export interface PovCameraPose {
  position: Vec3Tuple;
  target: Vec3Tuple;
  fov: number;
}

export type PovSeatPresetId =
  | "front-row-center"
  | "house-center"
  | "house-left"
  | "house-right"
  | "balcony-center"
  | "tech-booth";

export interface PovSeatPreset {
  id: PovSeatPresetId;
  label: string;
  shortLabel: string;
  description: string;
}

export type PovCameraTarget =
  | { kind: "actor"; personId: string }
  | { kind: "seat"; seatId: PovSeatPresetId };

export interface ActorPovInput {
  position: NormalizedStageCoord;
  facingDeg: number;
  heightMeters: number;
  eyeHeightOffsetMeters?: number;
  forwardOffsetMeters?: number;
  lookDistanceMeters?: number;
  pitchOffsetMeters?: number;
}

export interface ResolvePovCameraPoseInput {
  povEnabled: boolean;
  povTarget: PovCameraTarget | null;
  orbitPreset: CameraPresetId;
  actors: readonly StageActorMarker[];
  arch: StageArchitectureMeters;
  eyeHeightOffsetMeters?: number;
}

export interface ResolvedPovCameraState {
  pose: PovCameraPose;
  isPovActive: boolean;
  activeActorId: string | null;
  isActorOffstageFallback: boolean;
  label: string;
  eyeHeightMeters: number | null;
}

export const DEFAULT_ORBIT_FOV_DEG = 45;
export const ACTOR_POV_FOV_DEG = 62;
export const SEAT_POV_FOV_DEG = 52;

/** Human standing eye height as a ratio of total stature (~93% matches mannequin head center). */
export const DEFAULT_EYE_HEIGHT_RATIO = 0.93;
export const MIN_EYE_HEIGHT_METERS = 0.65;
export const MAX_EYE_HEIGHT_METERS = 2.25;
export const DEFAULT_ACTOR_FORWARD_OFFSET_METERS = 0.14;
export const DEFAULT_POV_LOOK_DISTANCE_METERS = 6.0;
export const DEFAULT_POV_PITCH_OFFSET_METERS = -0.12;

export const POV_SEAT_PRESETS: readonly PovSeatPreset[] = [
  {
    id: "front-row-center",
    label: "Front Row Center",
    shortLabel: "Front Row",
    description: "Seated eye level at the front center orchestra row looking up at the deck.",
  },
  {
    id: "house-center",
    label: "House Center",
    shortLabel: "House Center",
    description: "Mid-orchestra center seat sightline.",
  },
  {
    id: "house-left",
    label: "House Left",
    shortLabel: "House Left",
    description: "Far house-left sightline check toward stage right and wings.",
  },
  {
    id: "house-right",
    label: "House Right",
    shortLabel: "House Right",
    description: "Far house-right sightline check toward stage left and wings.",
  },
  {
    id: "balcony-center",
    label: "Balcony Center",
    shortLabel: "Balcony",
    description: "Elevated front balcony center sightline.",
  },
  {
    id: "tech-booth",
    label: "Tech / SM Booth",
    shortLabel: "Tech Booth",
    description: "Rear auditorium stage manager and lighting booth perspective.",
  },
];

const SEAT_PRESET_MAP: Readonly<Record<PovSeatPresetId, PovSeatPreset>> =
  POV_SEAT_PRESETS.reduce(
    (acc, preset) => {
      acc[preset.id] = preset;
      return acc;
    },
    {} as Record<PovSeatPresetId, PovSeatPreset>
  );

const ORBIT_PRESET_LABELS: Readonly<Record<CameraPresetId, string>> = {
  "house-center": "House Center",
  balcony: "Balcony",
  "directors-table": "Director's Table",
  "stage-left-wing": "Stage Left Wing",
  "top-down": "Top-Down",
};

function cleanZero(n: number): number {
  return Object.is(n, -0) ? 0 : n;
}

function roundCoord(n: number): number {
  return cleanZero(roundToThousandth(n));
}

export function isPovSeatPresetId(value: string): value is PovSeatPresetId {
  return Object.prototype.hasOwnProperty.call(SEAT_PRESET_MAP, value);
}

export function getPovSeatPreset(seatId: PovSeatPresetId): PovSeatPreset {
  return SEAT_PRESET_MAP[seatId] ?? POV_SEAT_PRESETS[0];
}

/**
 * Computes an actor's 3D eye height above the stage deck (y = 0) in meters,
 * applying an optional vertical offset (e.g. sitting/kneeling/platform) and safe clamping.
 */
export function computeActorEyeHeightMeters(
  heightMeters: number,
  eyeHeightOffsetMeters = 0
): number {
  const defaultHeightM = DEFAULT_HEIGHT_INCHES * INCHES_TO_METERS;
  const safeHeight =
    Number.isFinite(heightMeters) && heightMeters > 0
      ? heightMeters
      : defaultHeightM;
  const safeOffset = Number.isFinite(eyeHeightOffsetMeters)
    ? eyeHeightOffsetMeters
    : 0;
  return roundCoord(
    clamp(
      safeHeight * DEFAULT_EYE_HEIGHT_RATIO + safeOffset,
      MIN_EYE_HEIGHT_METERS,
      MAX_EYE_HEIGHT_METERS
    )
  );
}

/**
 * Formats an eye height in meters as feet and inches (e.g. 5'0") for HUD badges.
 */
export function formatEyeHeightFeetInches(eyeHeightMeters: number): string {
  const safeMeters =
    Number.isFinite(eyeHeightMeters) && eyeHeightMeters > 0
      ? eyeHeightMeters
      : DEFAULT_HEIGHT_INCHES * INCHES_TO_METERS * DEFAULT_EYE_HEIGHT_RATIO;
  const totalInches = Math.round(safeMeters / INCHES_TO_METERS);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return `${feet}'${inches}"`;
}

/**
 * Computes a horizontal unit forward vector in 3D stage world coordinates from a stage facing angle.
 * Stage convention: 0° = Downstage (+Z), 90° = Stage Left (-X), 180° = Upstage (-Z), 270° = Stage Right (+X).
 */
export function computeFacingForwardVector(facingDeg: number): Vec3Tuple {
  const normalized = normalizeAngleDeg(facingDeg);
  const rad = (normalized * Math.PI) / 180;
  const fx = -Math.sin(rad);
  const fz = Math.cos(rad);
  return [roundCoord(fx), 0, roundCoord(fz)];
}

/**
 * Computes a first-person POV camera pose from an actor's stage coordinates, facing angle, and stature.
 */
export function computeActorPovCameraPose(
  actor: ActorPovInput,
  arch: StageArchitectureMeters
): PovCameraPose {
  const { xMeters, zMeters } = normalizedToWorldMeters(actor.position, arch);
  const eyeY = computeActorEyeHeightMeters(
    actor.heightMeters,
    actor.eyeHeightOffsetMeters ?? 0
  );
  const [fx, , fz] = computeFacingForwardVector(actor.facingDeg);

  const forwardOffset = Number.isFinite(actor.forwardOffsetMeters)
    ? clamp(actor.forwardOffsetMeters as number, 0, 1.0)
    : DEFAULT_ACTOR_FORWARD_OFFSET_METERS;
  const lookDistance = Number.isFinite(actor.lookDistanceMeters)
    ? clamp(actor.lookDistanceMeters as number, 1.0, 40.0)
    : DEFAULT_POV_LOOK_DISTANCE_METERS;
  const pitchOffset = Number.isFinite(actor.pitchOffsetMeters)
    ? clamp(actor.pitchOffsetMeters as number, -2.5, 2.5)
    : DEFAULT_POV_PITCH_OFFSET_METERS;

  const camX = roundCoord(xMeters + fx * forwardOffset);
  const camZ = roundCoord(zMeters + fz * forwardOffset);
  const targetX = roundCoord(xMeters + fx * (forwardOffset + lookDistance));
  const targetY = roundCoord(Math.max(0.2, eyeY + pitchOffset));
  const targetZ = roundCoord(zMeters + fz * (forwardOffset + lookDistance));

  return {
    position: [camX, eyeY, camZ],
    target: [targetX, targetY, targetZ],
    fov: ACTOR_POV_FOV_DEG,
  };
}

/**
 * Computes a seated auditorium or booth POV camera pose relative to the stage architecture.
 */
export function computeSeatPovCameraPose(
  seatId: PovSeatPresetId,
  arch: StageArchitectureMeters
): PovCameraPose {
  const {
    widthMeters: W,
    depthMeters: D,
    apronDepthMeters: apron,
    prosceniumHeightMeters: prosH,
    deckElevationMeters: deckElev,
  } = arch;

  const midZ = -D * 0.44;
  // Seated eye height (~1.22m above auditorium floor) relative to stage deck (y = 0)
  const frontRowEyeY = Math.max(0.15, 1.22 - deckElev);
  const midHouseEyeY = Math.max(0.55, 1.65 - deckElev);
  const sideHouseEyeY = Math.max(0.45, 1.45 - deckElev);

  switch (seatId) {
    case "front-row-center":
      return {
        position: [0, roundCoord(frontRowEyeY), roundCoord(apron + 2.4)],
        target: [0, 1.45, roundCoord(-D * 0.35)],
        fov: 58,
      };
    case "house-center":
      return {
        position: [
          0,
          roundCoord(midHouseEyeY),
          roundCoord(apron + Math.max(9.0, D * 0.95)),
        ],
        target: [0, 1.45, roundCoord(midZ)],
        fov: SEAT_POV_FOV_DEG,
      };
    case "house-left":
      return {
        position: [
          roundCoord(-W * 0.42),
          roundCoord(sideHouseEyeY),
          roundCoord(apron + Math.max(6.0, D * 0.72)),
        ],
        target: [0, 1.35, roundCoord(-D * 0.42)],
        fov: 54,
      };
    case "house-right":
      return {
        position: [
          roundCoord(W * 0.42),
          roundCoord(sideHouseEyeY),
          roundCoord(apron + Math.max(6.0, D * 0.72)),
        ],
        target: [0, 1.35, roundCoord(-D * 0.42)],
        fov: 54,
      };
    case "balcony-center":
      return {
        position: [
          0,
          roundCoord(prosH * 0.88 + 1.2),
          roundCoord(apron + Math.max(12.0, D * 1.35)),
        ],
        target: [0, 1.0, roundCoord(midZ)],
        fov: 50,
      };
    case "tech-booth":
      return {
        position: [
          0,
          roundCoord(prosH * 0.62 + 1.1),
          roundCoord(apron + Math.max(14.5, D * 1.55)),
        ],
        target: [0, 1.3, roundCoord(-D * 0.45)],
        fov: 48,
      };
  }
}

/**
 * Computes the default orbit/director camera preset pose.
 */
export function computeOrbitPresetPose(
  preset: CameraPresetId,
  arch: StageArchitectureMeters
): PovCameraPose {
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
        position: [0, roundCoord(houseEyeY), roundCoord(apron + Math.max(9.5, D * 1.05))],
        target: [0, 1.45, roundCoord(midZ)],
        fov: DEFAULT_ORBIT_FOV_DEG,
      };
    case "balcony":
      return {
        position: [
          0,
          roundCoord(prosH * 0.95 + 1.4),
          roundCoord(apron + Math.max(12.5, D * 1.45)),
        ],
        target: [0, 0.85, roundCoord(midZ)],
        fov: DEFAULT_ORBIT_FOV_DEG,
      };
    case "directors-table":
      return {
        position: [
          roundCoord(W * 0.12),
          2.65,
          roundCoord(apron + Math.max(6.5, D * 0.78)),
        ],
        target: [0, 1.15, roundCoord(midZ)],
        fov: DEFAULT_ORBIT_FOV_DEG,
      };
    case "stage-left-wing":
      return {
        position: [
          roundCoord(-(W / 2 + Math.max(1.8, wingW * 0.58))),
          2.35,
          roundCoord(-D * 0.34),
        ],
        target: [roundCoord(W * 0.14), 1.25, roundCoord(-D * 0.48)],
        fov: DEFAULT_ORBIT_FOV_DEG,
      };
    case "top-down":
      return {
        position: [0, roundCoord(Math.max(W, D) * 1.25 + 3.5), roundCoord(midZ + 0.02)],
        target: [0, 0, roundCoord(midZ)],
        fov: DEFAULT_ORBIT_FOV_DEG,
      };
  }
}

/**
 * Smooth cubic ease-in-out curve for camera transitions, clamped to [0, 1].
 */
export function easeCameraTransitionT(t: number): number {
  const clamped = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * Interpolates between two camera poses (position, lookAt target, and FOV).
 */
export function interpolateCameraPose(
  from: PovCameraPose,
  to: PovCameraPose,
  t: number
): PovCameraPose {
  const alpha = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  return {
    position: [
      roundCoord(lerp(from.position[0], to.position[0], alpha)),
      roundCoord(lerp(from.position[1], to.position[1], alpha)),
      roundCoord(lerp(from.position[2], to.position[2], alpha)),
    ],
    target: [
      roundCoord(lerp(from.target[0], to.target[0], alpha)),
      roundCoord(lerp(from.target[1], to.target[1], alpha)),
      roundCoord(lerp(from.target[2], to.target[2], alpha)),
    ],
    fov: roundCoord(lerp(from.fov, to.fov, alpha)),
  };
}

/**
 * Returns true when position, target, and FOV are all within settlement thresholds.
 */
export function isCameraPoseSettled(
  current: PovCameraPose,
  desired: PovCameraPose,
  posEpsilon = 0.04,
  targetEpsilon = 0.04,
  fovEpsilon = 0.25
): boolean {
  const posDist = Math.hypot(
    current.position[0] - desired.position[0],
    current.position[1] - desired.position[1],
    current.position[2] - desired.position[2]
  );
  const targetDist = Math.hypot(
    current.target[0] - desired.target[0],
    current.target[1] - desired.target[1],
    current.target[2] - desired.target[2]
  );
  const fovDiff = Math.abs(current.fov - desired.fov);
  return posDist < posEpsilon && targetDist < targetEpsilon && fovDiff < fovEpsilon;
}

/**
 * Director-orbit dolly limits. Pinch zoom on the 3D stage is clamped to this
 * range so a phone gesture cannot fly the camera through the deck or out to
 * the horizon. Built-in venue presets already land inside it.
 */
export const ORBIT_MIN_DISTANCE_METERS = 2.5;
export const ORBIT_MAX_DISTANCE_METERS = 32;

/**
 * Pulls a camera pose along its view ray so the camera-to-target distance sits
 * inside the orbit dolly limits. POV sightlines are not passed through this:
 * those controls are disabled, and their look distance is independent of dolly.
 */
export function clampPoseToOrbitDistance(
  pose: PovCameraPose,
  minDistance = ORBIT_MIN_DISTANCE_METERS,
  maxDistance = ORBIT_MAX_DISTANCE_METERS
): PovCameraPose {
  const dx = pose.position[0] - pose.target[0];
  const dy = pose.position[1] - pose.target[1];
  const dz = pose.position[2] - pose.target[2];
  const distance = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(distance) || distance < 1e-4) return pose;
  const clamped = Math.min(maxDistance, Math.max(minDistance, distance));
  if (Math.abs(clamped - distance) < 0.001) return pose;
  const scale = clamped / distance;
  return {
    position: [
      roundCoord(pose.target[0] + dx * scale),
      roundCoord(pose.target[1] + dy * scale),
      roundCoord(pose.target[2] + dz * scale),
    ],
    target: pose.target,
    fov: pose.fov,
  };
}

/** Hysteresis so actor name tags don't flicker while the camera settles. */
export function cameraDistanceIsClose(
  distanceMeters: number,
  currentlyClose: boolean
): boolean {
  if (!Number.isFinite(distanceMeters)) return currentlyClose;
  return currentlyClose ? distanceMeters < 14 : distanceMeters < 11.5;
}

/**
 * Initials by default. The short name shows when the actor is selected or
 * being dragged, or when the Labels toggle is on and the camera is close.
 */
export function resolveActorLabelDetail(options: {
  showNames: boolean;
  cameraIsClose: boolean;
  isSelected: boolean;
  isDragging: boolean;
}): "name" | "initials" {
  if (options.isSelected || options.isDragging) return "name";
  if (options.showNames && options.cameraIsClose) return "name";
  return "initials";
}

export function serializePovTargetValue(target: PovCameraTarget): string {
  return target.kind === "actor"
    ? `actor:${target.personId}`
    : `seat:${target.seatId}`;
}

export function parsePovTargetValue(value: string): PovCameraTarget | null {
  if (value.startsWith("actor:")) {
    const personId = value.slice("actor:".length).trim();
    return personId ? { kind: "actor", personId } : null;
  }
  if (value.startsWith("seat:")) {
    const seatId = value.slice("seat:".length).trim();
    return isPovSeatPresetId(seatId) ? { kind: "seat", seatId } : null;
  }
  return null;
}

/**
 * Resolves the active 3D camera pose for either POV mode (actor or auditorium seat)
 * or the default director/orbit camera preset.
 */
export function resolvePovCameraPose({
  povEnabled,
  povTarget,
  orbitPreset,
  actors,
  arch,
  eyeHeightOffsetMeters = 0,
}: ResolvePovCameraPoseInput): ResolvedPovCameraState {
  if (!povEnabled || !povTarget) {
    return {
      pose: computeOrbitPresetPose(orbitPreset, arch),
      isPovActive: false,
      activeActorId: null,
      isActorOffstageFallback: false,
      label: ORBIT_PRESET_LABELS[orbitPreset],
      eyeHeightMeters: null,
    };
  }

  if (povTarget.kind === "seat") {
    const preset = getPovSeatPreset(povTarget.seatId);
    const pose = computeSeatPovCameraPose(preset.id, arch);
    return {
      pose,
      isPovActive: true,
      activeActorId: null,
      isActorOffstageFallback: false,
      label: preset.label,
      eyeHeightMeters: pose.position[1],
    };
  }

  const actor = actors.find((candidate) => candidate.personId === povTarget.personId);
  if (!actor) {
    const fallbackPose = computeSeatPovCameraPose("house-center", arch);
    return {
      pose: fallbackPose,
      isPovActive: true,
      activeActorId: null,
      isActorOffstageFallback: true,
      label: "Offstage · House Center",
      eyeHeightMeters: fallbackPose.position[1],
    };
  }

  const eyeHeightMeters = computeActorEyeHeightMeters(
    actor.dimensions.heightMeters,
    eyeHeightOffsetMeters
  );
  const pose = computeActorPovCameraPose(
    {
      position: actor.position,
      facingDeg: actor.facingDeg,
      heightMeters: actor.dimensions.heightMeters,
      eyeHeightOffsetMeters,
    },
    arch
  );
  const actorLabel = actor.roleName
    ? `${actor.roleName} (${actor.name})`
    : actor.name;

  return {
    pose,
    isPovActive: true,
    activeActorId: actor.personId,
    isActorOffstageFallback: false,
    label: actorLabel,
    eyeHeightMeters,
  };
}
