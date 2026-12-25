import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  assignShowTeamMemberPg,
  createAuditionSlotPg,
  createProductionPg,
  deleteAuditionSlotPg,
  getOrgLeadershipPg,
  removeShowTeamMemberPg,
  setProductionStatusPg,
  updatePersonProfilePg,
  updatePersonRolesPg,
  updateProductionImagePg,
} from "../../app/lib/db/productions-repo";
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
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Annie", status: "Active", location: "Main", productionFee: 100 };
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  firstName: "Dana",
  lastName: "Director",
  fullName: "Dana Director",
  email: "dana@example.com",
  roles: ["Executive Director"],
  headshotUrl: "https://cdn.example.com/d.jpg",
};

test("updatePersonProfilePg, updatePersonRolesPg, setProductionStatusPg, updateProductionImagePg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await updatePersonProfilePg("missing", "d@e.com", {})).success, false);
  assert.equal((await updatePersonRolesPg("missing", 100, ["Admin"])).success, false);
  assert.equal((await setProductionStatusPg("missing", 200, "Closed")).success, false);
  assert.equal((await updateProductionImagePg("missing", 200, null)).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [], productions: [] });
  assert.equal((await updatePersonProfilePg("demo-org", "d@e.com", {})).success, false);
  assert.equal((await updatePersonRolesPg("demo-org", 100, ["Admin"])).success, false);
  assert.equal((await setProductionStatusPg("demo-org", 200, "Closed")).success, false);
  assert.equal((await updateProductionImagePg("demo-org", 200, null)).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    productions: [baseProd],
  });

  assert.equal(
    (await updatePersonProfilePg("demo-org", "dana@example.com", {
      fullName: "Dana Smith",
      phone: "555-1212",
      address: "1 Main St",
      city: "Austin",
      dateOfBirth: "1990-01-01",
      headshotUrl: "https://cdn.example.com/new.jpg",
    })).success,
    true
  );
  assert.equal((await updatePersonRolesPg("demo-org", 100, ["Admin"])).success, true);
  assert.equal((await setProductionStatusPg("demo-org", 200, "Closed")).success, true);
  assert.equal((await updateProductionImagePg("demo-org", 200, "https://cdn.example.com/show.jpg")).success, true);
});

test("createProductionPg, audition slots, show team, and getOrgLeadershipPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await createProductionPg("missing", { title: "X", status: "Active", productionFee: 50 })).success, false);
  assert.equal((await createAuditionSlotPg("missing", 200, { timeLabel: "Mon 4pm", capacity: 5 })).success, false);
  assert.equal((await deleteAuditionSlotPg("missing", 1)).success, false);
  assert.equal((await assignShowTeamMemberPg("missing", 200, 100, 1)).success, false);
  assert.equal((await removeShowTeamMemberPg("missing", 1)).success, false);
  assert.deepEqual(await getOrgLeadershipPg("missing"), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    seasons: [{ id: 2, baserowId: 20, organizationId: 1 }],
    master_shows: [{ id: 3, baserowId: 30, organizationId: 1 }],
    productions: [baseProd],
    people: [
      basePerson,
      { id: 11, baserowId: 110, organizationId: 1, firstName: "Bob", lastName: "Boss", fullName: "Bob Boss", roles: ["Admin"] },
      { id: 12, baserowId: 120, organizationId: 1, firstName: "Stu", lastName: "Dent", fullName: "Stu Dent", roles: ["Student"] },
    ],
    staff_positions: [{ id: 4, baserowId: 40, organizationId: 1 }],
    audition_slots: [{ id: 5, baserowId: 50, timeLabel: "Mon 4pm", capacity: 5 }],
    show_team: [{ id: 6, baserowId: 60 }],
  });

  const prod = await createProductionPg("demo-org", {
    title: "Wicked",
    status: "Active",
    location: "Stage A",
    productionFee: 150,
    seasonId: 20,
    masterShowId: 30,
  });
  assert.equal(prod.success, true);

  const slot = await createAuditionSlotPg("demo-org", 200, {
    timeLabel: "Mon 4pm",
    dateTime: "2026-06-01T16:00:00Z",
    capacity: 5,
  });
  assert.equal(slot.success, true);
  assert.equal((await deleteAuditionSlotPg("demo-org", 5)).success, true);

  const assigned = await assignShowTeamMemberPg("demo-org", 200, 100, 40);
  assert.equal(assigned.success, true);
  assert.equal((await removeShowTeamMemberPg("demo-org", 6)).success, true);

  const leaders = await getOrgLeadershipPg("demo-org");
  assert.equal(leaders.length, 2);
  assert.equal(leaders[0].name, "Dana Director");
  assert.equal(leaders[0].initials, "DD");
  assert.equal(leaders[1].name, "Bob Boss");
});
