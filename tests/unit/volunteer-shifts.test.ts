import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addMonthsToIsoDate,
  computeVolunteerCoverageRollup,
  doShiftsOverlap,
  evaluateBackgroundCheckClearance,
  evaluateVolunteerShiftSignup,
  findOverlappingVolunteerShifts,
  normalizeIsoDate,
  normalizeProductionVolunteerShiftsState,
  normalizeShiftTime,
  normalizeVolunteerClearanceRecord,
  parseShiftIntervalMs,
  sanitizeVolunteerText,
  type BackgroundCheckEvaluation,
  type VolunteerShift,
  type VolunteerSignup,
} from "../../app/lib/volunteer-shifts-helpers.ts";

function makeShift(overrides: Partial<VolunteerShift> = {}): VolunteerShift {
  return {
    id: "shift-1",
    roleName: "Backstage Chaperone",
    shiftDate: "2026-11-14",
    startTime: "18:00",
    endTime: "21:00",
    location: "Greenroom",
    capacity: 2,
    allowWaitlist: true,
    requiresBackgroundCheck: true,
    notes: "",
    ...overrides,
  };
}

describe("Milestone G1: Background-check clearance evaluation", () => {
  const today = "2026-11-01";

  it("evaluates cleared, expiring-soon, expired, pending, missing, and revoked statuses", () => {
    // Cleared (valid for 12 months -> expires 2027-06-01)
    const cleared = evaluateBackgroundCheckClearance({
      record: { state: "cleared", clearedDate: "2026-06-01" },
      referenceDate: today,
      targetShiftDate: "2026-11-14",
      validityMonths: 12,
    });
    assert.equal(cleared.status, "cleared");
    assert.equal(cleared.isEligibleForGatedShift, true);
    assert.equal(cleared.effectiveExpiresDate, "2027-06-01");
    assert.equal(cleared.expiresBeforeShift, false);

    // Expiring soon (valid today and through 2026-11-14, expires 2026-11-20 = 19 days from 2026-11-01)
    const expiringSoon = evaluateBackgroundCheckClearance({
      record: { state: "cleared", clearedDate: "2025-11-20" },
      referenceDate: today,
      targetShiftDate: "2026-11-14",
      validityMonths: 12,
      expiringSoonDays: 30,
    });
    assert.equal(expiringSoon.status, "expiring-soon");
    assert.equal(expiringSoon.isEligibleForGatedShift, true);
    assert.equal(expiringSoon.daysUntilExpiration, 19);

    // Expired before today
    const expired = evaluateBackgroundCheckClearance({
      record: { state: "cleared", clearedDate: "2025-10-01" },
      referenceDate: today,
      targetShiftDate: "2026-11-14",
      validityMonths: 12,
    });
    assert.equal(expired.status, "expired");
    assert.equal(expired.isEligibleForGatedShift, false);
    assert.ok((expired.daysUntilExpiration ?? 0) < 0);

    // Valid today (2026-11-01), expires 2026-11-10 -> BEFORE shift on 2026-11-14!
    const expiresBeforeShift = evaluateBackgroundCheckClearance({
      record: { state: "cleared", clearedDate: "2025-11-10" },
      referenceDate: today,
      targetShiftDate: "2026-11-14",
      validityMonths: 12,
    });
    assert.equal(expiresBeforeShift.status, "expired");
    assert.equal(expiresBeforeShift.isEligibleForGatedShift, false);
    assert.equal(expiresBeforeShift.expiresBeforeShift, true);
    assert.match(expiresBeforeShift.reason, /before the shift on 2026-11-14/);

    // 24-month validity window makes the same 2025-11-10 check valid through 2027-11-10
    const cleared24m = evaluateBackgroundCheckClearance({
      record: { state: "cleared", clearedDate: "2025-11-10" },
      referenceDate: today,
      targetShiftDate: "2026-11-14",
      validityMonths: 24,
    });
    assert.equal(cleared24m.status, "cleared");
    assert.equal(cleared24m.isEligibleForGatedShift, true);
    assert.equal(cleared24m.effectiveExpiresDate, "2027-11-10");

    // Pending
    const pending = evaluateBackgroundCheckClearance({
      record: { state: "pending" },
      referenceDate: today,
      targetShiftDate: "2026-11-14",
    });
    assert.equal(pending.status, "pending");
    assert.equal(pending.isEligibleForGatedShift, false);

    // Missing
    const missing = evaluateBackgroundCheckClearance({
      record: null,
      legacyBackgroundCheckDate: null,
      referenceDate: today,
      targetShiftDate: "2026-11-14",
    });
    assert.equal(missing.status, "missing");
    assert.equal(missing.isEligibleForGatedShift, false);

    // Revoked (even with a recent clearedDate)
    const revoked = evaluateBackgroundCheckClearance({
      record: { state: "revoked", clearedDate: "2026-10-01" },
      referenceDate: today,
      targetShiftDate: "2026-11-14",
    });
    assert.equal(revoked.status, "revoked");
    assert.equal(revoked.isEligibleForGatedShift, false);

    // Month arithmetic handles leap year / end-of-month clamping
    assert.equal(addMonthsToIsoDate("2024-02-29", 12), "2025-02-28");
  });
});

