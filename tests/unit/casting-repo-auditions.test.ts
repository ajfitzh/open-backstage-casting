import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  generateCastingRowsPg,
  getAssignmentsPg,
  getAuditionSlotsPg,
  getAuditioneesPg,
  getExistingAuditionsPg,
  submitRealAuditionPg,
} from "../../app/lib/db/casting-repo";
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
const baseProd = {
  id: 20,
  baserowId: 200,
  organizationId: 1,
  title: "Matilda",
  masterShowId: 5,
  castPublishedAt: new Date("2026-01-01T00:00:00Z"),
};
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  firstName: "Casey",
  lastName: "Morgan",
  fullName: "Casey Morgan",
  email: "casey@example.com",
  heightInches: 62,
  dateOfBirth: "2012-03-04",
  headshotUrl: "",
  phoneE164: "+15125551234",
};

test("getAssignmentsPg and generateCastingRowsPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getAssignmentsPg("missing", 200), null);
  assert.equal((await generateCastingRowsPg("missing", 200)).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.deepEqual(await getAssignmentsPg("demo-org", 200), []);
  assert.equal((await generateCastingRowsPg("demo-org", 200)).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    blueprint_roles: [],
  });
  assert.equal((await generateCastingRowsPg("demo-org", 200)).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    blueprint_roles: [{ id: 30, roleName: "Matilda" }],
    assignments: [
      {
        assignment: { id: 7, baserowId: 70 },
        person: basePerson,
        role: { roleName: "Matilda" },
      },
    ],
  });
  const list = await getAssignmentsPg("demo-org", 200);
  assert.ok(list);
  assert.equal(list.length, 1);
  assert.equal(list[0].assignment, "Matilda");
  assert.equal(list[0].personName, "Casey Morgan");

  const gen = await generateCastingRowsPg("demo-org", 200);
  assert.equal(gen.success, true);
  if (gen.success) assert.equal(gen.count, 1);
});

test("getAuditionSlotsPg, getAuditioneesPg, getExistingAuditionsPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getAuditionSlotsPg("missing", 200), null);
  assert.equal(await getAuditioneesPg("missing", 200), null);
  assert.equal(await getExistingAuditionsPg("missing", "a@b.com", 200), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.deepEqual(await getAuditionSlotsPg("demo-org", 200), []);
  assert.deepEqual(await getAuditioneesPg("demo-org", 200), []);
  assert.deepEqual(await getExistingAuditionsPg("demo-org", "", 200), []);
  assert.deepEqual(await getExistingAuditionsPg("demo-org", "a@b.com", 200), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    audition_slots: [{ id: 40, baserowId: 400, timeLabel: "Mon 4:00 PM", capacity: 5 }],
    auditions: [
      {
        slotId: 40,
        count: 2,
        aud: {
          id: 9,
          baserowId: 90,
          checkedIn: true,
          auditionDate: "2026-06-01",
          song: "Naughty",
          status: "Pending",
        },
        person: basePerson,
        slot: { id: 40, baserowId: 400, timeLabel: "Mon 4:00 PM" },
        slotLabel: "Mon 4:00 PM",
        castRoleName: "Matilda",
      },
    ],
  });

  const slots = await getAuditionSlotsPg("demo-org", 200);
  assert.ok(slots);
  assert.equal(slots[0].day, "Mon");
  assert.equal(slots[0].taken, 2);
  assert.equal(slots[0].remaining, 3);

  const auditionees = await getAuditioneesPg("demo-org", 200);
  assert.ok(auditionees);
  assert.equal(auditionees[0].status, "Checked In");
  assert.equal(auditionees[0].song, "Naughty");

  const existing = await getExistingAuditionsPg("demo-org", "casey@example.com", 200);
  assert.ok(existing);
  assert.equal(existing[0].role, "Matilda");
});

test("submitRealAuditionPg: error branches, existing person, new person, committee prefs", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await submitRealAuditionPg("missing", 200, {}, "a@b.com")).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.equal((await submitRealAuditionPg("demo-org", 200, {}, "a@b.com")).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [baseProd] });
  assert.equal((await submitRealAuditionPg("demo-org", 200, {}, "not-an-email")).success, false);
  restoreCache();

  // Existing person + committee prefs
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    audition_slots: [{ id: 40, baserowId: 400, organizationId: 1, timeLabel: "Mon 4:00 PM", capacity: 10 }],
    auditions: [{ id: 9, baserowId: 90, auditionNumber: "101", count: 1 }],
  });
  const okExisting = await submitRealAuditionPg(
    "demo-org",
    200,
    {
      fullName: "Casey Morgan",
      heightFt: 5,
      heightIn: 2,
      auditionSlotId: 400,
      conflicts: { mon: { level: "conflict", notes: "Soccer" }, tue: { level: "available" } },
      songTitle: "Naughty",
      preShow1: "Props",
      chairInterest: "yes",
      studentSignature: true,
      parentSignature: true,
      phoneE164: "512-555-1234",
      smsOptIn: true,
    },
    "casey@example.com"
  );
  assert.equal(okExisting.success, true);
  restoreCache();

  // New person path
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [],
    auditions: [],
  });
  const okNew = await submitRealAuditionPg(
    "demo-org",
    200,
    { fullName: "New Kid", songTitle: "Defying Gravity" },
    "new@example.com"
  );
  assert.equal(okNew.success, true);
});
