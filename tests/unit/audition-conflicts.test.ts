import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { projectEventConflictLock } from "../../app/lib/audition-conflicts.ts";

describe("TASK-069 audition conflict lock projection", () => {
  it("projects all flag combinations and drops unrelated fields", () => {
    const requiredLocked = projectEventConflictLock({
      id: 1,
      conflictAllowed: false,
      isRequired: true,
      notes: "staff-only-note",
      eventDate: "2026-12-20",
      eventType: "Dress Rehearsal",
    });

    assert.deepEqual(requiredLocked, {
      eventId: 1,
      conflictAllowed: false,
      isRequired: true,
    });
    assert.deepEqual(Object.keys(requiredLocked).sort(), [
      "conflictAllowed",
      "eventId",
      "isRequired",
    ]);

    assert.deepEqual(
      projectEventConflictLock({ id: 2, conflictAllowed: true, isRequired: false }),
      { eventId: 2, conflictAllowed: true, isRequired: false }
    );
  });

  it("applies schema defaults when flags are null or undefined", () => {
    assert.deepEqual(
      projectEventConflictLock({ id: 3, conflictAllowed: null, isRequired: undefined }),
      { eventId: 3, conflictAllowed: true, isRequired: false }
    );
  });
});
