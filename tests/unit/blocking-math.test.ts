import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_HEIGHT_INCHES,
  DEFAULT_LIGHTING_RIG_ID,
  DEFAULT_STAGE_PRESET_ID,
  LIGHTING_RIG_PRESETS,
  MAX_SHADOW_SPOTLIGHTS,
  STAGE_DIMENSION_PRESETS,
  areVenueStageProfilesEqual,
  buildStageActorMarkers,
  computeArchitecturalGrid,
  computeCycloramaPalette,
  computeFacingAngleDeg,
  computeFacingAngleFromWorldDelta,
  computeTheatricalLightFixtures,
  deriveBuildType,
  evaluateFixtureEffect,
  formatFacingReadout,
  formatRigHudSummary,
  formatStageFeetLabel,
  getActorDimensions,
  getActorFootprintSvg,
  getHexLuminance,
  getLightingRigPresetById,
  getStageArchitectureMeters,
  getStageDimensionsMeters,
  getStagePresetById,
  inferStagePresetFromVenueName,
  interpolateAngleDeg,
  interpolateBlockingFrame,
  normalizedToStageMeters,
  normalizedToWorldMeters,
  parseAndValidateVenueLightingRigJson,
  parseHeightInches,
  resolveVenueRigFixtures,
  resolveVenueStageProfile,
  sanitizeVenueStageProfile,
  shortestAngleDeltaDeg,
  stagePresetToVenueProfile,
  venueStageProfileToArchitectureMeters,
  worldMetersToNormalized,
} from "../../app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts";
import {
  parseAndValidateBlockingJson,
  serializeSceneBlockingJson,
} from "../../app/lib/blocking-export.ts";

describe("parseHeightInches", () => {
  it("parses feet and inches formats including spacing, words, and typographic quotes", () => {
    assert.equal(parseHeightInches(`5'10"`), 70);
    assert.equal(parseHeightInches(`5' 10"`), 70);
    assert.equal(parseHeightInches(`5'4"`), 64);
    assert.equal(parseHeightInches("5' 4"), 64);
    assert.equal(parseHeightInches("5’ 10”"), 70);
    assert.equal(parseHeightInches("5ft 10in"), 70);
    assert.equal(parseHeightInches("6 ft"), 72);
  });

  it("parses numeric and string inch values directly", () => {
    assert.equal(parseHeightInches(62), 62);
    assert.equal(parseHeightInches("62"), 62);
    assert.equal(parseHeightInches("64"), 64);
    assert.equal(parseHeightInches(`62"`), 62);
    assert.equal(parseHeightInches("62.5 in"), 62.5);
  });

  it("parses centimeter and meter strings into inches", () => {
    assert.equal(parseHeightInches("165cm"), 65);
    assert.equal(parseHeightInches("165 cm"), 65);
    assert.equal(parseHeightInches("162cm"), 63.8);
    assert.equal(parseHeightInches("1.70m"), 66.9);
  });

  it("falls back to default or age/grade-based estimates when null, empty, or invalid", () => {
    assert.equal(parseHeightInches(null), DEFAULT_HEIGHT_INCHES);
    assert.equal(parseHeightInches(undefined), DEFAULT_HEIGHT_INCHES);
    assert.equal(parseHeightInches(""), DEFAULT_HEIGHT_INCHES);
    assert.equal(parseHeightInches("N/A"), DEFAULT_HEIGHT_INCHES);
    assert.equal(parseHeightInches(0), DEFAULT_HEIGHT_INCHES);
    assert.equal(parseHeightInches(-12), DEFAULT_HEIGHT_INCHES);

    // Grade-based fallbacks
    assert.equal(parseHeightInches(null, { grade: "K" }), 43);
    assert.equal(parseHeightInches(null, { grade: "3rd" }), 50);
    assert.equal(parseHeightInches(null, { grade: "8th Grade" }), 62);
    assert.equal(parseHeightInches(null, { grade: "12th" }), 67);
    assert.equal(parseHeightInches(null, { grade: "Adult" }), 67);

    // Age / DOB-based fallbacks
    assert.equal(parseHeightInches(null, { ageYears: 10 }), 54);
    assert.equal(
      parseHeightInches(null, {
        dateOfBirth: "2016-05-01",
        referenceDate: new Date("2026-12-03T00:00:00Z"),
      }),
      54
    );
    // Before birthday in the reference year -> age 9
    assert.equal(
      parseHeightInches(null, {
        dateOfBirth: "2016-12-20",
        referenceDate: new Date("2026-12-03T00:00:00Z"),
      }),
      52
    );
  });
});

