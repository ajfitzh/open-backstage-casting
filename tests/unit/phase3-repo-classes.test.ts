import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  enrollStudentInClassPg,
  findOrCreateClassStudentPg,
  listPublicClassesPg,
  listVenueSeatsPg,
} from "../../app/lib/db/phase3-repo";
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

const baseOrg = { id: 1, slug: "demo-org", name: "Demo Org" };

test("listPublicClassesPg: missing org and active/inactive filtering", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await listPublicClassesPg("missing"), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    classes: [
      { id: 1, className: "Improv 101", teacherId: 10, spaceId: 5, capacity: 12, status: "active", waitlistEnabled: true, tuitionCents: 5000 },
      { id: 2, className: "Archived Class", status: "archived" },
    ],
    class_enrollments: [
      { classId: 1, status: "enrolled" },
      { classId: 1, status: "waitlisted" },
      { classId: 1, status: "canceled" },
    ],
    people: [{ id: 10, fullName: "Ms. Rivera" }],
    spaces: [{ id: 5, roomName: "Studio A", capacity: 15 }],
  });

  const res = await listPublicClassesPg("demo-org");
  assert.ok(res);
  assert.equal(res.classes.length, 1);
  assert.equal(res.classes[0].teacherName, "Ms. Rivera");
  assert.equal(res.classes[0].enrolledCount, 1);
  assert.equal(res.classes[0].waitlistedCount, 1);
});

test("findOrCreateClassStudentPg: missing org, invalid email, existing, and create", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await findOrCreateClassStudentPg("missing", { studentName: "A", studentEmail: "a@b.com" }), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [] });
  assert.equal(await findOrCreateClassStudentPg("demo-org", { studentName: "A", studentEmail: "bad" }), null);
  const created = await findOrCreateClassStudentPg("demo-org", {
    studentName: "Pat Lee",
    studentEmail: "pat@example.com",
    parentEmail: "parent@example.com",
  });
  assert.ok(created);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [{ id: 10, email: "pat@example.com", fullName: "Pat Lee" }],
  });
  const existing = await findOrCreateClassStudentPg("demo-org", {
    studentName: "Pat Lee",
    studentEmail: "pat@example.com",
  });
  assert.ok(existing);
  assert.equal(existing.person.id, 10);
});

test("enrollStudentInClassPg: errors, existing update, and new insert", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await enrollStudentInClassPg("missing", { classId: 1, studentId: 10, status: "enrolled" })).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], classes: [] });
  assert.equal((await enrollStudentInClassPg("demo-org", { classId: 1, studentId: 10, status: "enrolled" })).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    classes: [{ id: 1 }],
    class_enrollments: [{ id: 7, status: "waitlisted", paidCents: 0, stripeSessionId: null }],
  });
  const updated = await enrollStudentInClassPg("demo-org", {
    classId: 1,
    studentId: 10,
    status: "enrolled",
    paidCents: 5000,
    stripeSessionId: "cs_1",
  });
  assert.equal(updated.success, true);
  if (updated.success) assert.equal(updated.enrollmentId, 7);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    classes: [{ id: 1 }],
    class_enrollments: [],
  });
  const inserted = await enrollStudentInClassPg("demo-org", {
    classId: 1,
    studentId: 10,
    status: "waitlisted",
  });
  assert.equal(inserted.success, true);
});

test("listVenueSeatsPg: missing org, default venue creation, and populated seats", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.deepEqual(await listVenueSeatsPg("missing"), { venues: [], seatsByVenue: {} });
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    venues: [],
    seats: [],
  });
  const createdDefault = await listVenueSeatsPg("demo-org");
  assert.equal(createdDefault.venues.length, 1);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    venues: [{ id: 10, name: "Main Stage", seatingCapacity: 100 }],
    seats: [
      { id: 1, venueId: 10, section: "Orchestra", rowLabel: "A", seatNumber: 1, status: "available", gridX: 0, gridY: 0 },
      { id: 2, venueId: null, section: "Ignored" },
    ],
  });
  const populated = await listVenueSeatsPg("demo-org");
  assert.equal(populated.venues.length, 1);
  assert.equal(populated.seatsByVenue[10].length, 1);
});
