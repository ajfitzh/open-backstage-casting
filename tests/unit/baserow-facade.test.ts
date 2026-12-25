import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createGoogleUser,
  findUserByEmail,
  getActiveProduction,
  getAllShows,
  getAssignments,
  getAuditionees,
  getAuditionProduction,
  getAuditionSlots,
  getCastDemographics,
  getClasses,
  getClassRoster,
  getCommitteeData,
  getCommitteePreferences,
  getComplianceData,
  getConflicts,
  getCreativeTeam,
  getExistingAuditions,
  getMasterShows,
  getPeople,
  getProductionAssets,
  getProductionConflicts,
  getProductionEvents,
  getScenes,
  getSeasons,
  getShowById,
  getStaffPositions,
  getUserProductionRole,
  getUserProfile,
  invalidatePeopleCache,
  saveScheduleBatch,
  updateAuditionSlot,
  verifyUserCredentials,
} from "../../app/lib/baserow.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";

describe("baserow facade leftovers", () => {
  let restoreDb: (() => void) | undefined;
  const originalUrl = process.env.DATABASE_URL;

  afterEach(() => {
    restoreDb?.();
    restoreDb = undefined;
    invalidatePeopleCache();
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });

  it("returns empty facade results when the tenant has no rows", async () => {
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      productions: [
        {
          prod: {
            id: 4,
            organizationId: 1,
            baserowId: null,
            title: "Demo Show",
            status: "Active",
            type: "Play",
            productionFee: 0,
          },
          seasonName: "2026",
          venueName: "Main",
        },
      ],
    });

    assert.deepEqual(await getClasses("demo"), []);
    assert.deepEqual(await getClassRoster("demo", ""), []);
    assert.deepEqual(await getClassRoster("demo", "3"), []);
    assert.equal(await getAuditionProduction("demo"), null);
    assert.equal((await getActiveProduction("demo"))?.title, "Demo Show");
    assert.deepEqual(await getSeasons("demo"), []);
    assert.equal((await getShowById("demo", 4))?.title, "Demo Show");
    assert.equal((await getAllShows("demo"))[0]?.title, "Demo Show");
    assert.deepEqual(await getScenes("demo", 4), []);
    assert.deepEqual(await getProductionEvents("demo", 4), []);
    assert.deepEqual(await getProductionAssets("demo", 4), []);
    assert.deepEqual(await getCastDemographics("demo"), []);
    assert.deepEqual(await getAssignments("demo", 4), []);
    assert.deepEqual(await getCreativeTeam("demo", 4), []);
    assert.deepEqual(await getProductionConflicts("demo", 4), []);
    assert.deepEqual(await getCommitteeData("demo", 4), []);
    assert.deepEqual(await getCommitteePreferences("demo"), []);
    assert.deepEqual(await getConflicts("demo", 4), []);
    assert.deepEqual(await getComplianceData("demo", 4), []);
    assert.deepEqual(await getAuditionSlots("demo", 4), []);
    assert.deepEqual(await getAuditionees("demo", 4), []);
    assert.equal(await findUserByEmail("demo", "nobody@example.com"), null);
    assert.equal(await verifyUserCredentials("demo", "nobody@example.com", "x"), null);
    assert.equal(await getUserProfile("demo", "nobody@example.com"), null);
    assert.equal(await getUserProductionRole("demo", 9, 4), null);
    assert.deepEqual(await getExistingAuditions("demo", "", 4), []);
    assert.deepEqual(await getExistingAuditions("demo", "nobody@example.com", 4), []);
    assert.deepEqual(await getMasterShows("demo"), []);
    assert.deepEqual(await getStaffPositions("demo"), []);
    assert.equal(await saveScheduleBatch("demo", 4, []), true);

    const people = await getPeople("demo");
    assert.deepEqual(people, []);
    assert.equal(await getPeople("demo"), people);
    invalidatePeopleCache("demo");

    const created = await createGoogleUser("demo", {
      email: "new@example.com",
      name: "New User",
    });
    assert.ok(created);

    const updated = await updateAuditionSlot("demo", 7, { "Vocal Score": 8 });
    assert.equal((updated as { error?: boolean }).error, true);
  });
});
