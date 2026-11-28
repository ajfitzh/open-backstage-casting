import test from "node:test";
import assert from "node:assert/strict";
import {
  createBiometricToken,
  createHandoffToken,
  verifyBiometricToken,
  verifyHandoffToken,
} from "../../app/lib/workspace-handoff.ts";

const TEST_SECRET = "test-secret-for-thespis-biometric-handoff";

test("handoff tokens verify only for matching tenant and purpose", () => {
  const now = 1_700_000_000_000;
  const token = createHandoffToken(
    { email: "Austin@Example.com", name: "Austin", tenant: "cytfred" },
    { secret: TEST_SECRET, ttlSeconds: 60, nowMs: now }
  );

  const ok = verifyHandoffToken(token, "cytfred", { secret: TEST_SECRET, nowMs: now + 30_000 });
  assert.ok(ok);
  assert.equal(ok.email, "austin@example.com");
  assert.equal(ok.tenant, "cytfred");

  // Wrong tenant rejected
  assert.equal(
    verifyHandoffToken(token, "otherorg", { secret: TEST_SECRET, nowMs: now + 30_000 }),
    null
  );

  // Expired rejected
  assert.equal(
    verifyHandoffToken(token, "cytfred", { secret: TEST_SECRET, nowMs: now + 61_000 }),
    null
  );

  // Handoff token cannot be used as biometric token
  assert.equal(
    verifyBiometricToken(token, "cytfred", { secret: TEST_SECRET, nowMs: now + 10_000 }),
    null
  );
});

test("biometric tokens verify for 90 days and cannot be used directly as handoff tokens", () => {
  const now = 1_700_000_000_000;
  const bioToken = createBiometricToken(
    { email: "austin@example.com", name: "Austin", tenant: "cytfred" },
    { secret: TEST_SECRET, nowMs: now }
  );

  // Valid after 30 days
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const ok = verifyBiometricToken(bioToken, "cytfred", {
    secret: TEST_SECRET,
    nowMs: now + thirtyDaysMs,
  });
  assert.ok(ok);
  assert.equal(ok.email, "austin@example.com");
  assert.equal(ok.purpose, "biometric");

  // Rejected as a regular handoff token (must go through POST /api/auth/biometric-exchange)
  assert.equal(
    verifyHandoffToken(bioToken, "cytfred", { secret: TEST_SECRET, nowMs: now + 1_000 }),
    null
  );

  // Expired after 91 days
  const ninetyOneDaysMs = 91 * 24 * 60 * 60 * 1000;
  assert.equal(
    verifyBiometricToken(bioToken, "cytfred", {
      secret: TEST_SECRET,
      nowMs: now + ninetyOneDaysMs,
    }),
    null
  );
});
