import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  createGoogleUserPg,
  findBestPersonByEmail,
  findUserByEmailPg,
  findWorkspacesForEmailPg,
  getOrganizationBySlugPg,
  getPeoplePg,
  getUserProfilePg,
  listOrganizationsPg,
  provisionOrganizationPg,
  recordOnboardingRequestPg,
} from "../../app/lib/db/core-repo";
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

const baseOrg = {
  id: 1,
  slug: "demo-org",
  name: "Demo Org",
  isHidden: false,
  organizationType: "Theater",
};
const adminPerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  firstName: "Ada",
  lastName: "Admin",
  fullName: "Ada Admin",
  email: "ada@example.com",
  roles: ["Admin"],
  passwordHash: "fakehash",
  familyId: 5,
  phone: "555-0100",
  address: "1 Main St",
  city: "Austin",
  dateOfBirth: "1990-01-01",
  headshotUrl: "https://cdn.example.com/a.jpg",
};
const guestPerson = {
  id: 11,
  baserowId: 110,
  organizationId: 1,
  firstName: "Gus",
  lastName: "Guest",
  fullName: "Gus Guest",
  email: "ada@example.com",
  roles: ["Guest"],
  passwordHash: null,
  familyId: 5,
  dateOfBirth: "2012-05-01",
};

test("org reads, workspaces, findBestPersonByEmail, findUserByEmailPg, getUserProfilePg, getPeoplePg", async () => {
  restoreCache = installDbCache({ organizations: [], people: [] });
  assert.equal(await getOrganizationBySlugPg("  "), null);
  assert.equal(await getOrganizationBySlugPg("missing"), null);
  assert.equal(await findBestPersonByEmail(1, "ada@example.com"), null);
  assert.equal(await findUserByEmailPg("missing", "ada@example.com"), null);
  assert.equal(await getUserProfilePg("missing", "ada@example.com"), null);
  assert.deepEqual(await getPeoplePg("missing"), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [
      { ...guestPerson, slug: "demo-org", orgName: "Demo Org", isHidden: false },
      { ...adminPerson, slug: "demo-org", orgName: "Demo Org", isHidden: false },
    ],
  });

  const org = await getOrganizationBySlugPg("DEMO-ORG");
  assert.ok(org);
  assert.equal((await listOrganizationsPg()).length, 1);

  const emptyWs = await findWorkspacesForEmailPg("  ");
  assert.equal(emptyWs.matched.length, 0);
  assert.equal(emptyWs.otherTenants.length, 1);

  const ws = await findWorkspacesForEmailPg("ada@example.com");
  assert.equal(ws.matched.length, 1);
  assert.equal(ws.matched[0].role, "Admin");

  const best = await findBestPersonByEmail(1, "ada@example.com");
  assert.equal(best?.id, 10);

  assert.equal(await findUserByEmailPg("demo-org", "  "), null);
  const found = await findUserByEmailPg("demo-org", "ada@example.com");
  assert.ok(found);
  assert.equal(found.role, "Admin");

  const profile = await getUserProfilePg("demo-org", "ada@example.com");
  assert.ok(profile);
  assert.equal(profile.familyMembers.length, 2);

  const people = await getPeoplePg("demo-org");
  assert.equal(people.length, 2);
});

test("createGoogleUserPg, recordOnboardingRequestPg, provisionOrganizationPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await createGoogleUserPg("missing", { email: "a@b.com" }), null);
  assert.equal(
    (await provisionOrganizationPg({
      organizationName: "New Org",
      slug: "new-org",
      creatorEmail: "bad-email",
      creatorName: "Owner",
    })).success,
    false
  );
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [] });
  assert.equal(await createGoogleUserPg("demo-org", { email: "bad" }), null);
  const gUser = await createGoogleUserPg("demo-org", {
    name: "Google User",
    email: "g@example.com",
    image: "https://cdn.example.com/g.jpg",
  });
  assert.ok(gUser);

  // Duplicate slug fails
  assert.equal(
    (await provisionOrganizationPg({
      organizationName: "Dup",
      slug: "demo-org",
      creatorEmail: "owner@example.com",
      creatorName: "Owner",
    })).success,
    false
  );
  restoreCache();

  restoreCache = installDbCache({
    organizations: [],
    organization_onboarding_requests: [{ id: 7 }],
  });
  const req = await recordOnboardingRequestPg({
    organizationName: "Brand New",
    requestedSlug: "brand-new",
    organizationType: "Theater",
    contactName: "Sam",
    contactEmail: "sam@example.com",
    notes: "Hello",
  });
  assert.ok(req);

  const prov = await provisionOrganizationPg({
    organizationName: "Brand New",
    slug: "brand-new",
    creatorEmail: "sam@example.com",
    creatorName: "Sam Creator",
  });
  assert.equal(prov.success, true);
});
