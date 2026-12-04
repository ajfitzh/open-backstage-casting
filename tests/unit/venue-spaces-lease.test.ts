import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createVenueRentalRateSchema,
  createVenueSpaceSchema,
  deleteVenueRentalRateSchema,
  deleteVenueSpaceSchema,
  saveVenueLeaseMetadataSchema,
  updateVenueRentalRateSchema,
  updateVenueSpaceSchema,
} from "../../app/lib/action-schemas.ts";
import {
  diffDaysUtc,
  evaluateLeaseNoticeAlerts,
  formatCentsUsd,
  inferRentalRateUnitAndCents,
  mapRentalRateInputToColumns,
  normalizeVenueLeases,
  parseIsoDateUtc,
} from "../../app/lib/venue-lease-helpers.ts";

describe("venue spaces & rental rates Zod schemas", () => {
  it("accepts valid space create/update/delete payloads", () => {
    const createRes = createVenueSpaceSchema.safeParse({
      tenant: "cytf",
      venueId: 12,
      name: "Fellowship Hall",
      capacity: 120,
      notes: "Marley floor, upright piano, portable PA",
      squareFootage: 2400,
    });
    assert.equal(createRes.success, true);

    const updateRes = updateVenueSpaceSchema.safeParse({
      tenant: "cytf",
      spaceId: 5,
      name: "Room 204",
      capacity: null,
      notes: "",
    });
    assert.equal(updateRes.success, true);

    const deleteRes = deleteVenueSpaceSchema.safeParse({ tenant: "cytf", spaceId: 5 });
    assert.equal(deleteRes.success, true);
  });

  it("rejects malformed space payloads", () => {
    assert.equal(
      createVenueSpaceSchema.safeParse({
        tenant: "cytf",
        venueId: -1,
        name: "Hall",
      }).success,
      false
    );
    assert.equal(
      createVenueSpaceSchema.safeParse({
        tenant: "cytf",
        venueId: 12,
        name: "   ",
      }).success,
      false
    );
    assert.equal(
      createVenueSpaceSchema.safeParse({
        tenant: "cytf",
        venueId: 12,
        name: "Hall",
        capacity: -10,
      }).success,
      false
    );
    assert.equal(
      updateVenueSpaceSchema.safeParse({
        tenant: "cytf",
        spaceId: 5,
        name: "Hall",
        notes: "x".repeat(501),
      }).success,
      false
    );
  });

  it("accepts valid rental rate payloads and rejects invalid unitType or negative cents", () => {
    const okCreate = createVenueRentalRateSchema.safeParse({
      tenant: "cytf",
      venueId: 12,
      name: "Rehearsal Classroom",
      unitType: "hourly",
      rateCents: 7500,
      spaceId: 3,
    });
    assert.equal(okCreate.success, true);

    const okUpdate = updateVenueRentalRateSchema.safeParse({
      tenant: "cytf",
      rateId: 9,
      name: "Show Weekend Package",
      unitType: "weekend",
      rateCents: 250000,
      spaceId: null,
    });
    assert.equal(okUpdate.success, true);

    const okDelete = deleteVenueRentalRateSchema.safeParse({ tenant: "cytf", rateId: 9 });
    assert.equal(okDelete.success, true);

    assert.equal(
      createVenueRentalRateSchema.safeParse({
        tenant: "cytf",
        venueId: 12,
        name: "Bad Unit",
        unitType: "monthly",
        rateCents: 5000,
      }).success,
      false
    );
    assert.equal(
      createVenueRentalRateSchema.safeParse({
        tenant: "cytf",
        venueId: 12,
        name: "Negative Rate",
        unitType: "flat",
        rateCents: -100,
      }).success,
      false
    );
    assert.equal(
      createVenueRentalRateSchema.safeParse({
        tenant: "cytf",
        venueId: 12,
        name: "Fractional Cents",
        unitType: "hourly",
        rateCents: 75.5,
      }).success,
      false
    );
  });

  it("validates venue lease metadata dates, deposit cents, and notes", () => {
    const ok = saveVenueLeaseMetadataSchema.safeParse({
      tenant: "cytf",
      venueId: 4,
      lease: {
        leaseStart: "2026-09-01",
        leaseEnd: "2027-06-30",
        noticeDeadline: "2027-05-15",
        depositAmountCents: 50000,
        depositPaid: true,
        insuranceCertOnFile: true,
        contactNotes: "Pastor Mike — keybox #4412",
      },
    });
    assert.equal(ok.success, true);

    assert.equal(
      saveVenueLeaseMetadataSchema.safeParse({
        tenant: "cytf",
        venueId: 4,
        lease: { noticeDeadline: "05/15/2027" },
      }).success,
      false
    );
    assert.equal(
      saveVenueLeaseMetadataSchema.safeParse({
        tenant: "cytf",
        venueId: 4,
        lease: { depositAmountCents: -500 },
      }).success,
      false
    );
    assert.equal(
      saveVenueLeaseMetadataSchema.safeParse({
        tenant: "cytf",
        venueId: 4,
        lease: { contactNotes: "a".repeat(2001) },
      }).success,
      false
    );
  });
});