describe("deriveBuildType", () => {
  it("derives build type from measurements, t-shirt sizes, or explicit overrides", () => {
    assert.equal(deriveBuildType({ buildType: "broad" }), "broad");
    assert.equal(
      deriveBuildType({ heightInches: 70, chestInches: 31 }),
      "slim"
    );
    assert.equal(
      deriveBuildType({ heightInches: 70, chestInches: 38 }),
      "average"
    );
    assert.equal(
      deriveBuildType({ heightInches: 70, chestInches: 44 }),
      "broad"
    );
    assert.equal(deriveBuildType({ tShirtSize: "Youth S" }), "slim");
    assert.equal(deriveBuildType({ tShirtSize: "Adult M" }), "average");
    assert.equal(deriveBuildType({ tShirtSize: "Adult XL" }), "broad");
    assert.equal(deriveBuildType({ tShirtSize: "Adult XXL" }), "broad");
    assert.equal(deriveBuildType(null), "average");
    assert.equal(deriveBuildType({}), "average");
  });
});

describe("getActorDimensions", () => {
  it("computes real-world meter proportions for 5'10\", 62, 165cm, and null fallbacks", () => {
    const fiveTen = getActorDimensions({ heightInches: `5'10"`, buildType: "average" });
    assert.deepEqual(fiveTen, {
      heightMeters: 1.778,
      shoulderWidthMeters: 0.453,
      depthMeters: 0.258,
    });

    const sixtyTwoSlim = getActorDimensions({ heightInches: 62, buildType: "slim" });
    const sixtyTwoAvg = getActorDimensions({ heightInches: 62, buildType: "average" });
    const sixtyTwoBroad = getActorDimensions({ heightInches: 62, buildType: "broad" });

    assert.equal(sixtyTwoSlim.heightMeters, 1.575);
    assert.equal(sixtyTwoAvg.heightMeters, 1.575);
    assert.equal(sixtyTwoBroad.heightMeters, 1.575);
    assert.ok(sixtyTwoSlim.shoulderWidthMeters < sixtyTwoAvg.shoulderWidthMeters);
    assert.ok(sixtyTwoAvg.shoulderWidthMeters < sixtyTwoBroad.shoulderWidthMeters);
    assert.ok(sixtyTwoSlim.depthMeters < sixtyTwoAvg.depthMeters);
    assert.ok(sixtyTwoAvg.depthMeters < sixtyTwoBroad.depthMeters);

    const metric = getActorDimensions({ heightInches: "165cm" });
    assert.equal(metric.heightMeters, 1.651);
    assert.ok(metric.shoulderWidthMeters > 0.4 && metric.shoulderWidthMeters < 0.45);

    const nullFallback = getActorDimensions({ heightInches: null });
    assert.equal(nullFallback.heightMeters, 1.626);

    const youngFallback = getActorDimensions({
      heightInches: null,
      grade: "2nd",
      tShirtSize: "Youth S",
    });
    assert.ok(youngFallback.heightMeters < nullFallback.heightMeters);
    assert.ok(youngFallback.shoulderWidthMeters < nullFallback.shoulderWidthMeters);
  });
});

describe("stage dimensions in meters and buildStageActorMarkers", () => {
  it("converts stage dimensions to meters and maps normalized coords relative to plaster line", () => {
    const dims = getStageDimensionsMeters({ widthFt: 36, depthFt: 24 });
    assert.deepEqual(dims, {
      widthMeters: 10.973,
      depthMeters: 7.315,
    });

    const centerPlaster = normalizedToStageMeters({ x: 0.5, z: 1 }, { widthFt: 36, depthFt: 24 });
    assert.deepEqual(centerPlaster, { xMeters: 0, zMeters: 0 });

    const upstageCenter = normalizedToStageMeters({ x: 0.5, z: 0 }, { widthFt: 36, depthFt: 24 });
    assert.deepEqual(upstageCenter, { xMeters: 0, zMeters: -7.315 });
  });

  it("wires physical silhouette metadata into buildStageActorMarkers", () => {
    const castById = new Map([
      [
        "101",
        {
          personId: 101,
          name: "Sam Taylor",
          roleName: "Lead",
          allRoles: ["Lead"],
          headshot: null,
          heightInches: 70,
          buildType: "broad" as const,
          tShirtSize: "Adult XL",
        },
      ],
    ]);

    const markers = buildStageActorMarkers({
      activePositions: {
        "101": { x: 50, y: 50 },
        "999": { x: 25, y: 75 },
      },
      previousPositions: null,
      castById,
      effectiveMicAssignments: { "101": 3 },
      highlightedSet: new Set<string>(),
      selectedActorId: "101",
      canEdit: true,
    });

    const sam = markers.find((m) => m.personId === "101");
    assert.ok(sam);
    assert.equal(sam.heightInches, 70);
    assert.equal(sam.buildType, "broad");
    assert.equal(sam.dimensions.heightMeters, 1.778);
    assert.equal(sam.dimensions.shoulderWidthMeters, 0.526);
    assert.equal(sam.dimensions.depthMeters, 0.304);

    // Unknown actor still gets valid default physical dimensions
    const fallbackActor = markers.find((m) => m.personId === "999");
    assert.ok(fallbackActor);
    assert.equal(fallbackActor.heightInches, DEFAULT_HEIGHT_INCHES);
    assert.equal(fallbackActor.buildType, "average");
    assert.equal(fallbackActor.dimensions.heightMeters, 1.626);
  });
});

