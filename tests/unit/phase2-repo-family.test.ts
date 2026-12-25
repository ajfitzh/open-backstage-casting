import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  getFamilyConflictsPg,
  getFamilyHubRehearsalSchedulePg,
  submitFamilyConflictPg,
  updateFamilyConflictPg,
  withdrawFamilyConflictPg,
} from "../../app/lib/db/phase2-repo";
import { installDbCache } from "./helpers/db-cache-mock";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalDataBackend = process.env.DATA_BACKEND;
let restoreCache: (() => void) | null = null;

afterEach(() => {
  if (restoreCache) {
    restoreCache();
    restoreCache = null;
  }
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalDataBackend === undefined) delete process.env.DATA_BACKEND;
  else process.env.DATA_BACKEND = originalDataBackend;
});

const baseOrg = {
  id: 1,
  slug: "demo-org",
  name: "Demo Org",
};

const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  fullName: "Alex Rivera",
  firstName: "Alex",
  lastName: "Rivera",
  email: "parent@example.com",
  parentEmail: "parent@example.com",
};

const baseProd = {
  id: 20,
  baserowId: 200,
  organizationId: 1,
  title: "Into the Woods",
  location: "Main Hall",
  venueId: 30,
  castPublishedAt: new Date("2026-01-01T00:00:00Z"),
};

const futureDate = "2099-06-15";
const pastDate = "2020-01-01";

test("getFamilyHubRehearsalSchedulePg: missing org, empty household, empty ids, no prods", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.deepEqual(await getFamilyHubRehearsalSchedulePg("missing", "p@example.com", [200]), []);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [] });
  assert.deepEqual(await getFamilyHubRehearsalSchedulePg("demo-org", "p@example.com", [200]), []);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [basePerson] });
  assert.deepEqual(await getFamilyHubRehearsalSchedulePg("demo-org", "p@example.com", [0, -1]), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    productions: [],
  });
  assert.deepEqual(await getFamilyHubRehearsalSchedulePg("demo-org", "p@example.com", [200]), []);
});

test("getFamilyHubRehearsalSchedulePg: covers full-cast, slot-matched, and fallback branches", async () => {
  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    productions: [{ prod: baseProd, venueName: "Main Stage Theater" }],
    assignments: [
      { productionId: 20, personId: 10, roleName: "Baker" },
      { productionId: 20, personId: 10, roleName: "Narrator" },
      { productionId: null, personId: 10, roleName: "Ignored" },
    ],
    events: [
      // No slots -> full cast default
      {
        id: 1,
        baserowId: 101,
        productionId: 20,
        eventDate: futureDate,
        startTime: "18:00",
        endTime: "20:00",
        eventType: "Rehearsal",
        isRequired: false,
        conflictAllowed: true,
        notes: "Act 1",
      },
      // Full cast type with slots
      {
        id: 2,
        baserowId: 102,
        productionId: 20,
        eventDate: futureDate,
        startTime: "17:00",
        endTime: "21:00",
        eventType: "Tech Rehearsal",
        isRequired: true,
        conflictAllowed: false,
        notes: "",
      },
      // Regular rehearsal with scene slots matching student's scene
      {
        id: 3,
        baserowId: 103,
        productionId: 20,
        eventDate: futureDate,
        startTime: "16:00",
        endTime: "18:00",
        eventType: "Scene Work",
        isRequired: false,
        conflictAllowed: true,
        notes: "",
      },
      // Skipped event (missing eventDate)
      {
        id: 4,
        baserowId: 104,
        productionId: 20,
        eventDate: null,
        eventType: "Rehearsal",
      },
    ],
    schedule_slots: [
      { id: 1, eventId: 2, sceneId: 50, name: "Slot A" },
      { id: 2, eventId: 3, sceneId: 50, name: "Scene 1 Slot" },
      { id: 3, eventId: 3, sceneId: null, name: "Warmup" },
      { id: 4, eventId: null, sceneId: 50, name: "Ignored" },
    ],
    scenes: [{ id: 50, sceneName: "Act 1 Scene 1" }],
    scene_assignments: [
      { productionId: 20, sceneId: 50, personId: 10 },
      { productionId: null, sceneId: 50, personId: 10 },
    ],
  });

  const items = await getFamilyHubRehearsalSchedulePg("demo-org", "parent@example.com", [200]);
  assert.equal(items.length, 3);
  assert.equal(items[0].location, "Main Stage Theater");
  assert.equal(items[0].calledStudents[0].roleName, "Baker / Narrator");
  assert.deepEqual(items[0].callGroups, ["Rehearsal"]);
  assert.equal(items[1].isRequired, true);
  assert.equal(items[1].conflictAllowed, false);
  assert.deepEqual(items[1].callGroups, ["Act 1 Scene 1"]);
  assert.deepEqual(items[2].callGroups, ["Act 1 Scene 1", "Warmup"]);
});

test("getFamilyConflictsPg: missing org, empty household, and populated nested rows", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.deepEqual(await getFamilyConflictsPg("missing", "p@example.com", [200]), []);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [] });
  assert.deepEqual(await getFamilyConflictsPg("demo-org", "p@example.com", [200]), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    productions: [{ id: 20 }],
    conflicts: [
      {
        conflict: {
          id: 99,
          productionId: 20,
          conflictType: "Late",
          notes: "Dentist",
          submittedVia: "Family Hub",
          createdAt: new Date("2026-05-01T12:00:00Z"),
        },
        person: basePerson,
        event: {
          id: 1,
          baserowId: 101,
          eventDate: futureDate,
          startTime: "18:00",
          endTime: "20:00",
          eventType: "Rehearsal",
          conflictAllowed: true,
          isRequired: false,
        },
        prod: baseProd,
      },
    ],
  });

  const rows = await getFamilyConflictsPg("demo-org", "parent@example.com", [200]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 99);
  assert.equal(rows[0].studentName, "Alex Rivera");
  assert.equal(rows[0].productionTitle, "Into the Woods");
  assert.equal(rows[0].conflictType, "Late");
});

