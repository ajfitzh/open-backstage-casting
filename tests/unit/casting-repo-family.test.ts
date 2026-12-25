import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  getAuditionGuardContextPg,
  getFamilyMembersPg,
  householdOwnsExternalPersonPg,
  updateAuditionDetailsPg,
  updateStudentMasterProfilePg,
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
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Annie" };
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  firstName: "Jamie",
  lastName: "Cruz",
  fullName: "Jamie Cruz",
  email: "jamie@example.com",
  familyId: 5,
  emergencyContactName: "Mom",
  emergencyContactPhone: "555-0100",
  dateOfBirth: "2012-04-01",
  phoneE164: "+15125551234",
};
const baseAud = {
  id: 9,
  baserowId: 90,
  organizationId: 1,
  productionId: 20,
  performerId: 10,
  checkedIn: false,
  hairColor: "Brown",
  song: "Tomorrow",
};

test("getFamilyMembersPg, getAuditionGuardContextPg, householdOwnsExternalPersonPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getFamilyMembersPg("missing", "jamie@example.com"), null);
  assert.equal(await getAuditionGuardContextPg("missing", 90), null);
  assert.equal(await householdOwnsExternalPersonPg("missing", "jamie@example.com", 100), false);
  assert.equal(await householdOwnsExternalPersonPg("demo-org", "jamie@example.com", 0), false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    productions: [baseProd],
    auditions: [baseAud],
  });

  assert.deepEqual(await getFamilyMembersPg("demo-org", "  "), []);
  const members = await getFamilyMembersPg("demo-org", "jamie@example.com");
  assert.ok(members);
  assert.equal(members.length, 1);
  assert.equal(members[0].fullName, "Jamie Cruz");

  assert.equal(await householdOwnsExternalPersonPg("demo-org", "jamie@example.com", 100), true);
  assert.equal(await householdOwnsExternalPersonPg("demo-org", "jamie@example.com", 999), false);

  const ctx = await getAuditionGuardContextPg("demo-org", 90);
  assert.deepEqual(ctx, { productionId: 200, performerId: 100 });
});

test("updateStudentMasterProfilePg and updateAuditionDetailsPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await updateStudentMasterProfilePg("missing", 100, {})).success, false);
  assert.equal((await updateAuditionDetailsPg("missing", 90, {})).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [], auditions: [] });
  assert.equal((await updateStudentMasterProfilePg("demo-org", 100, {})).success, false);
  assert.equal((await updateAuditionDetailsPg("demo-org", 90, {})).success, false);
  restoreCache();

  // Checked-in audition is locked
  restoreCache = installDbCache({
    organizations: [baseOrg],
    auditions: [{ ...baseAud, checkedIn: true }],
  });
  assert.equal((await updateAuditionDetailsPg("demo-org", 90, { songTitle: "New" })).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    auditions: [baseAud],
  });

  assert.equal(
    (await updateStudentMasterProfilePg("demo-org", 100, {
      address: "100 Main St",
      emergencyContactName: "Dad",
      emergencyContactPhone: "555-0200",
      dateOfBirth: "2012-04-02",
      tShirtSize: "M",
      allergies: "Peanuts",
      tylenol: true,
      ibuprofen: false,
      phoneE164: "512-555-9999",
      smsOptIn: true,
      headshotUrl: "https://cdn.example.com/h.jpg",
    })).success,
    true
  );

  const updated = await updateAuditionDetailsPg("demo-org", 90, {
    hairColor: "Black",
    preferredRoles: "Annie",
    voiceType: "Soprano",
    acceptAnyRole: true,
    stageRomance: false,
    willingToAlterAppearance: true,
    fearOfHeights: false,
    otherTalents: "Tap",
    songTitle: "Maybe",
    musicFileUrl: "https://cdn.example.com/t.mp3",
    grade: "7",
    headshotUrl: "https://cdn.example.com/h2.jpg",
    height: 60,
  });
  assert.equal(updated.success, true);
});
