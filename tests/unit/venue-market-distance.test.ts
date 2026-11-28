import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeMarketCentroid,
  evaluateProspectiveZip,
  evaluateVenueMarketProximity,
  haversineMiles,
  type HouseholdZipCount,
} from "../../app/lib/venue-market-distance.ts";

// Representative CYT Fredericksburg household distribution
const CYTFRED_SAMPLE_ZIPS: HouseholdZipCount[] = [
  { zip: "22407", count: 310 }, // Fredericksburg (Rt 3 / Chancellor)
  { zip: "22554", count: 250 }, // Stafford / Garrisonville
  { zip: "22408", count: 215 }, // Fredericksburg (Massaponax)
  { zip: "22406", count: 190 }, // South Stafford / Hartwood
  { zip: "22405", count: 185 }, // Stafford / Falmouth
  { zip: "22553", count: 115 }, // Spotsylvania West
  { zip: "22401", count: 110 }, // Downtown Fredericksburg
  { zip: "22556", count: 105 }, // North Stafford West
  { zip: "22551", count: 95 },  // Spotsylvania Courthouse
  { zip: "22485", count: 60 },  // King George
  { zip: "22701", count: 5 },   // Culpeper
];

describe("venue-market-distance", () => {
  it("computes realistic Haversine miles between Stafford and Spotsylvania HS", () => {
    const miles = haversineMiles(38.445, -77.41, 38.1743, -77.5997);
    assert.ok(miles > 18 && miles < 24, `expected ~21 mi, got ${miles}`);
  });

  it("computes market centroid near central Fredericksburg / South Stafford", () => {
    const centroid = computeMarketCentroid(CYTFRED_SAMPLE_ZIPS);
    assert.equal(centroid.matchedHouseholds, 1640);
    assert.ok(centroid.lat > 38.28 && centroid.lat < 38.37);
    assert.ok(centroid.lng > -77.54 && centroid.lng < -77.44);
    assert.ok(centroid.regionShares.length >= 4);
  });

  it("rates Chancellor High School as Core Market with low avg drive time", () => {
    const res = evaluateVenueMarketProximity(
      {
        name: "Chancellor High School",
        address: "6300 Harrison Rd, Fredericksburg, VA 22407",
      },
      CYTFRED_SAMPLE_ZIPS
    );
    assert.equal(res.hasCoordinates, true);
    assert.equal(res.fitTier, "Core Market");
    assert.ok(res.avgDriveMinutes <= 23, `expected <=23m, got ${res.avgDriveMinutes}`);
    assert.ok(res.fitScore >= 75);
  });

  it("flags Stafford commute friction for Spotsylvania High School (~35-42 min)", () => {
    const res = evaluateVenueMarketProximity(
      {
        name: "Spotsylvania High School",
        address: "6975 Courthouse Rd, Spotsylvania Courthouse, VA 22551",
      },
      CYTFRED_SAMPLE_ZIPS
    );
    assert.equal(res.hasCoordinates, true);
    const stafford = res.regionBreakdown.find((r) => r.region === "Stafford");
    assert.ok(stafford, "expected Stafford region breakdown");
    assert.ok(
      stafford.avgDriveMinutes >= 32,
      `expected Stafford drive >=32 min, got ${stafford.avgDriveMinutes}`
    );
    assert.ok(
      res.frictionWarning?.includes("Stafford"),
      `expected Stafford friction warning, got ${res.frictionWarning}`
    );
  });

  it("rates Culpeper (22701) as High Friction / Out-of-Market", () => {
    const res = evaluateProspectiveZip("22701", CYTFRED_SAMPLE_ZIPS);
    assert.equal(res.hasCoordinates, true);
    assert.equal(res.fitTier, "High Friction");
    assert.ok(res.avgDriveMinutes >= 45, `expected >=45 min avg, got ${res.avgDriveMinutes}`);
    assert.ok(res.pctOver35Min >= 85);
    assert.ok(res.frictionWarning?.includes("Out-of-market"));
  });

  it("handles unknown addresses gracefully", () => {
    const res = evaluateVenueMarketProximity(
      { name: "Mystery Venue", address: "TBD" },
      CYTFRED_SAMPLE_ZIPS
    );
    assert.equal(res.hasCoordinates, false);
    assert.equal(res.regionBreakdown.length, 0);
  });
});
