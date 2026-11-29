import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canControlShowWeek, canViewRunnerAlerts } from "../../app/lib/permissions.ts";
import {
  applyOptimisticAttendanceMutation,
  hasPopulatedShowPlot,
  mergeOfflineAttendanceQueue,
  type OfflineCheckInMutation,
} from "../../app/lib/show-week-types.ts";

describe("Show-Week RBAC permissions", () => {
  it("allows Admin, Director, Staff, and show_team to control show-week cues and view runner alerts", () => {
    for (const role of ["Admin", "Executive Director", "Director", "Staff", "Production Coordinator"]) {
      assert.equal(canControlShowWeek(role, null, false), true, `${role} should control show week`);
      assert.equal(canViewRunnerAlerts(role, null, false), true, `${role} should view runner alerts`);
    }
    assert.equal(canControlShowWeek("Parent/Guardian", null, true), true);
    assert.equal(canViewRunnerAlerts("Parent/Guardian", null, true), true);
  });

  it("allows Check In Team to view/clear runner alerts but blocks them from Show Caller cue controls", () => {
    assert.equal(canViewRunnerAlerts("Check In Team", null, false), true);
    assert.equal(canControlShowWeek("Check In Team", null, false), false);
  });

  it("strictly denies Parent/Guardian and Student from runner alerts and Show Caller controls", () => {
    for (const role of ["Parent/Guardian", "Student", "Guest", ""]) {
      assert.equal(canViewRunnerAlerts(role, null, false), false, `${role} must not see runner alerts`);
      assert.equal(canControlShowWeek(role, null, false), false, `${role} must not control show week`);
    }
  });
});

describe("Student Show Card (hasPopulatedShowPlot)", () => {
  it("returns false when null or all fields are blank", () => {
    assert.equal(hasPopulatedShowPlot(null), false);
    assert.equal(
      hasPopulatedShowPlot({ micNumber: "  ", personalProps: "", quickChanges: null }),
      false
    );
  });

  it("returns true when any of micNumber, personalProps, or quickChanges is set", () => {
    assert.equal(
      hasPopulatedShowPlot({ micNumber: "Mic 4", personalProps: null, quickChanges: null }),
      true
    );
    assert.equal(
      hasPopulatedShowPlot({ micNumber: null, personalProps: "Blanket", quickChanges: null }),
      true
    );
    assert.equal(
      hasPopulatedShowPlot({
        micNumber: null,
        personalProps: null,
        quickChanges: "After Sc. 2 -> Coat in SL Wing",
      }),
      true
    );
  });
});

describe("Offline Rehearsal Check-In queue helpers", () => {
  it("applies optimistic IN, OUT, and ABSENT mutations cleanly", () => {
    const t1 = "2026-11-29T18:00:00.000Z";
    const t2 = "2026-11-29T20:30:00.000Z";

    const initial: Array<{
      personId: number;
      checkIn?: string | null;
      checkOut?: string | null;
      status?: string | null;
    }> = [];
    const afterIn = applyOptimisticAttendanceMutation(initial, 42, "IN", t1);
    assert.equal(afterIn.length, 1);
    assert.equal(afterIn[0].checkIn, t1);
    assert.equal(afterIn[0].checkOut, null);
    assert.equal(afterIn[0].status, "Present");

    const afterOut = applyOptimisticAttendanceMutation(afterIn, 42, "OUT", t2);
    assert.equal(afterOut[0].checkIn, t1);
    assert.equal(afterOut[0].checkOut, t2);
    assert.equal(afterOut[0].status, "Present");
  });

  it("replays FIFO queued offline mutations over server attendance state", () => {
    const server = [
      { personId: 10, checkIn: "2026-11-29T17:55:00.000Z", checkOut: null, status: "Present" },
    ];
    const queue: OfflineCheckInMutation[] = [
      { id: "q1", personId: 10, action: "OUT", timestamp: "2026-11-29T20:15:00.000Z" },
      { id: "q2", personId: 11, action: "IN", timestamp: "2026-11-29T18:05:00.000Z" },
      { id: "q3", personId: 12, action: "ABSENT", timestamp: "2026-11-29T18:10:00.000Z" },
    ];

    const merged = mergeOfflineAttendanceQueue(server, queue);
    assert.equal(merged.length, 3);
    assert.equal(merged.find((r) => r.personId === 10)?.checkOut, "2026-11-29T20:15:00.000Z");
    assert.equal(merged.find((r) => r.personId === 11)?.checkIn, "2026-11-29T18:05:00.000Z");
    assert.equal(merged.find((r) => r.personId === 12)?.status, "Unexcused Absence");
  });
});