describe("interpolateBlockingFrame and shortest-angle rotation", () => {
  it("interpolates angles along the shortest circular arc across 0/360 boundary", () => {
    assert.equal(shortestAngleDeltaDeg(350, 10), 20);
    assert.equal(shortestAngleDeltaDeg(10, 350), -20);
    assert.equal(interpolateAngleDeg(350, 10, 0.5), 0);
    assert.equal(interpolateAngleDeg(10, 350, 0.5), 0);
    assert.equal(interpolateAngleDeg(350, 10, 0.25), 355);
    assert.equal(interpolateAngleDeg(10, 350, 0.75), 355);
  });

  it("computes clockwise SVG facing headings for cardinal stage crosses", () => {
    // Downstage (+z) -> 0 deg
    assert.equal(computeFacingAngleDeg({ x: 0.5, z: 0.2 }, { x: 0.5, z: 0.8 }), 0);
    // Viewer-left (-x) -> 90 deg
    assert.equal(computeFacingAngleDeg({ x: 0.8, z: 0.5 }, { x: 0.2, z: 0.5 }), 90);
    // Upstage (-z) -> 180 deg
    assert.equal(computeFacingAngleDeg({ x: 0.5, z: 0.8 }, { x: 0.5, z: 0.2 }), 180);
    // Viewer-right (+x) -> 270 deg
    assert.equal(computeFacingAngleDeg({ x: 0.2, z: 0.5 }, { x: 0.8, z: 0.5 }), 270);
  });

  it("interpolates positions, shortest-angle rotations, entrances, exits, and lighting across beats", () => {
    const prevBeat = {
      positions: {
        "1": { x: 20, y: 40, facingDeg: 350 },
        "2": { x: 80, y: 60 },
      },
      lightingZones: { CS: "#fbbf24" },
    };
    const nextBeat = {
      positions: {
        "1": { x: 60, y: 80, facingDeg: 10 },
        "3": { x: 50, y: 30, facingDeg: 180 },
      },
      lightingZones: { CS: "#38bdf8" },
    };

    // Start frame (progress = 0): actor 1 & 2 on stage, entering actor 3 omitted
    const start = interpolateBlockingFrame(prevBeat, nextBeat, 0);
    assert.equal(start.progress, 0);
    assert.deepEqual(start.normalizedPositions["1"], { x: 0.2, z: 0.4 });
    assert.equal(start.facingAngles["1"], 350);
    assert.equal(start.actors["2"].opacity, 1);
    assert.equal(start.actors["3"], undefined);
    assert.equal(start.lightingZones.CS, "#fbbf24");

    // Midpoint frame (progress = 0.5): actor 1 halfway with 0 deg wrap-around; 2 fading out; 3 fading in
    const mid = interpolateBlockingFrame(prevBeat, nextBeat, 0.5);
    assert.equal(mid.progress, 0.5);
    assert.deepEqual(mid.normalizedPositions["1"], { x: 0.4, z: 0.6 });
    assert.equal(mid.positions["1"].x, 40);
    assert.equal(mid.positions["1"].y, 60);
    assert.equal(mid.facingAngles["1"], 0);
    assert.equal(mid.actors["1"].opacity, 1);
    assert.equal(mid.actors["2"].opacity, 0.5);
    assert.equal(mid.actors["3"].opacity, 0.5);
    assert.equal(mid.facingAngles["3"], 180);
    assert.equal(mid.lightingZones.CS, "#38bdf8");

    // End frame (progress = 1): actor 1 & 3 on stage, exiting actor 2 omitted
    const end = interpolateBlockingFrame(prevBeat, nextBeat, 1);
    assert.equal(end.progress, 1);
    assert.deepEqual(end.normalizedPositions["1"], { x: 0.6, z: 0.8 });
    assert.equal(end.facingAngles["1"], 10);
    assert.equal(end.actors["2"], undefined);
    assert.equal(end.actors["3"].opacity, 1);

    // Clamps out-of-range progress and handles null beats safely
    const clampedHigh = interpolateBlockingFrame(prevBeat, nextBeat, 2.5);
    assert.equal(clampedHigh.progress, 1);
    assert.deepEqual(clampedHigh.normalizedPositions["1"], { x: 0.6, z: 0.8 });

    const nullPrev = interpolateBlockingFrame(null, nextBeat, 0.5);
    assert.equal(nullPrev.actors["1"].opacity, 0.5);
    assert.equal(nullPrev.actors["3"].opacity, 0.5);
  });
});

