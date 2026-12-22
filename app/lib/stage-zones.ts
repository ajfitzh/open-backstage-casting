// app/lib/stage-zones.ts
// Standard 9-box stage zones plus offstage wing anchors (Task 1)
// and pure helpers for enter/exit walk path resolution.

export type NineBoxZoneKey =
  | "USL"
  | "USC"
  | "USR"
  | "SL"
  | "C"
  | "SR"
  | "DSL"
  | "DSC"
  | "DSR";

export type WingAnchorKey = "OFFSTAGE_SL" | "OFFSTAGE_SR";
export type StageAnchorKey = NineBoxZoneKey | WingAnchorKey;

export interface StageCoord {
  /** Normalized X coordinate (0 = stage left wing edge, 50 = center, 100 = stage right wing edge). Offstage wings sit < 0 or > 100. */
  x: number;
  /** Normalized Y coordinate (0 = upstage, 100 = downstage). */
  y: number;
}

export interface StageWidthConfig {
  widthFt: number;
  depthFt?: number;
}

/** Standard 9-box stage zones in normalized 0..100 coordinates. */
export const STAGE_ZONES_9BOX: Readonly<Record<NineBoxZoneKey, StageCoord>> = {
  USL: { x: 20, y: 20 },
  USC: { x: 50, y: 20 },
  USR: { x: 80, y: 20 },
  SL: { x: 20, y: 50 },
  C: { x: 50, y: 50 },
  SR: { x: 80, y: 50 },
  DSL: { x: 20, y: 80 },
  DSC: { x: 50, y: 80 },
  DSR: { x: 80, y: 80 },
};

/**
 * Returns offstage wing anchor coordinates placed `wingOffsetFt` (default 5 ft)
 * outside `stageConfig.widthFt / 2` behind the wing line, expressed in the
 * board's normalized X space (where 0..100 spans `widthFt`).
 */
export function getOffstageWingAnchors(
  stageConfig: StageWidthConfig,
  wingOffsetFt = 5,
  y = 50
): Record<WingAnchorKey, StageCoord> {
  const safeWidth = stageConfig.widthFt > 0 ? stageConfig.widthFt : 30;
  const clampedOffsetFt = Math.max(4, Math.min(6, wingOffsetFt));
  const offsetPct = (clampedOffsetFt / safeWidth) * 100;
  return {
    OFFSTAGE_SL: { x: -offsetPct, y },
    OFFSTAGE_SR: { x: 100 + offsetPct, y },
  };
}

/** Returns the nearest offstage wing key for a given stage X coordinate. */
export function getNearestWing(x: number): WingAnchorKey {
  return x <= 50 ? "OFFSTAGE_SL" : "OFFSTAGE_SR";
}

/**
 * Resolves the start/end coordinates for an actor across Beat N → Beat N+1.
 * - Entrance (absent in N, present in N+1): spawns at `entryWing` or nearest wing.
 * - Exit (present in N, absent in N+1): walks past `exitWing` or nearest wing, hidden after arrival.
 */
export function resolveEnterExitTransition(params: {
  from?: { x: number; y: number; facingDeg?: number } | null;
  to?: { x: number; y: number; facingDeg?: number } | null;
  entryWing?: WingAnchorKey;
  exitWing?: WingAnchorKey;
  stageConfig: StageWidthConfig;
}): {
  kind: "stay" | "enter" | "exit";
  from: StageCoord;
  to: StageCoord;
  wing: WingAnchorKey | null;
  visibleAfterArrival: boolean;
} | null {
  const { from, to, entryWing, exitWing, stageConfig } = params;
  if (!from && !to) return null;

  if (!from && to) {
    const wing = entryWing ?? getNearestWing(to.x);
    const anchors = getOffstageWingAnchors(stageConfig, 5, to.y);
    return {
      kind: "enter",
      from: anchors[wing],
      to: { x: to.x, y: to.y },
      wing,
      visibleAfterArrival: true,
    };
  }

  if (from && !to) {
    const wing = exitWing ?? getNearestWing(from.x);
    const anchors = getOffstageWingAnchors(stageConfig, 5, from.y);
    return {
      kind: "exit",
      from: { x: from.x, y: from.y },
      to: anchors[wing],
      wing,
      visibleAfterArrival: false,
    };
  }

  return {
    kind: "stay",
    from: { x: from!.x, y: from!.y },
    to: { x: to!.x, y: to!.y },
    wing: null,
    visibleAfterArrival: true,
  };
}
