import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  addCommitteeVolunteerPg,
  deleteCommitteeVolunteerPg,
  getCommitteeDataPg,
  getCommitteeReportsPg,
  getProductionAssetsPg,
  getProductionConflictsPg,
  saveCommitteeAssignmentsPg,
  submitCommitteeReportPg,
  updateCommitteeVolunteerPg,
} from "../../app/lib/db/operations-repo";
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
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Annie" };
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  fullName: "Morgan Parent",
  firstName: "Morgan",
  lastName: "Parent",
  email: "morgan@example.com",
  phone: "555-0100",
};

test("assets, conflicts, and committee reads", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getProductionAssetsPg("missing", 200), null);
  assert.equal(await getProductionConflictsPg("missing", 200), null);
  assert.equal(await getCommitteeDataPg("missing", 200), null);
  assert.equal(await getCommitteeReportsPg("missing", 200), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.deepEqual(await getProductionAssetsPg("demo-org", 200), []);
  assert.deepEqual(await getProductionConflictsPg("demo-org", 200), []);
  assert.deepEqual(await getCommitteeDataPg("demo-org", 200), []);
  assert.deepEqual(await getCommitteeReportsPg("demo-org", 200), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    events: [{ id: 5, baserowId: 50, eventDate: "2026-06-01" }],
    assets: [{ id: 1, baserowId: 10, name: "Spotlight", url: "https://cdn.example.com/s.jpg", type: "Light", barcodeSku: "L-1" }],
    conflicts: [{ id: 2, baserowId: 20, personId: 10, eventId: 5, conflictType: "Late", minutesLateEarly: 15, notes: "Traffic" }],
    committee_prefs: [
      {
        id: 3,
        baserowId: 30,
        parentPersonId: 10,
        studentPersonId: 10,
        preShow1: "Props",
        chairInterest: ["Props"],
        isChair: true,
        notes: "",
      },
      {
        id: 4,
        baserowId: 40,
        parentPersonId: null,
        studentPersonId: null,
        notes: "VOLUNTEER:Alex Vol|EMAIL:alex@example.com|PHONE:555-9999",
      },
    ],
    committee_reports: [
      {
        id: 8,
        baserowId: 80,
        name: "Props - Pre-Show",
        committeeName: "Props",
        productionPhase: "Pre-Show",
        reportDate: "2026-05-01",
        estimatedCompletion: 60,
        moneySpentThisWeek: 45.5,
        submitterId: 10,
      },
    ],
  });

  const assets = await getProductionAssetsPg("demo-org", 200);
  assert.ok(assets);
  assert.equal(assets.length, 1);
  assert.equal((await getProductionAssetsPg("demo-org"))?.length, 1);

  const conflicts = await getProductionConflictsPg("demo-org", 200);
  assert.ok(conflicts);
  assert.equal(conflicts[0].personName, "Morgan Parent");
  assert.equal((await getProductionConflictsPg("demo-org"))?.length, 1);

  const comm = await getCommitteeDataPg("demo-org", 200);
  assert.ok(comm);
  assert.equal(comm.length, 2);
  assert.equal(comm[1].name, "Alex Vol");
  assert.equal((await getCommitteeDataPg("demo-org"))?.length, 2);

  const reports = await getCommitteeReportsPg("demo-org", 200);
  assert.ok(reports);
  assert.equal(reports[0].submitter, "Morgan Parent");
});

test("committee report submit, assignments save, and volunteer CRUD", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await submitCommitteeReportPg("missing", { committeeName: "Props" })).success, false);
  assert.equal((await saveCommitteeAssignmentsPg("missing", "Pre-Show", {}, {})).success, false);
  assert.equal((await addCommitteeVolunteerPg("missing", { name: "V", email: "v@e.com", phone: "" })).success, false);
  assert.equal((await updateCommitteeVolunteerPg("missing", 1, { name: "V", email: "v@e.com", phone: "" })).success, false);
  assert.equal((await deleteCommitteeVolunteerPg("missing", 1)).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    committee_prefs: [{ id: 3, baserowId: 30, organizationId: 1, parentPersonId: 10 }],
    committee_reports: [{ id: 9, baserowId: 90 }],
  });

  const sub = await submitCommitteeReportPg("demo-org", {
    productionId: 200,
    submitterId: 100,
    committeeName: "Props",
    phase: "Pre-Show",
    progressUpdate: "Halfway",
    completion: 50,
    moneySpent: 100,
  });
  assert.equal(sub.success, true);

  assert.equal((await saveCommitteeAssignmentsPg("demo-org", "Pre-Show", { 30: "Props" }, { 30: true })).success, true);
  assert.equal((await saveCommitteeAssignmentsPg("demo-org", "Show Week", { 30: "Unassigned" }, { 30: false })).success, true);

  // Invalid email rejected
  assert.equal((await addCommitteeVolunteerPg("demo-org", { name: "Bad", email: "nope", phone: "" })).success, false);
  assert.equal((await addCommitteeVolunteerPg("demo-org", { name: "Morgan", email: "morgan@example.com", phone: "555-0100" })).success, true);

  assert.equal((await updateCommitteeVolunteerPg("demo-org", 30, { name: "Bad", email: "nope", phone: "" })).success, false);
  assert.equal((await updateCommitteeVolunteerPg("demo-org", 30, { name: "Morgan Updated", email: "morgan@example.com", phone: "555-0101" })).success, true);
  assert.equal((await deleteCommitteeVolunteerPg("demo-org", 3)).success, true);
});
