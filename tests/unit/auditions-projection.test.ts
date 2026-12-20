import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeSlotAvailability,
  projectAuditionSubmission,
} from "../../app/lib/auditions-projection.ts";

describe("TASK-066 auditions projection", () => {
  it("distinguishes available, full, and overbooked slots", () => {
    assert.deepEqual(computeSlotAvailability(12, 5), {
      capacity: 12,
      bookedCount: 5,
      remaining: 7,
      isFull: false,
    });
    assert.deepEqual(computeSlotAvailability(4, 4), {
      capacity: 4,
      bookedCount: 4,
      remaining: 0,
      isFull: true,
    });
    assert.deepEqual(computeSlotAvailability(4, 6), {
      capacity: 4,
      bookedCount: 6,
      remaining: 0,
      isFull: true,
    });
  });

  it("omits judge scores and internal notes from submission summary", () => {
    const projected = projectAuditionSubmission({
      id: 101,
      productionId: 5,
      performerId: 42,
      slotId: 9,
      auditionDate: "2026-12-20",
      song: "My Song",
      monologue: "My Monologue",
      vocalScore: 9.5,
      actingScore: 8.5,
      stagePresenceScore: 9,
      danceScore: 8,
      adminNotes: "internal-only",
      actingNotes: "internal-only",
      musicNotes: "internal-only",
      choreographyNotes: "internal-only",
    });

    assert.deepEqual(Object.keys(projected).sort(), [
      "auditionDate",
      "id",
      "monologue",
      "performerId",
      "productionId",
      "slotId",
      "song",
    ]);
  });
});
