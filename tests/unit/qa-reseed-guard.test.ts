import test from "node:test";
import assert from "node:assert/strict";
import { canRunQaReseed } from "../../app/lib/qa-reseed-guard.ts";

test("rejects with 404 when ENABLE_QA_TESTER_LOGIN is off", () => {
  const result = canRunQaReseed({
    enableQaTesterLogin: false,
    tenantSlug: "qa",
    userEmail: "admin@qa.test",
    userRole: "Admin",
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 404);
});

test("rejects with 403 for any non-qa tenant", () => {
  const result = canRunQaReseed({
    enableQaTesterLogin: true,
    tenantSlug: "cytfred",
    userEmail: "admin@qa.test",
    userRole: "Admin",
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 403);
});

test("rejects with 403 when user is unauthenticated or not a qa admin", () => {
  const unauth = canRunQaReseed({
    enableQaTesterLogin: true,
    tenantSlug: "qa",
    userEmail: null,
    userRole: null,
  });
  assert.equal(unauth.ok, false);
  if (!unauth.ok) assert.equal(unauth.status, 403);

  const parent = canRunQaReseed({
    enableQaTesterLogin: true,
    tenantSlug: "qa",
    userEmail: "parent@qa.test",
    userRole: "Parent",
  });
  assert.equal(parent.ok, false);
  if (!parent.ok) assert.equal(parent.status, 403);
});

test("allows admin@qa.test on qa tenant when flag is enabled", () => {
  const ok = canRunQaReseed({
    enableQaTesterLogin: true,
    tenantSlug: "qa",
    userEmail: "admin@qa.test",
    userRole: "Admin",
  });
  assert.deepEqual(ok, { ok: true });
});
