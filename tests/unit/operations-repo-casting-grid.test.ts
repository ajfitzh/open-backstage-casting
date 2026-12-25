import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  assignMissingAuditionNumbersPg,
  changeAuditionTimeSlotPg,
  clearCastingDataPg,
  getCheckoutDetailsPg,
  getPlaybillDataPg,
  getSeasonBoardPg,
  saveCastingGridPg,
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
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Annie", productionFee: 150, status: "Active", type: "Musical" };
const basePerson = { id: 10, baserowId: 100, organizationId: 1, fullName: "Jordan Lee", firstName: "Jordan", lastName: "Lee" };
const baseAud = { id: 5, baserowId: 50, organizationId: 1, productionId: 20, performerId: 10, status: "Cast", programBio: "Bio", congratsAdText: "Congrats!", paidFees: true, auditionNumber: null as string | null, adminNotes: "" };

test("saveCastingGridPg, clearCastingDataPg, getPlaybillDataPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await saveCastingGridPg("missing", 200, [], [])).success, false);
  assert.equal((await clearCastingDataPg("missing", 200)).success, false);
  assert.equal(await getPlaybillDataPg("missing", 200), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.equal((await saveCastingGridPg("demo-org", 200, [], [])).success, false);
  assert.equal((await clearCastingDataPg("demo-org", 200)).success, false);
  assert.deepEqual(await getPlaybillDataPg("demo-org", 200), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    assignments: [{ id: 7, baserowId: 70, organizationId: 1, personId: 10, roleId: 30 }],
    blueprint_roles: [{ id: 30, roleName: "Annie" }],
    scenes: [{ id: 40, baserowId: 400, organizationId: 1 }],
    scene_assignments: [],
    auditions: [baseAud],
  });

  const saved = await saveCastingGridPg(
    "demo-org",
    200,
    [{ assignmentId: 70, studentIds: [100] }],
    [{ assignmentId: 70, addedSceneIds: [400], removedSceneIds: [400] }],
    [70],
    [{ assignedStudentIds: [100] }]
  );
  assert.equal(saved.success, true);
  assert.equal((await clearCastingDataPg("demo-org", 200)).success, true);

  const playbill = await getPlaybillDataPg("demo-org", 200);
  assert.ok(playbill);
  assert.equal(playbill[0].name, "Jordan Lee");
  assert.equal(playbill[0].role, "Annie");
});

test("changeAuditionTimeSlotPg, assignMissingAuditionNumbersPg, getCheckoutDetailsPg, getSeasonBoardPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await changeAuditionTimeSlotPg("missing", 200, 50, "Mon 4pm"), false);
  assert.equal(await assignMissingAuditionNumbersPg("missing", 200), false);
  assert.equal(await getCheckoutDetailsPg("missing", 200, 50), null);
  assert.equal(await getSeasonBoardPg("missing", 1), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    auditions: [
      baseAud,
      { ...baseAud, id: 6, baserowId: 60, auditionNumber: "10" },
      { ...baseAud, id: 7, baserowId: 70, auditionNumber: "N/A" },
    ],
    audition_slots: [{ id: 9, timeLabel: "Mon 4pm" }],
    seasons: [{ id: 3, baserowId: 30, organizationId: 1, name: "2026 Season", startDate: "2026-01-01", endDate: "2026-12-31", status: "Active" }],
    staff_interest: [{ id: 8, baserowId: 80, name: "Chris Director", constraints: "Weekdays", availability: {} }],
  });

  assert.equal(await changeAuditionTimeSlotPg("demo-org", 200, 50, "Mon 4pm"), true);
  assert.equal(await assignMissingAuditionNumbersPg("demo-org", 200), true);

  const checkout = await getCheckoutDetailsPg("demo-org", 200, 50);
  assert.ok(checkout && checkout.status === 200);
  assert.equal(checkout.studentName, "Jordan Lee");

  const board = await getSeasonBoardPg("demo-org", 30);
  assert.ok(board);
  assert.equal(board.season.Name, "2026 Season");
  assert.equal(board.talentPool.length, 1);
  assert.equal(board.productions.length, 1);
  restoreCache();

  // No matching slot falls back to system note
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    auditions: [baseAud],
    audition_slots: [],
  });
  assert.equal(await changeAuditionTimeSlotPg("demo-org", 200, 50, "Ghost Slot"), true);
});