describe("Milestone G1: Shift gating, overlap detection, and capacity/waitlist enforcement", () => {
  const clearedEval: BackgroundCheckEvaluation = {
    status: "cleared",
    isEligibleForGatedShift: true,
    clearedDate: "2026-06-01",
    effectiveExpiresDate: "2027-06-01",
    daysUntilExpiration: 212,
    expiresBeforeShift: false,
    reason: "Cleared through 2027-06-01.",
  };

  const missingEval: BackgroundCheckEvaluation = {
    status: "missing",
    isEligibleForGatedShift: false,
    clearedDate: null,
    effectiveExpiresDate: null,
    daysUntilExpiration: null,
    expiresBeforeShift: false,
    reason: "No background check clearance on file.",
  };

  it("blocks gated shifts without valid clearance and allows non-gated shifts", () => {
    const gatedShift = makeShift({
      id: "gated-1",
      roleName: "Dressing Room Monitor",
      requiresBackgroundCheck: true,
    });
    const openShift = makeShift({
      id: "open-1",
      roleName: "Lobby Usher",
      requiresBackgroundCheck: false,
    });

    const blocked = evaluateVolunteerShiftSignup({
      shift: gatedShift,
      personId: 10,
      clearance: missingEval,
      allShifts: [gatedShift, openShift],
      allSignups: [],
    });
    assert.equal(blocked.eligible, false);
    if (!blocked.eligible) {
      assert.equal(blocked.code, "background_check_required");
      assert.equal(blocked.clearanceStatus, "missing");
    }

    const allowedOpen = evaluateVolunteerShiftSignup({
      shift: openShift,
      personId: 10,
      clearance: missingEval,
      allShifts: [gatedShift, openShift],
      allSignups: [],
    });
    assert.equal(allowedOpen.eligible, true);
    if (allowedOpen.eligible) {
      assert.equal(allowedOpen.targetStatus, "confirmed");
    }
  });

  it("detects overlapping shifts including midnight-crossing shifts while allowing adjacent shifts", () => {
    const evening = makeShift({
      id: "s-eve",
      roleName: "Greenroom Lead",
      shiftDate: "2026-11-14",
      startTime: "17:00",
      endTime: "19:00",
    });
    const adjacent = makeShift({
      id: "s-adj",
      roleName: "Backstage Chaperone",
      shiftDate: "2026-11-14",
      startTime: "19:00",
      endTime: "21:30",
    });
    const overlapping = makeShift({
      id: "s-ovl",
      roleName: "Dressing Room Monitor",
      shiftDate: "2026-11-14",
      startTime: "18:30",
      endTime: "20:00",
    });
    const overnight = makeShift({
      id: "s-night",
      roleName: "Set Strike",
      shiftDate: "2026-11-14",
      startTime: "22:00",
      endTime: "01:00",
      requiresBackgroundCheck: false,
    });
    const earlyNextDay = makeShift({
      id: "s-next",
      roleName: "Load-Out",
      shiftDate: "2026-11-15",
      startTime: "00:30",
      endTime: "02:00",
      requiresBackgroundCheck: false,
    });

    assert.equal(doShiftsOverlap(evening, adjacent), false);
    assert.equal(doShiftsOverlap(evening, overlapping), true);
    assert.equal(doShiftsOverlap(overnight, earlyNextDay), true);

    const existingSignups: VolunteerSignup[] = [
      {
        id: "su-1",
        shiftId: evening.id,
        personId: 42,
        status: "confirmed",
        signedUpAt: "2026-11-01T12:00:00Z",
      },
    ];

    // Adjacent shift is allowed
    assert.equal(
      findOverlappingVolunteerShifts(adjacent, [evening, adjacent], existingSignups, 42).length,
      0
    );

    // Overlapping shift is rejected with time_conflict
    const conflictRes = evaluateVolunteerShiftSignup({
      shift: overlapping,
      personId: 42,
      clearance: clearedEval,
      allShifts: [evening, overlapping],
      allSignups: existingSignups,
    });
    assert.equal(conflictRes.eligible, false);
    if (!conflictRes.eligible) {
      assert.equal(conflictRes.code, "time_conflict");
      assert.deepEqual(conflictRes.conflictingShiftIds, [evening.id]);
    }
  });

  it("enforces capacity limits, waitlist fallback, zero-capacity edge cases, and duplicate prevention", () => {
    const fullWithWaitlist = makeShift({ id: "s-cap", capacity: 1, allowWaitlist: true });
    const fullNoWaitlist = makeShift({ id: "s-cap-no", capacity: 1, allowWaitlist: false });
    const zeroCapNoWaitlist = makeShift({ id: "s-zero", capacity: 0, allowWaitlist: false });
    const zeroCapWaitlist = makeShift({ id: "s-zero-wl", capacity: 0, allowWaitlist: true });

    const signups: VolunteerSignup[] = [
      {
        id: "su-1",
        shiftId: fullWithWaitlist.id,
        personId: 1,
        status: "confirmed",
        signedUpAt: "2026-11-01T12:00:00Z",
      },
      {
        id: "su-2",
        shiftId: fullNoWaitlist.id,
        personId: 1,
        status: "confirmed",
        signedUpAt: "2026-11-01T12:00:00Z",
      },
    ];

    // Already signed up
    const dup = evaluateVolunteerShiftSignup({
      shift: fullWithWaitlist,
      personId: 1,
      clearance: clearedEval,
      allShifts: [fullWithWaitlist],
      allSignups: signups,
    });
    assert.equal(dup.eligible, false);
    if (!dup.eligible) assert.equal(dup.code, "already_signed_up");

    // Full shift with waitlist -> waitlisted
    const wl = evaluateVolunteerShiftSignup({
      shift: fullWithWaitlist,
      personId: 2,
      clearance: clearedEval,
      allShifts: [fullWithWaitlist],
      allSignups: signups,
    });
    assert.equal(wl.eligible, true);
    if (wl.eligible) assert.equal(wl.targetStatus, "waitlisted");

    // Full shift without waitlist -> rejected
    const fullReject = evaluateVolunteerShiftSignup({
      shift: fullNoWaitlist,
      personId: 2,
      clearance: clearedEval,
      allShifts: [fullNoWaitlist],
      allSignups: signups,
    });
    assert.equal(fullReject.eligible, false);
    if (!fullReject.eligible) assert.equal(fullReject.code, "shift_full");

    // Zero capacity shifts
    const zeroReject = evaluateVolunteerShiftSignup({
      shift: zeroCapNoWaitlist,
      personId: 2,
      clearance: clearedEval,
      allShifts: [zeroCapNoWaitlist],
      allSignups: [],
    });
    assert.equal(zeroReject.eligible, false);

    const zeroWl = evaluateVolunteerShiftSignup({
      shift: zeroCapWaitlist,
      personId: 2,
      clearance: clearedEval,
      allShifts: [zeroCapWaitlist],
      allSignups: [],
    });
    assert.equal(zeroWl.eligible, true);
    if (zeroWl.eligible) assert.equal(zeroWl.targetStatus, "waitlisted");
  });

  it("computes coverage and compliance rollups accurately", () => {
    const s1 = makeShift({ id: "s1", capacity: 2, requiresBackgroundCheck: true });
    const s2 = makeShift({ id: "s2", capacity: 2, requiresBackgroundCheck: false });
    const signups: VolunteerSignup[] = [
      { id: "u1", shiftId: "s1", personId: 1, status: "confirmed", signedUpAt: "2026-11-01" },
      { id: "u2", shiftId: "s1", personId: 2, status: "confirmed", signedUpAt: "2026-11-01" },
      { id: "u3", shiftId: "s1", personId: 3, status: "waitlisted", signedUpAt: "2026-11-01" },
      { id: "u4", shiftId: "s2", personId: 4, status: "confirmed", signedUpAt: "2026-11-01" },
    ];
    const clearances = new Map<number, BackgroundCheckEvaluation>([
      [1, clearedEval],
      [2, missingEval], // e.g., later revoked/expired on gated shift
      [4, missingEval], // open shift -> still compliant!
    ]);

    const rollup = computeVolunteerCoverageRollup({
      shifts: [s1, s2],
      signups,
      clearancesByPersonId: clearances,
    });
    assert.equal(rollup.totalShifts, 2);
    assert.equal(rollup.gatedShiftsCount, 1);
    assert.equal(rollup.openShiftsCount, 1);
    assert.equal(rollup.totalCapacity, 4);
    assert.equal(rollup.totalConfirmed, 3);
    assert.equal(rollup.totalWaitlisted, 1);
    assert.equal(rollup.openSlots, 1);
    assert.equal(rollup.fillRatePercent, 75);
    assert.equal(rollup.fullyStaffedShiftsCount, 1);
    assert.equal(rollup.understaffedShiftsCount, 1);
    assert.equal(rollup.compliantConfirmedCount, 2);
    assert.equal(rollup.nonCompliantConfirmedCount, 1);

    // Malformed state and clearance normalization
    const normState = normalizeProductionVolunteerShiftsState("invalid");
    assert.equal(normState.validityMonths, 12);
    assert.deepEqual(normState.shifts, []);

    const normClearance = normalizeVolunteerClearanceRecord(7, null, "2026-05-01");
    assert.equal(normClearance.state, "cleared");
    assert.equal(normClearance.clearedDate, "2026-05-01");
  });
});