describe("true-scale SVG footprints and 5-foot architectural grid", () => {
  it("scales actor SVG footprints proportionally to real-world dimensions and stage size", () => {
    const stage36x24 = getStageDimensionsMeters({ widthFt: 36, depthFt: 24 });
    const stage60x40 = getStageDimensionsMeters({ widthFt: 60, depthFt: 40 });
    const adultBroad = getActorDimensions({ heightInches: 72, buildType: "broad" });
    const childSlim = getActorDimensions({ heightInches: 48, buildType: "slim" });

    const adultFp = getActorFootprintSvg(adultBroad, stage36x24);
    const childFp = getActorFootprintSvg(childSlim, stage36x24);
    const adultOnBigStage = getActorFootprintSvg(adultBroad, stage60x40);

    assert.ok(adultFp.shoulderRx > childFp.shoulderRx);
    assert.ok(adultFp.depthRy > childFp.depthRy);
    assert.ok(adultFp.shoulderRx > adultOnBigStage.shoulderRx);
    assert.ok(adultFp.noseTipY > adultFp.depthRy);
  });

  it("generates symmetric 5-foot vertical lines around CL and horizontal lines upstage from PL", () => {
    const stage36x24 = getStageDimensionsMeters({ widthFt: 36, depthFt: 24 });
    const grid = computeArchitecturalGrid(stage36x24);

    // 36ft wide -> half-width 18ft -> 5', 10', 15' on each side = 6 vertical lines
    assert.equal(grid.verticalLines.length, 6);
    assert.deepEqual(
      grid.verticalLines.map((l) => l.feetFromOrigin),
      [-15, -10, -5, 5, 10, 15]
    );
    // 24ft deep -> 5', 10', 15', 20' upstage from plaster line = 4 horizontal lines
    assert.equal(grid.horizontalLines.length, 4);
    assert.deepEqual(
      grid.horizontalLines.map((l) => l.feetFromOrigin),
      [5, 10, 15, 20]
    );
    assert.equal(grid.centerLineSvgX, 50);
    assert.equal(grid.plasterLineSvgY, 54);
  });
});

describe("3D theatrical lighting rig and cyclorama wash", () => {
  const spotsylvaniaArch = getStageArchitectureMeters(
    getStagePresetById(DEFAULT_STAGE_PRESET_ID)
  );

  it("rigs active lightingZones at trim height angled ~45deg downstage and caps shadows to top 4 brightest", () => {
    const lanternEntranceZones = {
      USL: "#3b82f6",
      USC: "#3b82f6",
      USR: "#3b82f6",
      CSL: "#38bdf8",
      CS: "#38bdf8",
      CSR: "#fbbf24",
      DSL: "#3b82f6",
      DSC: "#38bdf8",
      DSR: "#fbbf24",
    } as const;

    const fixtures = computeTheatricalLightFixtures(
      lanternEntranceZones,
      spotsylvaniaArch
    );
    assert.equal(fixtures.length, 9);

    // Warm > Cool > Amber > Blue relative luminance
    assert.ok(getHexLuminance("#fbbf24") > getHexLuminance("#38bdf8"));
    assert.ok(getHexLuminance("#38bdf8") > getHexLuminance("#f97316"));
    assert.ok(getHexLuminance("#f97316") > getHexLuminance("#3b82f6"));

    // Shadow casting capped at top 4 brightest: CSR & DSR (warm) + CS & DSC (brightest cool center/DS)
    const shadowCasters = fixtures.filter((f) => f.castShadow);
    assert.equal(shadowCasters.length, MAX_SHADOW_SPOTLIGHTS);
    assert.deepEqual(
      shadowCasters.map((f) => f.zoneKey).sort(),
      ["CS", "CSR", "DSC", "DSR"]
    );

    // Every fixture sits near trim height and downstage of its target at ~45 deg elevation
    for (const fixture of fixtures) {
      const [, fy, fz] = fixture.fixturePosition;
      const [, ty, tz] = fixture.targetPosition;
      assert.equal(ty, 0);
      assert.ok(fy > spotsylvaniaArch.prosceniumHeightMeters - 0.3);
      assert.ok(fz > tz, `Fixture ${fixture.zoneKey} must be offset downstage of target`);
      const elevationDeg = (Math.atan2(fy, fz - tz) * 180) / Math.PI;
      assert.ok(
        elevationDeg >= 35 && elevationDeg <= 55,
        `Expected ~45deg elevation for ${fixture.zoneKey}, got ${elevationDeg.toFixed(1)}`
      );
      assert.ok(fixture.intensity > 0);
      assert.ok(fixture.beamRadius > 0);
    }

    // Skips "off" zones cleanly
    const partial = computeTheatricalLightFixtures(
      { USL: "off", CS: "#fbbf24", DSC: "#f97316" },
      spotsylvaniaArch
    );
    assert.equal(partial.length, 2);
    assert.equal(partial.filter((f) => f.castShadow).length, 2);
  });

  it("derives deep indigo/blue cyclorama washes for midnight garden and warm amber/gold for parlor cues", () => {
    const midnightCyc = computeCycloramaPalette({
      USL: "#3b82f6",
      USC: "#3b82f6",
      USR: "#3b82f6",
      CS: "#38bdf8",
      DSC: "#fbbf24",
    });
    assert.equal(midnightCyc.hasActive, true);
    assert.equal(midnightCyc.isBlackout, false);
    // Blue channel dominates red in midnight garden wash and zenith
    const parseBlueOverRed = (hex: string) => {
      const r = Number.parseInt(hex.slice(1, 3), 16);
      const b = Number.parseInt(hex.slice(5, 7), 16);
      return b - r;
    };
    assert.ok(parseBlueOverRed(midnightCyc.centerColor) > 100);
    assert.ok(parseBlueOverRed(midnightCyc.zenithColor) > 80);

    const parlorCyc = computeCycloramaPalette({
      USL: "#fbbf24",
      USC: "#f97316",
      USR: "#fbbf24",
    });
    assert.equal(parlorCyc.hasActive, true);
    assert.ok(parseBlueOverRed(parlorCyc.centerColor) < -150);

    const blackoutCyc = computeCycloramaPalette({
      CS: "off",
      DSC: "off",
    });
    assert.equal(blackoutCyc.hasActive, false);
    assert.equal(blackoutCyc.isBlackout, true);
    assert.equal(blackoutCyc.stripIntensity, 0);

    const unprogrammedCyc = computeCycloramaPalette(undefined);
    assert.equal(unprogrammedCyc.hasActive, false);
    assert.equal(unprogrammedCyc.isBlackout, false);
  });
});