describe("venue rental rate & lease helper conversions", () => {
  it("maps hourly, daily, weekend, and flat rates to DB columns and back", () => {
    const hourlyCols = mapRentalRateInputToColumns({
      name: "Class Room",
      unitType: "hourly",
      rateCents: 6500,
      spaceName: "Room 101",
    });
    assert.equal(hourlyCols.name, "Class Room (Room 101)");
    assert.equal(hourlyCols.hourlyRate, 65);
    assert.equal(hourlyCols.flatRate, null);
    assert.deepEqual(inferRentalRateUnitAndCents(hourlyCols), {
      unitType: "hourly",
      rateCents: 6500,
    });

    const dailyCols = mapRentalRateInputToColumns({
      name: "Sanctuary",
      unitType: "daily",
      rateCents: 45000,
    });
    assert.equal(dailyCols.flatRate, 450);
    assert.deepEqual(inferRentalRateUnitAndCents(dailyCols), {
      unitType: "daily",
      rateCents: 45000,
    });

    const weekendCols = mapRentalRateInputToColumns({
      name: "Show Run",
      unitType: "weekend",
      rateCents: 180000,
    });
    assert.equal(weekendCols.weekendRate, 1800);
    assert.deepEqual(inferRentalRateUnitAndCents(weekendCols), {
      unitType: "weekend",
      rateCents: 180000,
    });

    assert.equal(formatCentsUsd(6500), "$65");
    assert.equal(formatCentsUsd(6550), "$65.50");
  });

  it("normalizes venueLeases from organization settings safely", () => {
    const normalized = normalizeVenueLeases({
      "7": {
        leaseStart: " 2026-09-01 ",
        leaseEnd: "2027-05-31",
        noticeDeadline: "2027-04-15",
        depositAmountCents: 50000.4,
        depositPaid: true,
        insuranceCertOnFile: false,
        contactNotes: "  Call office first  ",
      },
      invalid: { leaseStart: "2026-01-01" },
    });
    assert.deepEqual(Object.keys(normalized), ["7"]);
    assert.equal(normalized[7].leaseStart, "2026-09-01");
    assert.equal(normalized[7].depositAmountCents, 50000);
    assert.equal(normalized[7].contactNotes, "Call office first");
  });
});

describe("45-day lease notice & expiration alert engine", () => {
  it("rejects impossible calendar dates", () => {
    assert.equal(parseIsoDateUtc("2027-02-30"), null);
    assert.equal(diffDaysUtc("2027-05-15", "2027-05-01"), 14);
  });

  it("flags overdue, urgent (<=14d), and upcoming (<=45d) alerts and excludes day 46+", () => {
    const venues = [
      { id: 1, name: "Kingdom Baptist Church" },
      { id: 2, name: "Hope Presbyterian" },
      { id: 3, name: "Spotsylvania High School" },
      { id: 4, name: "Far Future Venue" },
    ];
    const leases = {
      1: { noticeDeadline: "2027-04-28", leaseEnd: "2027-06-01" }, // -3d overdue, +31d upcoming
      2: { noticeDeadline: "2027-05-10", leaseEnd: "2027-07-01" }, // +9d urgent, +61d ignored
      3: { noticeDeadline: "2027-06-15" }, // +45d boundary -> included
      4: { noticeDeadline: "2027-06-16", leaseEnd: "2027-08-01" }, // +46d -> excluded
    };

    const alerts = evaluateLeaseNoticeAlerts(venues, leases, "2027-05-01", 45);
    assert.equal(alerts.length, 4);

    assert.equal(alerts[0].venueId, 1);
    assert.equal(alerts[0].kind, "notice_deadline");
    assert.equal(alerts[0].severity, "overdue");
    assert.equal(alerts[0].daysUntil, -3);

    assert.equal(alerts[1].venueId, 2);
    assert.equal(alerts[1].severity, "urgent");
    assert.equal(alerts[1].daysUntil, 9);

    assert.equal(alerts[2].venueId, 1);
    assert.equal(alerts[2].kind, "lease_end");
    assert.equal(alerts[2].severity, "upcoming");
    assert.equal(alerts[2].daysUntil, 31);

    assert.equal(alerts[3].venueId, 3);
    assert.equal(alerts[3].daysUntil, 45);
    assert.equal(alerts[3].severity, "upcoming");
  });
});
