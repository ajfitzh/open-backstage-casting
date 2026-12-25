import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  commitAuthorizedPasswordChangePg,
  getOrganizationBillingPg,
  getPasswordAccountPg,
  getTenantAccessProfilePg,
  issueAccountSetupTokenPg,
  loadPasswordTokenProofPg,
  registerUserPg,
  updateOrganizationBillingPg,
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
  plan: "pro",
  settings: {
    stripeCustomerId: "cus_123",
    stripeSubscriptionId: "sub_123",
    subscriptionStatus: "active",
    currentPeriodEnd: "2027-01-01",
  },
};
const guestPerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  firstName: "Pat",
  lastName: "Guest",
  fullName: "Pat Guest",
  email: "pat@example.com",
  passwordHash: null as string | null,
  roles: ["Guest"],
};

test("getPasswordAccountPg, getTenantAccessProfilePg, issueAccountSetupTokenPg, loadPasswordTokenProofPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.deepEqual(await getPasswordAccountPg("missing", "pat@example.com"), { exists: false });
  assert.equal(await getTenantAccessProfilePg("missing", "pat@example.com"), null);
  assert.deepEqual(await issueAccountSetupTokenPg("missing", "pat@example.com"), { status: "missing" });
  assert.equal((await loadPasswordTokenProofPg("missing", "tok")).valid, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [guestPerson] });
  assert.deepEqual(await getPasswordAccountPg("demo-org", "  "), { exists: false });

  const acct = await getPasswordAccountPg("demo-org", "pat@example.com");
  assert.equal(acct.exists, true);
  if (acct.exists) assert.equal(acct.hasPassword, false);

  const profile = await getTenantAccessProfilePg("demo-org", "pat@example.com");
  assert.ok(profile);
  assert.equal(profile.name, "Pat Guest");

  const issued = await issueAccountSetupTokenPg("demo-org", "pat@example.com");
  assert.equal(issued.status, "passwordless");

  assert.equal((await loadPasswordTokenProofPg("demo-org", "  ")).valid, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [{ ...guestPerson, passwordHash: "fakehash" }],
  });
  assert.deepEqual(await issueAccountSetupTokenPg("demo-org", "pat@example.com"), { status: "has_password" });
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    password_reset_tokens: [
      {
        purpose: "setup",
        email: "pat@example.com",
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      },
    ],
  });
  const proof = await loadPasswordTokenProofPg("demo-org", "raw-token");
  assert.equal(proof.valid, true);
  assert.equal(proof.purpose, "setup");
});

test("commitAuthorizedPasswordChangePg and registerUserPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await commitAuthorizedPasswordChangePg("missing", "a@b.com", "h", { allowOverwrite: true, upgradeGuest: false })).success, false);
  assert.equal((await registerUserPg("missing", { firstName: "A", lastName: "B", email: "a@b.com", hashedPassword: "h" })).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [] });
  assert.equal((await commitAuthorizedPasswordChangePg("demo-org", "  ", "h", { allowOverwrite: true, upgradeGuest: false })).success, false);
  assert.equal((await commitAuthorizedPasswordChangePg("demo-org", "a@b.com", "h", { allowOverwrite: true, upgradeGuest: false })).success, false);
  assert.equal((await registerUserPg("demo-org", { firstName: "A", lastName: "B", email: "bad", hashedPassword: "h" })).success, false);
  assert.equal((await registerUserPg("demo-org", { firstName: "New", lastName: "User", email: "new@example.com", hashedPassword: "fakehash" })).success, true);
  restoreCache();

  // Existing user cannot re-register
  restoreCache = installDbCache({ organizations: [baseOrg], people: [guestPerson] });
  assert.equal((await registerUserPg("demo-org", { firstName: "Pat", lastName: "Guest", email: "pat@example.com", hashedPassword: "h" })).success, false);

  // Guest upgrade succeeds without token
  const ok = await commitAuthorizedPasswordChangePg("demo-org", "pat@example.com", "fakehash", {
    allowOverwrite: false,
    upgradeGuest: true,
  });
  assert.equal(ok.success, true);
  restoreCache();

  // Existing password + allowOverwrite=false rejected
  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [{ ...guestPerson, passwordHash: "existing", roles: ["User"] }],
  });
  assert.equal((await commitAuthorizedPasswordChangePg("demo-org", "pat@example.com", "h", { allowOverwrite: false, upgradeGuest: false })).success, false);
  assert.equal((await commitAuthorizedPasswordChangePg("demo-org", "pat@example.com", "h", { allowOverwrite: true, upgradeGuest: true })).success, false);
});

test("getOrganizationBillingPg and updateOrganizationBillingPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getOrganizationBillingPg("missing"), null);
  assert.equal((await updateOrganizationBillingPg("missing", { plan: "team" })).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg] });
  const billing = await getOrganizationBillingPg("demo-org");
  assert.ok(billing);
  assert.equal(billing.plan, "pro");
  assert.equal(billing.stripeCustomerId, "cus_123");

  const updated = await updateOrganizationBillingPg("demo-org", {
    plan: "enterprise",
    stripeCustomerId: "cus_456",
    stripeSubscriptionId: "sub_456",
    subscriptionStatus: "trialing",
    currentPeriodEnd: "2028-01-01",
  });
  assert.equal(updated.success, true);
});
