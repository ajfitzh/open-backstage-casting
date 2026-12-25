import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  getAllProductionsClientPg,
  getAllSeasonsClientPg,
  getAllVenuesClientPg,
  getAttendanceForEventPg,
  getCastDemographicsPg,
  getComplianceDataPg,
  getPerformancesClientPg,
  getScheduledSceneNamesForEventPg,
  toggleAttendancePg,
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
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Annie", venueId: 5, sessionId: 2, type: "Musical", status: "Active" };
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  fullName: "Alex Actor",
  firstName: "Alex",
  lastName: "Actor",
  email: "alex@example.com",
  dateOfBirth: "2010-01-01",
  heightInches: 62,
  gender: "F",
  roles: ["Student"],
};
const baseEvent = { id: 7, baserowId: 70, organizationId: 1, eventDate: "2026-06-01" };

test("toggleAttendancePg, getAttendanceForEventPg, getScheduledSceneNamesForEventPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await toggleAttendancePg("missing", 200, 100, 70, "IN")).success, false);
  assert.equal(await getAttendanceForEventPg("missing", 70), null);
  assert.equal(await getScheduledSceneNamesForEventPg("missing", 70), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [baseProd], people: [], events: [] });
  assert.equal((await toggleAttendancePg("demo-org", 200, 100, 70, "IN")).success, false);
  assert.deepEqual(await getAttendanceForEventPg("demo-org", 70), []);
  assert.deepEqual(await getScheduledSceneNamesForEventPg("demo-org", 70), []);
  restoreCache();

  // Existing record + stale replay + updates
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    events: [baseEvent],
    attendance: [
      { id: 1, personId: 10, eventId: 7, status: "Present", updatedAt: new Date("2026-06-01T18:00:00Z") },
    ],
    schedule_slots: [{ sceneName: "Act 1 Scene 1" }, { sceneName: "Act 1 Scene 1" }],
  });

  const stale = await toggleAttendancePg("demo-org", 200, 100, 70, "OUT", "2026-06-01T17:00:00Z");
  assert.equal(stale.success, true);
  if (stale.success) assert.equal(stale.ignoredStale, true);

  assert.equal((await toggleAttendancePg("demo-org", 200, 100, 70, "IN")).success, true);
  assert.equal((await toggleAttendancePg("demo-org", 200, 100, 70, "OUT")).success, true);
  assert.equal((await toggleAttendancePg("demo-org", 200, 100, 70, "ABSENT")).success, true);

  const list = await getAttendanceForEventPg("demo-org", 70);
  assert.ok(list);
  assert.equal(list[0].name, "Alex Actor");

  const scenes = await getScheduledSceneNamesForEventPg("demo-org", 70);
  assert.deepEqual(scenes, ["Act 1 Scene 1"]);
  restoreCache();

  // Insert new attendance record
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    events: [baseEvent],
    attendance: [],
  });
  assert.equal((await toggleAttendancePg("demo-org", 200, 100, 70, "IN")).success, true);
});

test("client lists, demographics, and compliance", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getPerformancesClientPg("missing"), null);
  assert.equal(await getAllProductionsClientPg("missing"), null);
  assert.equal(await getAllVenuesClientPg("missing"), null);
  assert.equal(await getAllSeasonsClientPg("missing"), null);
  assert.equal(await getCastDemographicsPg("missing"), null);
  assert.equal(await getComplianceDataPg("missing"), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    venues: [{ id: 5, baserowId: 50, name: "Grand Hall", seatingCapacity: 300, type: "Theater" }],
    sessions: [{ id: 2, baserowId: 20, name: "Fall 2026", startDate: "2026-09-01", endDate: "2026-12-01" }],
    seasons: [{ id: 3, baserowId: 30, name: "2026 Season" }],
    performances: [{ id: 4, baserowId: 40, productionId: 20, label: "Opening", performanceDate: "2026-11-01", ticketsSold: 50, totalInventory: 300 }],
    people: [basePerson],
    assignments: [{ personId: 10 }],
    auditions: [{ performerId: 10, paidFees: true, measurementsTaken: true, programBio: "A very long bio text here" }],
    signatures: [{ personId: 10, docType: "Waiver" }],
    committee_prefs: [{ studentPersonId: 10, assignedPreShow: "Props", assignedShowWeek: "Ushers" }],
  });

  assert.equal((await getPerformancesClientPg("demo-org"))?.length, 1);
  assert.equal((await getAllProductionsClientPg("demo-org"))?.length, 1);
  assert.equal((await getAllVenuesClientPg("demo-org"))?.length, 1);
  assert.equal((await getAllSeasonsClientPg("demo-org"))?.length, 1);
  assert.equal((await getCastDemographicsPg("demo-org"))?.[0].showCount, 1);

  const prodComp = await getComplianceDataPg("demo-org", 200);
  assert.ok(prodComp);
  assert.equal(prodComp.length, 1);
  assert.equal((prodComp[0] as { committeeName?: string }).committeeName, "Props");

  const orgComp = await getComplianceDataPg("demo-org");
  assert.ok(orgComp);
  assert.equal(orgComp.length, 1);
});