describe("Milestone G1: Permission guards and Drizzle column projections", () => {
  it("enforces enforcePagePermission before data reads on the volunteer shifts page", () => {
    const pageSource = readFileSync(
      new URL(
        "../../app/[tenant]/(main)/production/[id]/volunteers/page.tsx",
        import.meta.url
      ),
      "utf8"
    );
    assert.match(pageSource, /from\s+["']@\/app\/lib\/page-access["']/);
    const guardIdx = pageSource.indexOf("enforcePagePermission(");
    const permIdx = pageSource.indexOf('"manage_committees"', guardIdx);
    const readIdx = pageSource.indexOf("getVolunteerShiftsDashboardPg(");
    assert.ok(guardIdx > 0, "Volunteer shifts page must call enforcePagePermission");
    assert.ok(permIdx > guardIdx, "Volunteer shifts page must check manage_committees");
    assert.ok(
      readIdx > permIdx,
      "enforcePagePermission must execute before loading volunteer shift data"
    );
  });

  it("guards volunteer server actions and API route with requirePermission and avoids sensitive SSN columns", () => {
    const actionsSource = readFileSync(
      new URL("../../app/actions/volunteer-shifts.ts", import.meta.url),
      "utf8"
    );
    assert.match(actionsSource, /from\s+["']@\/app\/lib\/auth-guard["']/);
    assert.ok(actionsSource.includes("requirePermission("));

    const routeSource = readFileSync(
      new URL("../../app/api/volunteers/shifts/route.ts", import.meta.url),
      "utf8"
    );
    assert.match(routeSource, /from\s+["']@\/app\/lib\/auth-guard["']/);
    assert.ok(routeSource.includes("requirePermission("));

    const repoSource = readFileSync(
      new URL("../../app/lib/db/volunteer-shifts-repo.ts", import.meta.url),
      "utf8"
    );
    // Uses explicit column projections instead of bare `.select()`
    assert.equal(repoSource.includes(".select()"), false);
    assert.equal(repoSource.includes("schema.people.passwordHash"), false);
    assert.equal(repoSource.includes("schema.people.medicalNotes"), false);
  });
});

describe("Milestone G1 volunteer helper leftovers", () => {
  it("sanitizes volunteer text and normalizes ISO dates", () => {
    assert.equal(sanitizeVolunteerText("<b>Usher</b>"), "Usher");
    assert.equal(sanitizeVolunteerText(""), "");
    assert.equal(sanitizeVolunteerText("abcdef", 4).endsWith("…"), true);
    assert.equal(normalizeIsoDate("2026-02-30"), null);
    assert.equal(normalizeIsoDate("2026-05-14T18:00:00Z"), "2026-05-14");
    assert.equal(normalizeIsoDate("not-a-date"), null);
    assert.equal(addMonthsToIsoDate("2026-01-31", 1), "2026-02-28");
    assert.equal(normalizeShiftTime("9:05"), "09:05");
    assert.equal(normalizeShiftTime("24:00"), "24:00");
    assert.equal(normalizeShiftTime("25:00"), null);
  });

  it("parses overnight shift intervals and uses evaluateForShift in rollups", () => {
    const overnight = parseShiftIntervalMs({
      shiftDate: "2026-11-14",
      startTime: "22:00",
      endTime: "01:00",
    });
    assert.ok(overnight);
    assert.ok((overnight?.endMs ?? 0) > (overnight?.startMs ?? 0));
    assert.equal(
      parseShiftIntervalMs({ shiftDate: "bad", startTime: "22:00", endTime: "01:00" }),
      null
    );

    const gated = makeShift({ id: "g1", requiresBackgroundCheck: true, capacity: 1 });
    const rollup = computeVolunteerCoverageRollup({
      shifts: [gated],
      signups: [
        { id: "u1", shiftId: "g1", personId: 9, status: "confirmed", signedUpAt: "2026-11-01" },
      ],
      clearancesByPersonId: new Map(),
      evaluateForShift: () => ({
        status: "cleared",
        isEligibleForGatedShift: true,
        clearedDate: "2026-06-01",
        effectiveExpiresDate: "2027-06-01",
        daysUntilExpiration: 212,
        expiresBeforeShift: false,
        reason: "Cleared through 2027-06-01.",
      }),
    });
    assert.equal(rollup.compliantConfirmedCount, 1);
  });

  it("normalizes stored shifts, signups, and clearance records", () => {
    const state = normalizeProductionVolunteerShiftsState({
      validityMonths: 6,
      expiringSoonDays: 10,
      shifts: [
        {
          id: "s1",
          roleName: "Lobby Usher",
          shiftDate: "2026-11-14",
          startTime: "18:00",
          endTime: "21:00",
          capacity: 2,
        },
      ],
      signups: [
        { id: "u1", shiftId: "s1", personId: 3, status: "waitlisted", signedUpAt: "2026-11-01" },
      ],
    });
    assert.equal(state.validityMonths, 6);
    assert.equal(state.shifts.length, 1);
    assert.equal(state.signups[0]?.status, "waitlisted");

    const pending = normalizeVolunteerClearanceRecord(3, { state: "pending" }, null);
    assert.equal(pending.state, "pending");
    const revoked = evaluateBackgroundCheckClearance({
      record: { state: "revoked" },
      referenceDate: "2026-11-01",
    });
    assert.equal(revoked.status, "revoked");
  });
});
