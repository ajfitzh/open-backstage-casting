import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeSeasonSummary,
  extractSeasonReferenceYear,
  makeSlotDroppableId,
  matchesCatalogFilter,
  normalizeSeasonTerm,
  normalizeSlotTrack,
  parseSlotDroppableId,
  pickDefaultSeasonId,
  type CatalogShow,
  type PlannedProduction,
} from "../../app/lib/season-planner-helpers.ts";

describe("Season Planner Helpers", () => {
  it("normalizes season terms from session labels and opening dates", () => {
    assert.equal(normalizeSeasonTerm("Fall 2026"), "Fall");
    assert.equal(normalizeSeasonTerm("Winter Session"), "Winter");
    assert.equal(normalizeSeasonTerm("Spring"), "Spring");
    assert.equal(normalizeSeasonTerm("Summer Intensive"), "Summer");
    assert.equal(normalizeSeasonTerm(null, "2026-04-12"), "Spring");
    assert.equal(normalizeSeasonTerm(null, "2026-01-20"), "Winter");
  });

  it("normalizes slot tracks for Main Stage vs Lite", () => {
    assert.equal(normalizeSlotTrack("Main Stage"), "Main Stage");
    assert.equal(normalizeSlotTrack("Mainstage"), "Main Stage");
    assert.equal(normalizeSlotTrack("CYT Lite"), "Lite");
    assert.equal(normalizeSlotTrack("Main Stage", "Frozen KIDS"), "Lite");
  });

  it("round-trips slot droppable IDs safely", () => {
    const id = makeSlotDroppableId("Spring", "Main Stage");
    assert.equal(id, "slot:Spring:Main Stage");
    assert.deepEqual(parseSlotDroppableId(id), { term: "Spring", track: "Main Stage" });
    assert.equal(parseSlotDroppableId("catalog"), null);
  });

  it("computes season royalties, cast totals, and 4-year repeat warnings", () => {
    const prods: PlannedProduction[] = [
      {
        id: 1,
        title: "Annie",
        seasonId: 10,
        seasonName: "2026-2027",
        masterShowId: 101,
        sessionLabel: "Fall",
        term: "Fall",
        track: "Main Stage",
        type: "Main Stage",
        status: "Planning",
        venueId: null,
        venueName: null,
        openingNight: null,
        closingNight: null,
        historicalCastSize: null,
        licensor: "MTI",
        minimumCast: 40,
        maximumCast: 95,
        vocalDifficulty: 3,
        royaltyEstimate: 4500,
        brandStrength: 5,
        lastProducedYearBeforeThis: 2024, // 2 years ago -> warning!
      },
      {
        id: 2,
        title: "Aladdin KIDS",
        seasonId: 10,
        seasonName: "2026-2027",
        masterShowId: 102,
        sessionLabel: "Winter",
        term: "Winter",
        track: "Lite",
        type: "Lite",
        status: "Planning",
        venueId: null,
        venueName: null,
        openingNight: null,
        closingNight: null,
        historicalCastSize: null,
        licensor: "MTI",
        minimumCast: 20,
        maximumCast: 45,
        vocalDifficulty: 2,
        royaltyEstimate: 1200,
        brandStrength: 5,
        lastProducedYearBeforeThis: 2019, // 7 years ago -> no warning
      },
    ];

    const refYear = extractSeasonReferenceYear(
      { name: "2026-2027", startDate: null, endDate: null },
      2026
    );
    assert.equal(refYear, 2026);

    const summary = computeSeasonSummary(prods, refYear);
    assert.equal(summary.showCount, 2);
    assert.equal(summary.totalRoyalties, 5700);
    assert.equal(summary.minCastTotal, 60);
    assert.equal(summary.maxCastTotal, 140);
    assert.equal(summary.repeatWarnings.length, 1);
    assert.equal(summary.repeatWarnings[0].title, "Annie");
    assert.equal(summary.repeatWarnings[0].yearsAgo, 2);
  });

  it("filters catalog shows by quick filter pills", () => {
    const bigShow: CatalogShow = {
      id: 1,
      title: "Newsies",
      licensor: "MTI",
      minimumCast: 50,
      maximumCast: 110,
      vocalDifficulty: 4,
      royaltyEstimate: 6000,
      brandStrength: 5,
      staffingTier: "Main Stage",
      contentTags: [],
      timesProduced: 0,
      lastProducedYear: null,
      lastProducedSeason: null,
    };

    const liteShow: CatalogShow = {
      id: 2,
      title: "Finding Nemo KIDS",
      licensor: "MTI",
      minimumCast: 20,
      maximumCast: 45,
      vocalDifficulty: 2,
      royaltyEstimate: 1500,
      brandStrength: 4,
      staffingTier: "Lite",
      contentTags: ["KIDS"],
      timesProduced: 1,
      lastProducedYear: 2025,
      lastProducedSeason: "Spring 2025",
    };

    assert.equal(matchesCatalogFilter(bigShow, "fits_90"), true);
    assert.equal(matchesCatalogFilter(bigShow, "never_produced"), true);
    assert.equal(matchesCatalogFilter(bigShow, "high_brand"), true);
    assert.equal(matchesCatalogFilter(bigShow, "vocal_easy"), false);
    assert.equal(matchesCatalogFilter(liteShow, "lite_kids"), true);
    assert.equal(matchesCatalogFilter(liteShow, "vocal_easy"), true);
    assert.equal(matchesCatalogFilter(liteShow, "never_produced"), false);
  });

  it("picks active season first when selecting default season", () => {
    assert.equal(
      pickDefaultSeasonId([
        { id: 3, name: "2027-2028", status: "Planning", startDate: null, endDate: null },
        { id: 2, name: "2026-2027", status: "Active", startDate: null, endDate: null },
        { id: 1, name: "2025-2026", status: "Archived", startDate: null, endDate: null },
      ]),
      2
    );
  });
});
