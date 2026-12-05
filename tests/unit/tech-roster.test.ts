import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TECH_DUTY_ROLES,
  buildTechRosterMatrix,
  cloneEventAssignments,
  exportTechRosterCsv,
  formatTechRosterPlainText,
  type ProductionTechRosterConfig,
  type TechRosterEventInput,
} from "../../app/lib/tech-roster-helpers.ts";
import {
  addCustomTechRoleSchema,
  cloneTechEventRosterSchema,
  saveTechDutySlotSchema,
} from "../../app/lib/action-schemas.ts";

describe("B5: Tech Week Shift & Booth Duty Roster", () => {
  const sampleEvents: TechRosterEventInput[] = [
    {
      id: 10,
      eventDate: "2027-04-02",
      startTime: "18:00",
      endTime: "21:30",
      eventType: "Opening Night",
      notes: "",
    },
    {
      id: 11,
      eventDate: "2027-04-03",
      startTime: "13:00",
      endTime: "16:30",
      eventType: "Saturday Matinee",
      notes: "",
    },
  ];

  it("computes coverage math, detects double-bookings and critical gaps, and tallies crew workload", () => {
    const config: ProductionTechRosterConfig = {
      customRoles: ["Fog Operator"],
      byEventId: {
        "10": {
          "Stage Manager": { personId: 1, personName: "Jordan Lee", confirmed: true },
          "Sound / A1": { personId: 2, personName: "Alex Rivera", confirmed: true },
          // Double-booked Alex on Spot 1 for same event!
          "Spot 1": { personId: 2, personName: "Alex Rivera", confirmed: false },
          // Lights / LX intentionally left open -> critical gap!
        },
        "11": {
          "Stage Manager": { personId: 1, personName: "Jordan Lee", confirmed: false },
          "Sound / A1": { personId: 2, personName: "Alex Rivera", confirmed: true },
          "Lights / LX": { personId: 3, personName: "Taylor Kim", confirmed: true },
        },
      },
    };

    const matrix = buildTechRosterMatrix({ events: sampleEvents, config });

    // 10 default roles + 1 custom role = 11 roles x 2 events = 22 total slots
    assert.equal(matrix.roles.length, DEFAULT_TECH_DUTY_ROLES.length + 1);
    assert.equal(matrix.summary.totalSlots, 22);
    assert.equal(matrix.summary.filledSlots, 6);
    assert.equal(matrix.summary.confirmedSlots, 4);
    assert.equal(matrix.summary.coveragePct, Math.round((6 / 22) * 100));

    // Only Lights / LX on Event 10 is an unfilled critical role
    assert.equal(matrix.summary.unfilledCriticalCount, 1);
    assert.equal(matrix.criticalGaps[0].eventId, 10);
    assert.equal(matrix.criticalGaps[0].role, "Lights / LX");

    // Alex Rivera double-booked on Event 10
    assert.equal(matrix.summary.doubleBookingCount, 1);
    assert.equal(matrix.doubleBookings[0].personName, "Alex Rivera");
    assert.deepEqual(matrix.doubleBookings[0].roles, ["Sound / A1", "Spot 1"]);

    // Workload sorted descending: Alex (3), Jordan (2), Taylor (1)
    assert.equal(matrix.workload[0].name, "Alex Rivera");
    assert.equal(matrix.workload[0].totalShifts, 3);
    assert.equal(matrix.workload[1].name, "Jordan Lee");
    assert.equal(matrix.workload[1].totalShifts, 2);
    assert.equal(matrix.workload[2].name, "Taylor Kim");
    assert.equal(matrix.workload[2].totalShifts, 1);
  });

  it("clones booth assignments from a previous performance with confirmed reset to false and exports CSV/text", () => {
    const initial: ProductionTechRosterConfig = {
      customRoles: [],
      byEventId: {
        "10": {
          "Stage Manager": { personId: 1, personName: "Jordan Lee", confirmed: true },
          "Sound / A1": { personId: 2, personName: "Alex Rivera", confirmed: true },
          "Lights / LX": { personId: 3, personName: "Taylor Kim", confirmed: true },
        },
      },
    };

    const cloned = cloneEventAssignments(initial, 10, 11);
    assert.equal(cloned.byEventId["11"]["Stage Manager"].personName, "Jordan Lee");
    assert.equal(cloned.byEventId["11"]["Stage Manager"].confirmed, false);
    assert.equal(cloned.byEventId["11"]["Lights / LX"].personName, "Taylor Kim");

    const matrix = buildTechRosterMatrix({ events: sampleEvents, config: cloned });
    assert.equal(matrix.summary.unfilledCriticalCount, 0);

    const csv = exportTechRosterCsv(matrix);
    const lines = csv.split("\n");
    assert.equal(lines[0], "Event / Date,Call Time,Role,Assigned Crew,Confirmed Status,Notes");
    assert.equal(lines.length, 1 + 2 * DEFAULT_TECH_DUTY_ROLES.length);
    assert.match(csv, /Jordan Lee,CONFIRMED/);
    assert.match(csv, /Jordan Lee,PENDING/);

    const text = formatTechRosterPlainText(matrix, "Newsies");
    assert.match(text, /TECH WEEK & BOOTH DUTY ROSTER — Newsies/);
    assert.match(text, /Stage Manager: Jordan Lee \[CONFIRMED\]/);
  });

  it("validates tech roster Zod schemas", () => {
    assert.equal(
      saveTechDutySlotSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 5,
        eventId: 10,
        roleName: "Sound / A1",
        personId: 2,
        personName: "Alex Rivera",
        confirmed: true,
      }).success,
      true
    );

    assert.equal(
      addCustomTechRoleSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 5,
        roleName: "Fog Operator",
      }).success,
      true
    );

    assert.equal(
      addCustomTechRoleSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 5,
        roleName: "   ",
      }).success,
      false
    );

    assert.equal(
      cloneTechEventRosterSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 5,
        sourceEventId: 10,
        targetEventId: 11,
      }).success,
      true
    );
  });
});