describe("3D floor raycast coordinate and actor facing helpers", () => {
  const spotsylvaniaArch = getStageArchitectureMeters(
    getStagePresetById(DEFAULT_STAGE_PRESET_ID)
  );

  it("round-trips normalizedToWorldMeters and worldMetersToNormalized with boundary clamping", () => {
    const sample = { x: 0.725, z: 0.35 };
    const world = normalizedToWorldMeters(sample, spotsylvaniaArch);
    const roundTripped = worldMetersToNormalized(world, spotsylvaniaArch);
    assert.ok(Math.abs(roundTripped.x - sample.x) <= 0.001);
    assert.ok(Math.abs(roundTripped.z - sample.z) <= 0.001);

    // Clamps off-stage deck drags cleanly to [0, 1]
    assert.deepEqual(
      worldMetersToNormalized({ xMeters: -50, zMeters: 12 }, spotsylvaniaArch),
      { x: 0, z: 1 }
    );
    assert.deepEqual(
      worldMetersToNormalized({ xMeters: 50, zMeters: -50 }, spotsylvaniaArch),
      { x: 1, z: 0 }
    );
  });

  it("computes stage facing angles from 3D world deltas matching 2D computeFacingAngleDeg", () => {
    assert.equal(computeFacingAngleFromWorldDelta(0, 2), 0); // Downstage
    assert.equal(computeFacingAngleFromWorldDelta(-2, 2), 45); // DS-SL
    assert.equal(computeFacingAngleFromWorldDelta(-2, 0), 90); // SL
    assert.equal(computeFacingAngleFromWorldDelta(-2, -2), 135); // US-SL
    assert.equal(computeFacingAngleFromWorldDelta(0, -2), 180); // Upstage
    assert.equal(computeFacingAngleFromWorldDelta(2, -2), 225); // US-SR
    assert.equal(computeFacingAngleFromWorldDelta(2, 0), 270); // SR
    assert.equal(computeFacingAngleFromWorldDelta(2, 2), 315); // DS-SR
  });

  it("formats live stage-feet coordinate pills and degree/cardinal facing readouts", () => {
    const stage40x20 = getStageDimensionsMeters({ widthFt: 40, depthFt: 20 });
    assert.equal(formatStageFeetLabel({ x: 0.5, z: 1 }, stage40x20), "CL 0.0' · PL 0.0'");
    assert.equal(formatStageFeetLabel({ x: 0.6, z: 0.575 }, stage40x20), "SR 4.0' · US 8.5'");
    assert.equal(formatStageFeetLabel({ x: 0.25, z: 0.5 }, stage40x20), "SL 10.0' · US 10.0'");

    assert.equal(formatFacingReadout(0), "0° DS");
    assert.equal(formatFacingReadout(45), "45° DS-SL");
    assert.equal(formatFacingReadout(90), "90° SL");
    assert.equal(formatFacingReadout(180), "180° US");
    assert.equal(formatFacingReadout(270), "270° SR");
    assert.equal(formatFacingReadout(359.7), "0° DS");
  });
});

