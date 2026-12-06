import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  type TrafficBeatInput,
  analyzeTrafficFlow,
  computeClosestApproachBetweenMovingActors,
  computeSegmentIntersection2D,
  extractActorMovementSegments,
  heatmapIntensityToColor,
  resolveStageZoneLabel,
} from "../../app/lib/traffic-flow.ts";

const STAGE_DIMS = { widthMeters: 12, depthMeters: 8 };

describe("Traffic-flow movement segments and 2D intersection geometry", () => {
  it("extracts movement segments across consecutive beats and skips offstage entrances/exits", () => {
    const beats: TrafficBeatInput[] = [
      {
        id: "b1",
        label: "Beat 1",
        durationSec: 4,
        positions: {
          "1": { x: 20, y: 50 },
          "2": { x: 80, y: 50 }, // Exits in Beat 2
          "3": { x: 50, y: 50 }, // Stationary
        },
      },
      {
        id: "b2",
        label: "Beat 2",
        durationSec: 4,
        positions: {
          "1": { x: 70, y: 50 }, // Moves 50% of 12m = 6m
          "3": { x: 50, y: 50 }, // Stationary
          "4": { x: 10, y: 20 }, // Enters in Beat 2
        },
      },
    ];

    const segments = extractActorMovementSegments(beats, STAGE_DIMS, {
      "1": "Alice",
      "3": "Bob",
    });

    assert.equal(segments.length, 2);
    const alice = segments.find((s) => s.personId === "1");
    const bob = segments.find((s) => s.personId === "3");
    assert.ok(alice && bob);
    assert.equal(alice.actorName, "Alice");
    assert.equal(alice.distanceMeters, 6);
    assert.equal(alice.isStationary, false);
    assert.equal(bob.distanceMeters, 0);
    assert.equal(bob.isStationary, true);
  });

  it("computes exact 2D segment intersections and closest physical approach", () => {
    const cross = computeSegmentIntersection2D(
      { x: 0.2, z: 0.2 },
      { x: 0.8, z: 0.8 },
      { x: 0.8, z: 0.2 },
      { x: 0.2, z: 0.8 }
    );
    assert.ok(cross !== null);
    assert.equal(cross.point.x, 0.5);
    assert.equal(cross.point.z, 0.5);
    assert.equal(cross.tA, 0.5);
    assert.equal(cross.tB, 0.5);

    // Parallel segments do not intersect
    const parallel = computeSegmentIntersection2D(
      { x: 0.2, z: 0.2 },
      { x: 0.8, z: 0.2 },
      { x: 0.2, z: 0.5 },
      { x: 0.8, z: 0.5 }
    );
    assert.equal(parallel, null);

    // Simultaneous cross-stage X reaches 0m separation at t = 0.5
    const approach = computeClosestApproachBetweenMovingActors(
      { from: { x: 0.2, z: 0.2 }, to: { x: 0.8, z: 0.8 } },
      { from: { x: 0.8, z: 0.2 }, to: { x: 0.2, z: 0.8 } },
      STAGE_DIMS
    );
    assert.equal(approach.timeT, 0.5);
    assert.equal(approach.minDistanceMeters, 0);
    assert.deepEqual(approach.midpoint, { x: 0.5, z: 0.5 });
  });
});

