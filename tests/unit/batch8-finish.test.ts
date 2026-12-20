import test from "node:test";
import assert from "node:assert/strict";
import {
  formatAttendanceCsv,
  parseCommitteeTaskCreate,
  parseConflictReviewDecision,
  parseEventEditPatch,
} from "../../app/lib/batch8-finish.ts";

test("parseEventEditPatch validates event fields and conflict policy", () => {
  const ok = parseEventEditPatch({
    eventDate: "2026-12-21",
    startTime: "18:00",
    conflictAllowed: false,
    isRequired: true,
  });
  assert.deepEqual(ok, {
    ok: true,
    data: {
      eventDate: "2026-12-21",
      startTime: "18:00",
      conflictAllowed: false,
      isRequired: true,
    },
  });

  assert.equal(parseEventEditPatch({ eventDate: "12/21/2026" }).ok, false);
  assert.equal(parseEventEditPatch({ conflictAllowed: "no" }).ok, false);
});

test("formatAttendanceCsv escapes commas and quotes", () => {
  const csv = formatAttendanceCsv([
    {
      eventId: 1,
      eventDate: "2026-12-21",
      eventType: 'Rehearsal, "Full Cast"',
      presentCount: 20,
      absentCount: 2,
    },
  ]);
  assert.equal(
    csv,
    'eventId,eventDate,eventType,presentCount,absentCount\n1,2026-12-21,"Rehearsal, ""Full Cast""",20,2'
  );
});

test("parseConflictReviewDecision validates allowed statuses", () => {
  assert.deepEqual(parseConflictReviewDecision({ status: "approved", note: "  OK  " }), {
    ok: true,
    status: "approved",
    note: "OK",
  });
  assert.equal(parseConflictReviewDecision({ status: "maybe" }).ok, false);
});

test("parseCommitteeTaskCreate validates required fields", () => {
  const ok = parseCommitteeTaskCreate({
    committeeName: "  Costumes  ",
    title: "  Hem Act 2 cloaks  ",
    dueDate: "2026-12-24",
  });
  assert.deepEqual(ok, {
    ok: true,
    data: {
      committeeName: "Costumes",
      title: "Hem Act 2 cloaks",
      dueDate: "2026-12-24",
    },
  });
  assert.equal(parseCommitteeTaskCreate({ committeeName: "", title: "Hem" }).ok, false);
});
