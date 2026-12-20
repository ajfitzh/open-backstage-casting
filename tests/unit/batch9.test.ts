import test from "node:test";
import assert from "node:assert/strict";
import {
  filterCuesByDepartment,
  parseTeacherRollCallBody,
  sortBlockingBeats,
  summarizeRentalStatus,
} from "../../app/lib/batch9.ts";

test("sortBlockingBeats orders beats by timestamp then id", () => {
  const sorted = sortBlockingBeats([
    { id: 2, label: "Exit", timestampSec: 40, positions: [] },
    { id: 1, label: "Enter", timestampSec: 10, positions: [] },
  ]);
  assert.deepEqual(
    sorted.map((b) => b.label),
    ["Enter", "Exit"]
  );
});

test("filterCuesByDepartment filters and orders cues", () => {
  const cues = filterCuesByDepartment(
    [
      { id: 1, cueNumber: "LX 2", department: "lighting", timestampSec: 30, note: "Fade" },
      { id: 2, cueNumber: "SQ 1", department: "sound", timestampSec: 10, note: "Sting" },
    ],
    "lighting"
  );
  assert.equal(cues.length, 1);
  assert.equal(cues[0].cueNumber, "LX 2");
});

test("parseTeacherRollCallBody validates classId and marks", () => {
  const ok = parseTeacherRollCallBody({
    classId: 5,
    entries: [{ studentId: 12, mark: "present" }],
  });
  assert.equal(ok.ok, true);
  assert.equal(parseTeacherRollCallBody({ classId: 0, entries: [] }).ok, false);
  assert.equal(
    parseTeacherRollCallBody({ classId: 5, entries: [{ studentId: 1, mark: "skip" }] }).ok,
    false
  );
});

test("summarizeRentalStatus computes counts", () => {
  const summary = summarizeRentalStatus([
    { id: 1, label: "Cape", pickedUp: true, returned: false },
    { id: 2, label: "Hat", pickedUp: true, returned: true },
    { id: 3, label: "Boots", pickedUp: false, returned: false },
  ]);
  assert.deepEqual(summary, { total: 3, pickedUp: 2, returned: 1, outstanding: 1 });
});
