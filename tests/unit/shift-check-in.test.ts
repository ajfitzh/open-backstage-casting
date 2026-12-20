import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeAttendanceTransition,
  parseCheckInPayload,
} from "../../app/lib/shift-check-in.ts";

describe("TASK-060 shift check-in payload & transitions", () => {
  it("parses valid check_in, check_out, and undo payloads", () => {
    const checkIn = parseCheckInPayload({
      eventId: 10,
      subjectPersonId: 42,
      action: "check_in",
    });
    assert.deepEqual(checkIn, {
      ok: true,
      data: { eventId: 10, subjectPersonId: 42, action: "check_in" },
    });

    const undo = parseCheckInPayload({
      eventId: 10,
      subjectPersonId: 42,
      action: "undo",
      reversesAuditId: 99,
    });
    assert.deepEqual(undo, {
      ok: true,
      data: { eventId: 10, subjectPersonId: 42, action: "undo", reversesAuditId: 99 },
    });
  });

  it("rejects invalid actions and undo without reversesAuditId", () => {
    assert.equal(
      parseCheckInPayload({ eventId: 10, subjectPersonId: 42, action: "undo" }).ok,
      false
    );
    assert.equal(
      parseCheckInPayload({ eventId: 10, subjectPersonId: 42, action: "delete" }).ok,
      false
    );
    assert.equal(parseCheckInPayload(null).ok, false);
  });

  it("makes repeated check_in and check_out idempotent", () => {
    const now = "2026-12-20T14:00:00.000Z";
    const firstIn = computeAttendanceTransition(null, "check_in", now);
    assert.equal(firstIn.noOp, false);
    assert.equal(firstIn.status, "checked_in");
    assert.equal(firstIn.checkInTime, now);

    const dupIn = computeAttendanceTransition(firstIn, "check_in", "2026-12-20T14:05:00.000Z");
    assert.equal(dupIn.noOp, true);
    assert.equal(dupIn.checkInTime, now);

    const firstOut = computeAttendanceTransition(firstIn, "check_out", "2026-12-20T15:00:00.000Z");
    assert.equal(firstOut.noOp, false);
    assert.equal(firstOut.status, "checked_out");

    const dupOut = computeAttendanceTransition(firstOut, "check_out", "2026-12-20T15:05:00.000Z");
    assert.equal(dupOut.noOp, true);
  });

  it("reverses check_in and check_out on undo without noOp", () => {
    const undoIn = computeAttendanceTransition(
      { status: "checked_in", checkInTime: "2026-12-20T14:00:00.000Z", checkOutTime: null },
      "undo",
      "2026-12-20T14:01:00.000Z",
      "check_in"
    );
    assert.equal(undoIn.noOp, false);
    assert.equal(undoIn.status, "absent");
    assert.equal(undoIn.checkInTime, null);

    const undoOut = computeAttendanceTransition(
      {
        status: "checked_out",
        checkInTime: "2026-12-20T14:00:00.000Z",
        checkOutTime: "2026-12-20T15:00:00.000Z",
      },
      "undo",
      "2026-12-20T15:01:00.000Z",
      "check_out"
    );
    assert.equal(undoOut.noOp, false);
    assert.equal(undoOut.status, "checked_in");
    assert.equal(undoOut.checkOutTime, null);
  });
});
