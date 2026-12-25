import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  getAssignmentsForShowClientPg,
  getProductionClientPg,
  getRolesForShowClientPg,
  getRosterForShowClientPg,
  toggleWorkflowTagPg,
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
const baseProd = {
  id: 20,
  baserowId: 200,
  organizationId: 1,
  title: "Wicked",
  masterShowId: 5,
  workflowOverrides: ["tag-a"],
};
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  fullName: "Elphaba Green",
  firstName: "Elphaba",
  lastName: "Green",
  headshotUrl: "https://cdn.example.com/e.jpg",
  dateOfBirth: "2008-01-01",
  heightInches: 66,
};

test("getProductionClientPg and toggleWorkflowTagPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getProductionClientPg("missing", 200), null);
  assert.deepEqual(await toggleWorkflowTagPg("missing", 200, "tag-b"), { success: false });
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.equal(await getProductionClientPg("demo-org", 200), null);
  assert.deepEqual(await toggleWorkflowTagPg("demo-org", 200, "tag-b"), { success: false });
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [baseProd] });
  assert.deepEqual(await getProductionClientPg("demo-org", 200), { id: 20, title: "Wicked" });

  // Add new tag
  const added = await toggleWorkflowTagPg("demo-org", 200, "tag-b");
  assert.equal(added.success, true);
  if (added.success) assert.deepEqual(added.workflowOverrides, ["tag-a", "tag-b"]);

  // Remove existing tag
  const removed = await toggleWorkflowTagPg("demo-org", 200, "tag-a");
  assert.equal(removed.success, true);
  if (removed.success) assert.deepEqual(removed.workflowOverrides, []);
});

test("getRosterForShowClientPg, getRolesForShowClientPg, getAssignmentsForShowClientPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getRosterForShowClientPg("missing", 200), null);
  assert.equal(await getRolesForShowClientPg("missing", 200), null);
  assert.equal(await getAssignmentsForShowClientPg("missing", 200), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [], master_shows: [] });
  assert.deepEqual(await getRosterForShowClientPg("demo-org", 200), []);
  assert.deepEqual(await getRolesForShowClientPg("demo-org", 200), []);
  assert.deepEqual(await getAssignmentsForShowClientPg("demo-org", 200), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd, { id: 99, title: "Past Show" }],
    people: [basePerson],
    blueprint_roles: [
      { id: 30, baserowId: 300, roleName: "Elphaba", roleType: "Lead", vocalRange: "G3-F5" },
    ],
    scenes: [
      { id: 40, baserowId: 400, sceneName: "Act 1 Finale", blueprintRoleIds: [30] },
    ],
    scene_assignments: [{ personId: 10, sceneId: 40 }],
    assignments: [
      { id: 7, baserowId: 70, personId: 10, roleId: 30, productionId: 20 },
      { id: 8, baserowId: 80, personId: 10, roleId: 30, productionId: 99 },
    ],
    auditions: [
      {
        id: 5,
        baserowId: 50,
        performerId: 10,
        productionId: 20,
        status: "Cast",
        vocalScore: 9,
        actingScore: 9,
        danceScore: 8,
        paidFees: true,
        measurementsTaken: true,
        commitmentToCharacter: true,
      },
      {
        id: 6,
        baserowId: 60,
        performerId: 10,
        productionId: 99,
        status: "Cast",
      },
    ],
  });

  const roster = await getRosterForShowClientPg("demo-org", 200);
  assert.ok(roster);
  assert.equal(roster.length, 2);
  assert.equal(roster[0].name, "Elphaba Green");
  assert.ok(roster[0].auditionInfo.pastRoles?.includes("Elphaba (Past Show)"));

  const roles = await getRolesForShowClientPg("demo-org", 200);
  assert.ok(roles);
  assert.equal(roles.length, 1);
  assert.equal(roles[0].name, "Elphaba");
  assert.equal(roles[0].activeScenes.length, 1);

  const assigns = await getAssignmentsForShowClientPg("demo-org", 200);
  assert.ok(assigns);
  assert.equal(assigns.length, 2);
  assert.equal(assigns[0].role[0].value, "Elphaba");
  assert.equal(assigns[0].person[0].value, "Elphaba Green");
  assert.equal(assigns[0].savedScenes.length, 1);
});
