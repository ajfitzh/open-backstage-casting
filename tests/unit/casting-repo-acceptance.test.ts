import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  acceptRoleAndSignPg,
  cancelAuditionPg,
  getFamilySignedAgreementsPg,
  getRoleAcceptanceEmailContextPg,
  markAuditionPaidPg,
  saveAuditionScorePg,
  saveCheckInPg,
  saveCongratsAdPg,
  saveStudentBioPg,
  saveTicketsSoldPg,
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

const baseOrg = { id: 1, slug: "demo-org", name: "Demo Org", settings: { waiverText: "Standard waiver" } };
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Annie", castPublishedAt: new Date("2026-01-01T00:00:00Z") };
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  firstName: "Jamie",
  lastName: "Cruz",
  fullName: "Jamie Cruz",
  email: "jamie@example.com",
  secondaryEmail: "parent@example.com",
  familyEmail: "family@example.com",
  familyId: 5,
  parent1Id: 11,
};
const baseAud = {
  id: 9,
  baserowId: 90,
  organizationId: 1,
  productionId: 20,
  performerId: 10,
  commitmentToCharacter: false,
  signaturesText: "Student, Character",
  offBookAgreement: true,
  parentHelpAgreement: true,
  updatedAt: new Date("2026-05-01T12:00:00Z"),
};

test("cancelAuditionPg, saveAuditionScorePg, saveStudentBioPg, saveCongratsAdPg, saveTicketsSoldPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await cancelAuditionPg("missing", 90)).success, false);
  assert.equal((await saveAuditionScorePg("missing", 90, { vocal: 8, acting: 8, dance: 7, presence: 9, notes: "ok" }, "Music")).success, false);
  assert.deepEqual(await saveStudentBioPg("missing", 90, "bio"), { error: true });
  assert.deepEqual(await saveCongratsAdPg("missing", 90, "ad"), { error: true });
  assert.deepEqual(await saveTicketsSoldPg("missing", 100, 200, 5), { error: "Organization not found" });
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], auditions: [], people: [], productions: [] });
  assert.equal((await cancelAuditionPg("demo-org", 90)).success, false);
  assert.equal((await saveAuditionScorePg("demo-org", 90, { vocal: 8, acting: 8, dance: 7, presence: 9, notes: "ok" }, "Music")).success, false);
  assert.deepEqual(await saveStudentBioPg("demo-org", 90, "bio"), { error: true });
  assert.deepEqual(await saveCongratsAdPg("demo-org", 90, "ad"), { error: true });
  assert.deepEqual(await saveTicketsSoldPg("demo-org", 100, 200, 5), { error: "Committee Pref row not found" });
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    auditions: [baseAud],
    people: [basePerson],
    productions: [baseProd],
    committee_prefs: [{ id: 3, ticketsSold: 0 }],
  });
  assert.equal((await cancelAuditionPg("demo-org", 90)).success, true);
  for (const role of ["Music", "Drop-In", "Admin", "Choreo", "Director"]) {
    assert.equal((await saveAuditionScorePg("demo-org", 90, { vocal: 9, acting: 8, dance: 8, presence: 9, notes: "n" }, role)).success, true);
  }
  assert.ok(await saveStudentBioPg("demo-org", 90, "Great student"));
  assert.ok(await saveCongratsAdPg("demo-org", 90, "Break a leg!"));
  assert.ok(await saveTicketsSoldPg("demo-org", 100, 200, 12));
});

test("acceptRoleAndSignPg, getRoleAcceptanceEmailContextPg, getFamilySignedAgreementsPg, saveCheckInPg, markAuditionPaidPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await acceptRoleAndSignPg("missing", 90, "Character")).success, false);
  assert.equal(await getRoleAcceptanceEmailContextPg("missing", 90), null);
  assert.deepEqual(await getFamilySignedAgreementsPg("missing", "a@b.com"), { agreements: [], organizationWaiverText: "" });
  assert.equal((await saveCheckInPg("missing", 90, "Checked In", "here")).success, false);
  assert.equal((await markAuditionPaidPg("missing", 90)).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    auditions: [{ ...baseAud, aud: baseAud, person: basePerson, prod: baseProd, roleName: "Annie" }],
    people: [basePerson],
    productions: [baseProd],
    families: [{ id: 5, email: "fam@example.com" }],
    blueprint_roles: [{ roleName: "Annie" }],
  });

  assert.equal((await acceptRoleAndSignPg("demo-org", 90, "Yes, Character")).success, true);
  const ctx = await getRoleAcceptanceEmailContextPg("demo-org", 90);
  assert.ok(ctx);
  assert.equal(ctx.studentName, "Jamie Cruz");
  assert.equal(ctx.showTitle, "Annie");
  assert.ok(ctx.guardianEmails.length > 0);

  // Invalid updated email rejected
  assert.equal((await saveCheckInPg("demo-org", 90, "Checked In", "note", 100, "Jamie", "555-1212", "not-an-email")).success, false);
  assert.equal((await saveCheckInPg("demo-org", 90, "Checked In", "note", 100, "Jamie Cruz", "555-1212", "jamie@example.com")).success, true);
  assert.equal((await markAuditionPaidPg("demo-org", 90)).success, true);

  const agreements = await getFamilySignedAgreementsPg("demo-org", "jamie@example.com");
  assert.equal(agreements.organizationWaiverText, "Standard waiver");
});