test("submitFamilyConflictPg: error branches and successful create", async () => {
  restoreCache = installDbCache({ organizations: [] });
  const noOrg = await submitFamilyConflictPg("missing", 200, "p@example.com", {
    studentExternalId: 100,
    conflictType: "Absent",
    notes: "Trip",
  });
  assert.equal(noOrg.success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  const noProd = await submitFamilyConflictPg("demo-org", 200, "p@example.com", {
    studentExternalId: 100,
    conflictType: "Absent",
    notes: "Trip",
  });
  assert.equal(noProd.success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [],
  });
  const noStudent = await submitFamilyConflictPg("demo-org", 200, "p@example.com", {
    studentExternalId: 100,
    conflictType: "Absent",
    notes: "Trip",
  });
  assert.equal(noStudent.success, false);
  restoreCache();

  // Locked event (past / required)
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    events: [
      {
        id: 5,
        baserowId: 500,
        organizationId: 1,
        eventDate: pastDate,
        conflictAllowed: false,
        isRequired: true,
      },
    ],
  });
  const locked = await submitFamilyConflictPg("demo-org", 200, "parent@example.com", {
    studentExternalId: 100,
    eventExternalId: 500,
    conflictType: "Absent",
    notes: "Sick",
  });
  assert.equal(locked.success, false);
  restoreCache();

  // Success with editable future event
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    events: [
      {
        id: 6,
        baserowId: 600,
        organizationId: 1,
        eventDate: futureDate,
        startTime: "18:00",
        endTime: "20:00",
        eventType: "Rehearsal",
        conflictAllowed: true,
        isRequired: false,
      },
    ],
    conflicts: [
      {
        id: 77,
        conflictType: "Late",
        notes: "Traffic",
        submittedVia: "Family Hub",
        createdAt: new Date("2026-05-01T12:00:00Z"),
      },
    ],
  });
  const ok = await submitFamilyConflictPg("demo-org", 200, "parent@example.com", {
    studentExternalId: 100,
    eventExternalId: 600,
    conflictType: "Late",
    notes: "Traffic",
  });
  assert.equal(ok.success, true);
  if (ok.success) {
    assert.equal(ok.conflict.id, 77);
    assert.equal(ok.conflict.conflictType, "Late");
  }
});

test("updateFamilyConflictPg: error branches and successful update", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await updateFamilyConflictPg("missing", "p@example.com", 1, { conflictType: "Late", notes: "x" })).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [] });
  assert.equal((await updateFamilyConflictPg("demo-org", "p@example.com", 1, { conflictType: "Late", notes: "x" })).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [basePerson], conflicts: [] });
  assert.equal((await updateFamilyConflictPg("demo-org", "parent@example.com", 1, { conflictType: "Late", notes: "x" })).success, false);
  restoreCache();

  // Locked conflict
  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    conflicts: [
      {
        conflict: { id: 1, personId: 10, productionId: 20, conflictType: "Absent" },
        event: { eventDate: pastDate, conflictAllowed: false, isRequired: true },
      },
    ],
  });
  assert.equal((await updateFamilyConflictPg("demo-org", "parent@example.com", 1, { conflictType: "Late", notes: "x" })).success, false);
  restoreCache();

  // Empty notes validation
  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    conflicts: [
      {
        conflict: { id: 1, personId: 10, productionId: 20, conflictType: "Absent" },
        event: { eventDate: futureDate, conflictAllowed: true, isRequired: false },
      },
    ],
  });
  assert.equal((await updateFamilyConflictPg("demo-org", "parent@example.com", 1, { conflictType: "Late", notes: "   " })).success, false);

  // Successful update with type change
  const ok = await updateFamilyConflictPg("demo-org", "parent@example.com", 1, {
    conflictType: "Late",
    notes: "Running 15m late",
  });
  assert.equal(ok.success, true);
  if (ok.success) {
    assert.equal(ok.conflictType, "Late");
    assert.equal(ok.notes, "Running 15m late");
  }
});

test("withdrawFamilyConflictPg: error branches and successful withdraw", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await withdrawFamilyConflictPg("missing", "p@example.com", 1)).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [] });
  assert.equal((await withdrawFamilyConflictPg("demo-org", "p@example.com", 1)).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [basePerson], conflicts: [] });
  assert.equal((await withdrawFamilyConflictPg("demo-org", "parent@example.com", 1)).success, false);
  restoreCache();

  // Locked conflict
  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    conflicts: [
      {
        conflict: { id: 1, personId: 10, productionId: 20, conflictType: "Absent" },
        event: { eventDate: pastDate, conflictAllowed: false, isRequired: true },
      },
    ],
  });
  assert.equal((await withdrawFamilyConflictPg("demo-org", "parent@example.com", 1)).success, false);
  restoreCache();

  // Successful withdraw
  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    conflicts: [
      {
        conflict: { id: 1, personId: 10, productionId: 20, conflictType: "Absent" },
        event: { eventDate: futureDate, conflictAllowed: true, isRequired: false },
      },
    ],
  });
  assert.equal((await withdrawFamilyConflictPg("demo-org", "parent@example.com", 1)).success, true);
});
