import test from "node:test";
import assert from "node:assert/strict";
import {
  createBiometricToken,
  createHandoffToken,
  verifyBiometricToken,
  verifyHandoffToken,
  computeCredentialFingerprint,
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

test("computeCredentialFingerprint produces deterministic 16-hex fingerprint and handles passwordless", () => {
  const hash1 = "$2a$10$hashedpassword1234567890";
  const fp1 = computeCredentialFingerprint(hash1);
  const fp2 = computeCredentialFingerprint(hash1);
  assert.equal(fp1, fp2);
  assert.equal(fp1.length, 16);
  assert.match(fp1, /^[0-9a-f]{16}$/);

  // Changes when password hash changes
  const hash2 = "$2a$10$differenthashedpassword";
  const fpDifferent = computeCredentialFingerprint(hash2);
  assert.notEqual(fp1, fpDifferent);

  // Passwordless / OAuth accounts (null, empty, undefined)
  assert.equal(computeCredentialFingerprint(null), "no-pwd");
  assert.equal(computeCredentialFingerprint(""), "no-pwd");
  assert.equal(computeCredentialFingerprint(undefined), "no-pwd");
});

test("biometric token with passwordHash embeds fingerprint and revokes when password hash changes", () => {
  const now = 1_700_000_000_000;
  const initialHash = "$2a$10$initialPasswordHash";
  const token = createBiometricToken(
    { email: "austin@example.com", name: "Austin", tenant: "cytfred" },
    { secret: TEST_SECRET, nowMs: now, passwordHash: initialHash }
  );

  const verified = verifyBiometricToken(token, "cytfred", {
    secret: TEST_SECRET,
    nowMs: now + 1_000,
  });
  assert.ok(verified);
  assert.equal(verified.email, "austin@example.com");
  assert.equal(verified.pwdFingerprint, computeCredentialFingerprint(initialHash));

  // Check simulated exchange verification before password update (matches)
  const currentHashBefore = initialHash;
  assert.equal(verified.pwdFingerprint, computeCredentialFingerprint(currentHashBefore));

  // Check simulated exchange verification after password update (mismatches -> revoked)
  const updatedHash = "$2a$10$newlyUpdatedPasswordHash";
  assert.notEqual(verified.pwdFingerprint, computeCredentialFingerprint(updatedHash));

  // A newly issued token after password change works with the updated hash
  const newToken = createBiometricToken(
    { email: "austin@example.com", name: "Austin", tenant: "cytfred" },
    { secret: TEST_SECRET, nowMs: now + 2_000, passwordHash: updatedHash }
  );
  const newVerified = verifyBiometricToken(newToken, "cytfred", {
    secret: TEST_SECRET,
    nowMs: now + 2_500,
  });
  assert.ok(newVerified);
  assert.equal(newVerified.pwdFingerprint, computeCredentialFingerprint(updatedHash));
});

test("legacy biometric tokens without pwdFingerprint remain valid for backward compatibility", () => {
  const now = 1_700_000_000_000;
  // Legacy token creation without passwordHash option
  const legacyToken = createBiometricToken(
    { email: "legacy@example.com", name: "Legacy", tenant: "cytfred" },
    { secret: TEST_SECRET, nowMs: now }
  );

  const verified = verifyBiometricToken(legacyToken, "cytfred", {
    secret: TEST_SECRET,
    nowMs: now + 1_000,
  });
  assert.ok(verified);
  assert.equal(verified.pwdFingerprint, undefined);
});

test("passwordless / OAuth accounts function consistently with no-pwd sentinel", () => {
  const now = 1_700_000_000_000;
  const oauthToken = createBiometricToken(
    { email: "oauth@example.com", name: "OAuth User", tenant: "cytfred" },
    { secret: TEST_SECRET, nowMs: now, passwordHash: null }
  );

  const verified = verifyBiometricToken(oauthToken, "cytfred", {
    secret: TEST_SECRET,
    nowMs: now + 1_000,
  });
  assert.ok(verified);
  assert.equal(verified.pwdFingerprint, "no-pwd");
  assert.equal(verified.pwdFingerprint, computeCredentialFingerprint(null));

  // If the user subsequently sets a password, the token is revoked
  const newPasswordHash = "$2a$10$userFinallySetAPassword";
  assert.notEqual(verified.pwdFingerprint, computeCredentialFingerprint(newPasswordHash));
});