describe("customizable VenueLightingRig presets, effects, and JSON schema", () => {
  const spotsylvaniaArch = getStageArchitectureMeters(
    getStagePresetById(DEFAULT_STAGE_PRESET_ID)
  );

  it("provides the 5 built-in venue rig presets with accurate fixture counts, mounts, and spill profiles", () => {
    assert.deepEqual(
      LIGHTING_RIG_PRESETS.map((r) => r.id),
      [
        "full-wash",
        "kbc-house-plus-booth",
        "kbc-booth-plus-tree",
        "cyt-lite-4",
        "studio-portable",
      ]
    );

    const fullWash = getLightingRigPresetById(DEFAULT_LIGHTING_RIG_ID);
    assert.equal(fullWash.ambientFill, 0.08);
    assert.equal(fullWash.fixtures.length, 9);
    assert.equal(
      formatRigHudSummary(fullWash),
      "Proscenium Wash: 9 ERS Spots · Blackout Ready"
    );

    const kbcBase = getLightingRigPresetById("kbc-house-plus-booth");
    assert.equal(kbcBase.ambientFill, 0.26);
    assert.equal(kbcBase.fixtures.length, 5);
    const boothSpot = kbcBase.fixtures.find((f) => f.id === "booth-spot-1");
    assert.ok(boothSpot);
    assert.equal(boothSpot.mountPositionMeters.z, 14.0);
    assert.equal(
      formatRigHudSummary(kbcBase),
      "KBC: 4 House Pucks + 1 Booth Spot · Daylight Spill"
    );

    const kbcTree = getLightingRigPresetById("kbc-booth-plus-tree");
    assert.equal(kbcTree.fixtures.length, 6);
    assert.ok(kbcTree.fixtures.some((f) => f.id === "tree-side-1"));

    const cytLite = getLightingRigPresetById("cyt-lite-4");
    assert.equal(cytLite.fixtures.length, 4);
    const iono1 = cytLite.fixtures.find((f) => f.id === "etc-ionosphere-1");
    assert.ok(iono1);
    assert.equal(iono1.type, "effect-bar");
    assert.ok(iono1.capabilities.includes("thunderstorm"));
    assert.ok(iono1.capabilities.includes("strobe"));
    assert.equal(
      formatRigHudSummary(cytLite),
      "CYT Lite: 2 Trees + 2 Effect Bars · Low Spill"
    );

    const studioPortable = getLightingRigPresetById("studio-portable");
    assert.equal(studioPortable.fixtures.length, 2);
    assert.equal(
      formatRigHudSummary(studioPortable),
      "Studio Portable: 2 Washes · House Spill"
    );
  });

  it("resolves constrained KBC rigs with top-4 shadow cap, straight-down house pucks, and draggable booth focus overrides", () => {
    const kbcBase = getLightingRigPresetById("kbc-house-plus-booth");
    const resolved = resolveVenueRigFixtures({
      rig: kbcBase,
      lightingZones: { CS: "#3b82f6", DSC: "#3b82f6" },
      fixtureOverrides: [
        {
          fixtureId: "booth-spot-1",
          enabled: true,
          intensity: 0.9,
          targetNormalized: { x: 0.25, z: 0.75 },
          effect: { type: "pulse", speedHz: 0.8 },
        },
        {
          fixtureId: "house-puck-usl",
          enabled: false,
          intensity: 0,
        },
      ],
      arch: spotsylvaniaArch,
    });

    // 4 active fixtures (house-puck-usl disabled)
    assert.equal(resolved.length, 4);
    assert.ok(resolved.filter((f) => f.castShadow).length <= MAX_SHADOW_SPOTLIGHTS);

    // Fixed overhead house pucks aim straight down from their ceiling mount and are not aimable
    const puck = resolved.find((f) => f.id === "house-puck-dsl");
    assert.ok(puck);
    assert.equal(puck.isAimable, false);
    assert.equal(puck.targetPosition[0], puck.fixturePosition[0]);
    assert.equal(puck.targetPosition[2], puck.fixturePosition[2]);

    // Booth spot respects custom targetNormalized override and preserves effect metadata
    const booth = resolved.find((f) => f.id === "booth-spot-1");
    assert.ok(booth);
    assert.equal(booth.isAimable, true);
    assert.equal(booth.fixturePosition[2], 14);
    assert.deepEqual(booth.targetNormalized, { x: 0.25, z: 0.75 });
    assert.equal(booth.effect?.type, "pulse");
  });

  it("evaluates real-time thunderstorm double-flashes, strobe, pulse, and candle-flicker effects deterministically", () => {
    assert.deepEqual(evaluateFixtureEffect({ type: "steady" }, 1.5), {
      intensityMultiplier: 1,
      secondaryColorMix: 0,
    });

    // Thunderstorm primary bolt flash at u=0.15 of 4.2s cycle -> t = 0.63s
    const bolt1 = evaluateFixtureEffect({ type: "thunderstorm", speedHz: 1 }, 0.63, 0);
    assert.ok(bolt1.intensityMultiplier > 2.0);
    assert.equal(bolt1.secondaryColorMix, 1);

    // Dark gap between double flashes at u=0.20 -> t = 0.84s
    const gap = evaluateFixtureEffect({ type: "thunderstorm", speedHz: 1 }, 0.84, 0);
    assert.ok(gap.intensityMultiplier < 0.4);

    // Secondary aftershock flash at u=0.26 -> t = 1.09s
    const bolt2 = evaluateFixtureEffect({ type: "thunderstorm", speedHz: 1 }, 1.09, 0);
    assert.ok(bolt2.intensityMultiplier > 1.8);

    // Strobe switches crisply between high and low
    const strobeOn = evaluateFixtureEffect({ type: "strobe", speedHz: 10 }, 0.01, 0);
    const strobeOff = evaluateFixtureEffect({ type: "strobe", speedHz: 10 }, 0.05, 0);
    assert.ok(strobeOn.intensityMultiplier > 1.2);
    assert.ok(strobeOff.intensityMultiplier < 0.1);

    // Candle flicker stays smoothly bounded
    const candle = evaluateFixtureEffect({ type: "candle-flicker" }, 0.75, 1);
    assert.ok(candle.intensityMultiplier >= 0.6 && candle.intensityMultiplier <= 1.2);
  });

  it("validates custom VenueLightingRig JSON and round-trips rigConfig + fixtureOverrides in blocking JSON", () => {
    const cytLite = getLightingRigPresetById("cyt-lite-4");
    const rigJson = JSON.stringify(cytLite, null, 2);
    const rigParsed = parseAndValidateVenueLightingRigJson(rigJson);
    assert.equal(rigParsed.ok, true);
    if (rigParsed.ok) {
      assert.equal(rigParsed.rig.id, "cyt-lite-4");
      assert.equal(rigParsed.rig.fixtures.length, 4);
    }

    const badRig = parseAndValidateVenueLightingRigJson(`{"name": "Missing fixtures"}`);
    assert.equal(badRig.ok, false);

    // Round-trip full scene JSON including rigConfig and per-beat fixtureOverrides
    const serialized = serializeSceneBlockingJson({
      stageConfig: { widthFt: 44, depthFt: 30, showGrid: true, showApron: true },
      rigConfig: cytLite,
      setPieces: [],
      beats: [
        {
          id: "beat-1",
          order: 1,
          label: "Storm Cue",
          lightingZones: { CS: "#3b82f6" },
          fixtureOverrides: [
            {
              fixtureId: "etc-ionosphere-1",
              enabled: true,
              intensity: 0.95,
              color: "#6366f1",
              targetNormalized: { x: 0.4, z: 0.5 },
              effect: { type: "thunderstorm", speedHz: 1.2, secondaryColor: "#f8fafc" },
            },
          ],
          positions: { "1": { x: 50, y: 60, facingDeg: 45 } },
        },
      ],
    });

    const imported = parseAndValidateBlockingJson(serialized);
    assert.equal(imported.ok, true);
    if (imported.ok) {
      assert.equal(imported.data.rigConfig?.id, "cyt-lite-4");
      assert.equal(imported.data.rigConfig?.fixtures.length, 4);
      assert.equal(imported.data.beats[0].positions["1"].facingDeg, 45);
      assert.equal(
        imported.data.beats[0].fixtureOverrides?.[0]?.effect?.type,
        "thunderstorm"
      );
      assert.deepEqual(
        imported.data.beats[0].fixtureOverrides?.[0]?.targetNormalized,
        { x: 0.4, z: 0.5 }
      );
    }
  });
});