describe("Heatmap density aggregation, collision detection, and bottleneck flagging", () => {
  it("flags simultaneous X-cross as critical path-intersection collision and flags Center Stage bottleneck", () => {
    const beats = [
      {
        id: "b1",
        label: "Cross Center",
        durationSec: 4,
        positions: {
          "1": { x: 20, y: 20 },
          "2": { x: 80, y: 20 },
          "3": { x: 50, y: 50 },
        },
      },
      {
        id: "b2",
        label: "Arrive",
        durationSec: 4,
        positions: {
          "1": { x: 80, y: 80 },
          "2": { x: 20, y: 80 },
          "3": { x: 50, y: 50 },
        },
      },
    ];

    const analysis = analyzeTrafficFlow(beats, STAGE_DIMS, {
      gridCols: 9,
      gridRows: 9,
      actorNames: { "1": "Hero", "2": "Villain", "3": "Narrator" },
    });

    assert.ok(analysis.cells.length > 0);
    assert.ok(analysis.maxRawDensity > 0);

    // Hero and Villain collide at Center Stage (0.5, 0.5)
    const crossCol = analysis.collisions.find(
      (c) =>
        (c.actorAId === "1" && c.actorBId === "2") ||
        (c.actorAId === "2" && c.actorBId === "1")
    );
    assert.ok(crossCol !== undefined);
    assert.equal(crossCol.kind, "path-intersection");
    assert.equal(crossCol.severity, "critical");
    assert.equal(crossCol.minDistanceMeters, 0);
    assert.equal(crossCol.fromBeatIndex, 0);
    assert.ok(analysis.collisionsByBeatIndex[0]?.length >= 1);

    // Center Stage should be flagged as a bottleneck with >= 2 actors
    assert.ok(analysis.bottlenecks.length > 0);
    assert.ok(analysis.bottlenecks.some((b) => b.zoneLabel === "CS"));
    assert.equal(resolveStageZoneLabel({ x: 0.5, z: 0.5 }), "CS");
    assert.equal(heatmapIntensityToColor(0.9), "#ef4444");
    assert.equal(heatmapIntensityToColor(0.1), "#38bdf8");
  });

  it("detects proximity warnings without path intersection and ignores safe near-misses", () => {
    // Parallel actors passing 0.65m apart (< 0.85m warning threshold, > 0.45m critical)
    // On an 8m deep stage, 0.65m = 8.125% depth separation
    const closeBeats = [
      {
        id: "b1",
        durationSec: 4,
        positions: {
          "1": { x: 20, y: 50 },
          "2": { x: 80, y: 58 }, // 0.64m south of actor 1
        },
      },
      {
        id: "b2",
        durationSec: 4,
        positions: {
          "1": { x: 80, y: 50 },
          "2": { x: 20, y: 58 },
        },
      },
    ];

    const closeAnalysis = analyzeTrafficFlow(closeBeats, STAGE_DIMS);
    assert.equal(closeAnalysis.collisions.length, 1);
    assert.equal(closeAnalysis.collisions[0].kind, "proximity");
    assert.equal(closeAnalysis.collisions[0].severity, "warning");
    assert.ok(
      closeAnalysis.collisions[0].minDistanceMeters > 0.45 &&
        closeAnalysis.collisions[0].minDistanceMeters <= 0.85
    );

    // Near-miss: 1.6m apart (> 0.85m threshold) -> 0 collisions
    const safeBeats = [
      {
        id: "b1",
        durationSec: 4,
        positions: {
          "1": { x: 20, y: 40 },
          "2": { x: 80, y: 60 }, // 1.6m apart
        },
      },
      {
        id: "b2",
        durationSec: 4,
        positions: {
          "1": { x: 80, y: 40 },
          "2": { x: 20, y: 60 },
        },
      },
    ];

    const safeAnalysis = analyzeTrafficFlow(safeBeats, STAGE_DIMS);
    assert.equal(safeAnalysis.collisions.length, 0);
  });

  it("handles edge cases: single-beat scenes, empty scenes, stationary separated actors, and non-simultaneous intersections", () => {
    // Empty scene
    const empty = analyzeTrafficFlow([], STAGE_DIMS);
    assert.equal(empty.cells.length, 0);
    assert.equal(empty.segments.length, 0);
    assert.equal(empty.collisions.length, 0);
    assert.equal(empty.bottlenecks.length, 0);

    // Single-beat scene: aggregates static dwelling heatmap, 0 segments, 0 collisions
    const singleBeat = analyzeTrafficFlow(
      [
        {
          id: "b1",
          positions: { "1": { x: 30, y: 40 }, "2": { x: 70, y: 60 } },
        },
      ],
      STAGE_DIMS
    );
    assert.equal(singleBeat.segments.length, 0);
    assert.equal(singleBeat.collisions.length, 0);
    assert.equal(singleBeat.cells.length, 2);

    // Stationary actors safely 3m apart -> 0 collisions
    const stationarySafe = analyzeTrafficFlow(
      [
        { id: "b1", positions: { "1": { x: 25, y: 50 }, "2": { x: 50, y: 50 } } },
        { id: "b2", positions: { "1": { x: 25, y: 50 }, "2": { x: 50, y: 50 } } },
      ],
      STAGE_DIMS
    );
    assert.equal(stationarySafe.collisions.length, 0);

    // Non-simultaneous path crossing: actor 1 crosses (0.5, 0.5) at t=0.1, actor 2 crosses at t=0.9
    // Over an 8s beat, time gap = 0.8 * 8 = 6.4s (> 0.75s window) and min simultaneous distance > 2m
    const staggeredCross = analyzeTrafficFlow(
      [
        {
          id: "b1",
          durationSec: 8,
          positions: {
            "1": { x: 45, y: 50 }, // crosses (50,50) very early
            "2": { x: 50, y: 5 }, // crosses (50,50) very late
          },
        },
        {
          id: "b2",
          durationSec: 8,
          positions: {
            "1": { x: 95, y: 50 },
            "2": { x: 50, y: 55 },
          },
        },
      ],
      STAGE_DIMS
    );
    assert.equal(staggeredCross.collisions.length, 0);
  });
});
