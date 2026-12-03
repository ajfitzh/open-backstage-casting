import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  countDistinctPersonIds,
  distinctCastSizeByProduction,
  planHistoricalCastSizeBackfill,
  resolveProductionCastSize,
  summarizeHistoricalCastSizeBackfill,
  type HistoricalCastSizeSource,
} from "../../app/lib/cast-size.ts";

describe("distinct cast size", () => {
  it("counts a person once when they hold several roles and ignores unfilled roles", () => {
    assert.equal(countDistinctPersonIds([1, 1, 2, null, undefined, 0, -3]), 2);

    // Les Miserables School Edition shape: 246 role rows, 75 people, plus an empty slot.
    const rows = [];
    for (let i = 0; i < 246; i++) {
      rows.push({ productionId: 55, personId: (i % 75) + 1 });
    }
    rows.push({ productionId: 55, personId: null });
    rows.push({ productionId: 55, personId: undefined });

    // The same person in another production is a separate cast.
    rows.push({ productionId: 58, personId: 1 });
    rows.push({ productionId: 58, personId: 1 });
    rows.push({ productionId: 58, personId: 80 });

    // A production whose roles were imported without people does not count.
    rows.push({ productionId: 900, personId: null });

    const counts = distinctCastSizeByProduction(rows);
    assert.equal(counts.get(55), 75);
    assert.equal(counts.get(58), 2);
    assert.equal(counts.has(900), false);
  });

  it("prefers the live distinct count and falls back to historical only when nobody is assigned", () => {
    assert.equal(resolveProductionCastSize(179, null), 179);
    assert.equal(resolveProductionCastSize(75, 246), 75);
    assert.equal(resolveProductionCastSize(42, 42), 42);
    assert.equal(resolveProductionCastSize(0, 57), 57);
    assert.equal(resolveProductionCastSize(0, null), null);
    assert.equal(resolveProductionCastSize(0, 0), null);
  });
});

describe("historical cast size backfill planner", () => {
  const productions: HistoricalCastSizeSource[] = [
    {
      id: 119,
      title: "A Christmas Carol",
      historicalCastSize: null,
      distinctAssignedPeople: 179,
    },
    {
      id: 57,
      title: "Singin' in the Rain",
      historicalCastSize: 42,
      distinctAssignedPeople: 42,
    },
    {
      id: 55,
      title: "Les Miserables School Edition",
      historicalCastSize: 246,
      distinctAssignedPeople: 75,
    },
    {
      id: 31,
      title: "The Music Man",
      historicalCastSize: 57,
      distinctAssignedPeople: 165,
    },
    {
      id: 900,
      title: "Legacy show without a roster",
      historicalCastSize: 40,
      distinctAssignedPeople: 0,
    },
    {
      id: 901,
      title: "Empty production",
      historicalCastSize: null,
      distinctAssignedPeople: 0,
    },
  ];

  it("plans a distinct-person rewrite only for productions that have a filled roster", () => {
    const changes = planHistoricalCastSizeBackfill(productions);
    assert.deepEqual(
      changes.map((change) => ({ id: change.id, before: change.before, after: change.after })),
      [
        { id: 31, before: 57, after: 165 },
        { id: 55, before: 246, after: 75 },
        { id: 119, before: null, after: 179 },
      ]
    );
  });

  it("summarizes scanned, already-correct, and untouched productions", () => {
    const summary = summarizeHistoricalCastSizeBackfill(productions);
    assert.deepEqual(summary, {
      scanned: 6,
      withFilledAssignments: 4,
      untouchedNoRoster: 2,
      alreadyDistinct: 1,
      wouldUpdate: 3,
    });
    assert.equal(summary.wouldUpdate, planHistoricalCastSizeBackfill(productions).length);
  });

  it("leaves a legacy figure untouched when every assignment person_id is null", () => {
    const counts = distinctCastSizeByProduction([
      { productionId: 12, personId: null },
      { productionId: 12, personId: undefined },
    ]);
    const sources: HistoricalCastSizeSource[] = [
      {
        id: 12,
        title: "Imported roles, no people",
        historicalCastSize: 18,
        distinctAssignedPeople: counts.get(12) ?? 0,
      },
    ];
    assert.deepEqual(planHistoricalCastSizeBackfill(sources), []);
    assert.equal(resolveProductionCastSize(sources[0].distinctAssignedPeople, 18), 18);
  });
});