describe("venue stage profiles, presets, and name-matcher", () => {
  it("defines all 5 built-in venue/room presets paired with their default VenueLightingRig", () => {
    assert.deepEqual(
      STAGE_DIMENSION_PRESETS.map((p) => p.id),
      [
        "spotsylvania-hs",
        "king-george-hs",
        "fredericksburg-academy",
        "kingdom-baptist-church",
        "small-studio-blackbox",
      ]
    );

    const shs = getStagePresetById("spotsylvania-hs");
    assert.equal(shs.widthFt, 44);
    assert.equal(shs.depthFt, 30);
    assert.equal(shs.apronDepthFt, 6);
    assert.equal(shs.wingWidthFt, 12);
    assert.equal(shs.prosceniumHeightFt, 20);
    assert.equal(shs.deckElevationFt, 3.25);
    assert.equal(shs.defaultLightingRigId, "full-wash");

    const kghs = getStagePresetById("king-george-hs");
    assert.equal(kghs.widthFt, 48);
    assert.equal(kghs.depthFt, 32);
    assert.equal(kghs.apronDepthFt, 6);
    assert.equal(kghs.wingWidthFt, 14);
    assert.equal(kghs.prosceniumHeightFt, 22);
    assert.equal(kghs.deckElevationFt, 3.5);
    assert.equal(kghs.defaultLightingRigId, "full-wash");

    const fa = getStagePresetById("fredericksburg-academy");
    assert.equal(fa.widthFt, 36);
    assert.equal(fa.depthFt, 24);
    assert.equal(fa.apronDepthFt, 4);
    assert.equal(fa.wingWidthFt, 8);
    assert.equal(fa.prosceniumHeightFt, 16);
    assert.equal(fa.deckElevationFt, 2.5);
    assert.equal(fa.defaultLightingRigId, "full-wash");

    const kbc = getStagePresetById("kingdom-baptist-church");
    assert.equal(kbc.widthFt, 32);
    assert.equal(kbc.depthFt, 18);
    assert.equal(kbc.apronDepthFt, 3);
    assert.equal(kbc.wingWidthFt, 4);
    assert.equal(kbc.prosceniumHeightFt, 12);
    assert.equal(kbc.deckElevationFt, 1.5);
    assert.equal(kbc.defaultLightingRigId, "kbc-house-plus-booth");

    const studio = getStagePresetById("small-studio-blackbox");
    assert.equal(studio.widthFt, 22);
    assert.equal(studio.depthFt, 14);
    assert.equal(studio.apronDepthFt, 0);
    assert.equal(studio.wingWidthFt, 2);
    assert.equal(studio.prosceniumHeightFt, 9);
    assert.equal(studio.deckElevationFt, 0);
    assert.equal(studio.defaultLightingRigId, "studio-portable");
  });

  it("infers the closest built-in preset from venue.name when stageProfile is NULL", () => {
    assert.equal(
      inferStagePresetFromVenueName("Spotsylvania High School Auditorium").id,
      "spotsylvania-hs"
    );
    assert.equal(
      inferStagePresetFromVenueName("King George High School").id,
      "king-george-hs"
    );
    assert.equal(
      inferStagePresetFromVenueName("Fredericksburg Academy Arts Center").id,
      "fredericksburg-academy"
    );
    assert.equal(
      inferStagePresetFromVenueName("Kingdom Baptist Church").id,
      "kingdom-baptist-church"
    );
    assert.equal(
      inferStagePresetFromVenueName("KBC Sanctuary").id,
      "kingdom-baptist-church"
    );
    assert.equal(
      inferStagePresetFromVenueName("Woodland Cabin Studio").id,
      "small-studio-blackbox"
    );
    assert.equal(
      inferStagePresetFromVenueName("Downtown Black Box").id,
      "small-studio-blackbox"
    );
    assert.equal(
      inferStagePresetFromVenueName("Unknown Civic Center").id,
      "spotsylvania-hs"
    );
    assert.equal(inferStagePresetFromVenueName(null).id, "spotsylvania-hs");
  });

  it("resolves saved venue stageProfile first and falls back to name-matched preset with paired rig", () => {
    const inferredKbc = resolveVenueStageProfile({
      name: "Kingdom Baptist Church",
      stageProfile: null,
    });
    assert.equal(inferredKbc.stagePresetId, "kingdom-baptist-church");
    assert.equal(inferredKbc.widthFeet, 32);
    assert.equal(inferredKbc.depthFeet, 18);
    assert.equal(inferredKbc.defaultLightingRig.id, "kbc-house-plus-booth");

    const inferredStudio = resolveVenueStageProfile({
      name: "CYT Rehearsal Room / Cabin",
      stageProfile: null,
    });
    assert.equal(inferredStudio.stagePresetId, "small-studio-blackbox");
    assert.equal(inferredStudio.defaultLightingRig.id, "studio-portable");

    const unassigned = resolveVenueStageProfile(null);
    assert.equal(unassigned.stagePresetId, "spotsylvania-hs");
    assert.equal(unassigned.widthFeet, 44);
    assert.equal(unassigned.defaultLightingRig.id, "full-wash");

    // Saved DB stageProfile takes precedence over name inference
    const customRig = getLightingRigPresetById("kbc-booth-plus-tree");
    const saved = resolveVenueStageProfile({
      name: "Spotsylvania High School",
      stageProfile: {
        stagePresetId: "kingdom-baptist-church",
        widthFeet: 34,
        depthFeet: 20,
        apronFeet: 4,
        wingWidthFeet: 5,
        prosceniumHeightFeet: 13,
        deckElevationFeet: 2,
        defaultLightingRig: customRig,
      },
    });
    assert.equal(saved.stagePresetId, "kingdom-baptist-church");
    assert.equal(saved.widthFeet, 34);
    assert.equal(saved.depthFeet, 20);
    assert.equal(saved.defaultLightingRig.id, "kbc-booth-plus-tree");
  });

  it("sanitizes untrusted VenueStageProfile payloads, converts to meters, and compares equality", () => {
    assert.equal(sanitizeVenueStageProfile(null), null);
    assert.equal(sanitizeVenueStageProfile({ widthFeet: "bad" }), null);

    const sanitized = sanitizeVenueStageProfile({
      stagePresetId: "small-studio-blackbox",
      widthFeet: 250,
      depthFeet: 4,
      apronFeet: -2,
      wingWidthFeet: 50,
      prosceniumHeightFeet: 3,
      deckElevationFeet: 12,
      defaultLightingRig: { invalid: true },
    });
    assert.ok(sanitized);
    assert.equal(sanitized.widthFeet, 120);
    assert.equal(sanitized.depthFeet, 8);
    assert.equal(sanitized.apronFeet, 0);
    assert.equal(sanitized.wingWidthFeet, 30);
    assert.equal(sanitized.prosceniumHeightFeet, 8);
    assert.equal(sanitized.deckElevationFeet, 8);
    assert.equal(sanitized.defaultLightingRig.id, "studio-portable");

    const kbcProfile = stagePresetToVenueProfile(
      getStagePresetById("kingdom-baptist-church")
    );
    const kbcArch = venueStageProfileToArchitectureMeters(kbcProfile);
    assert.equal(kbcArch.widthMeters, 9.754);
    assert.equal(kbcArch.depthMeters, 5.486);
    assert.equal(kbcArch.apronDepthMeters, 0.914);
    assert.equal(kbcArch.prosceniumHeightMeters, 3.658);

    const kbcClone = resolveVenueStageProfile({
      name: "Kingdom Baptist Church",
      stageProfile: kbcProfile,
    });
    assert.equal(areVenueStageProfilesEqual(kbcProfile, kbcClone), true);
    assert.equal(
      areVenueStageProfilesEqual(kbcProfile, { ...kbcClone, widthFeet: 35 }),
      false
    );
  });
});
