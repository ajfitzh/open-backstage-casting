import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  checkRateLimit,
  recordFailedAttempt,
  clearRateLimit,
  resetMemoryRateLimits,
} from "../../app/lib/auth-rate-limit.ts";
import { schema } from "../../db/index.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";

describe("durable auth rate limiting & abuse controls", () => {
  const testKey = "test:auth:user-abuse-check";

  beforeEach(async () => {
    resetMemoryRateLimits();
    await clearRateLimit(testKey);
  });

  it("permits initial attempts within threshold", async () => {
    const status = await checkRateLimit(testKey, 5, 60000);
    assert.equal(status.allowed, true);
    assert.equal(status.remainingAttempts, 5);
  });

  it("locks out requests when the maximum attempt threshold is reached", async () => {
    for (let i = 1; i < 5; i++) {
      const res = await recordFailedAttempt(testKey, 5, 60000, 60000);
      assert.equal(res.allowed, true);
      assert.equal(res.remainingAttempts, 5 - i);
    }

    // 5th attempt triggers block
    const blocked = await recordFailedAttempt(testKey, 5, 60000, 60000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remainingAttempts, 0);
    assert.ok(blocked.blockedUntil instanceof Date);

    // Subsequent check reports blocked
    const check = await checkRateLimit(testKey, 5, 60000);
    assert.equal(check.allowed, false);
    assert.equal(check.remainingAttempts, 0);
  });

  it("clears rate limit explicitly upon successful authentication", async () => {
    await recordFailedAttempt(testKey, 5, 60000, 60000);
    await recordFailedAttempt(testKey, 5, 60000, 60000);

    await clearRateLimit(testKey);

    const fresh = await checkRateLimit(testKey, 5, 60000);
    assert.equal(fresh.allowed, true);
    assert.equal(fresh.remainingAttempts, 5);
  });

  it("resets after the sliding window expires", async () => {
    // window of 10ms
    await recordFailedAttempt(testKey, 2, 10, 10);
    await new Promise((resolve) => setTimeout(resolve, 25));

    const status = await checkRateLimit(testKey, 2, 10);
    assert.equal(status.allowed, true);
    assert.equal(status.remainingAttempts, 2);
  });
});

describe("durable Postgres auth rate limiting", () => {
  const key = "pg:auth:user-abuse-check";
  let restoreDb: (() => void) | undefined;
  const originalUrl = process.env.DATABASE_URL;

  it("reads, records, blocks, and clears durable rate-limit rows", async () => {
    const now = new Date();
    restoreDb = installDbCache({
      auth_rate_limits: [],
    });
    const fresh = await checkRateLimit(key, 3, 60_000);
    assert.equal(fresh.allowed, true);

    restoreDb();
    restoreDb = installDbCache({
      auth_rate_limits: [
        {
          key,
          attempts: 3,
          firstAttemptAt: now,
          lastAttemptAt: now,
          blockedUntil: new Date(now.getTime() + 60_000),
        },
      ],
    });
    const blocked = await checkRateLimit(key, 3, 60_000);
    assert.equal(blocked.allowed, false);

    restoreDb();
    restoreDb = installDbCache({
      auth_rate_limits: [
        {
          key,
          attempts: 1,
          firstAttemptAt: new Date(now.getTime() - 120_000),
          lastAttemptAt: now,
          blockedUntil: null,
        },
      ],
    });
    const expired = await checkRateLimit(key, 3, 60_000);
    assert.equal(expired.allowed, true);

    restoreDb();
    restoreDb = installDbCache({
      auth_rate_limits: [
        {
          key,
          attempts: 1,
          firstAttemptAt: now,
          lastAttemptAt: now,
          blockedUntil: null,
        },
      ],
    });
    const recorded = await recordFailedAttempt(key, 3, 60_000, 60_000);
    assert.equal(recorded.allowed, true);
    await clearRateLimit(key);
    restoreDb();
    restoreDb = undefined;
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });
});

describe("auth schema definitions", () => {
  it("defines auth_rate_limits with key, attempts, timestamps, and blocked_until", () => {
    assert.ok(schema.authRateLimits, "schema.authRateLimits table must exist");
    assert.ok(schema.authRateLimits.key, "key column must exist");
    assert.ok(schema.authRateLimits.attempts, "attempts column must exist");
    assert.ok(schema.authRateLimits.firstAttemptAt, "firstAttemptAt column must exist");
    assert.ok(schema.authRateLimits.lastAttemptAt, "lastAttemptAt column must exist");
    assert.ok(schema.authRateLimits.blockedUntil, "blockedUntil column must exist");
  });
});

describe("authentication PII log redaction", () => {
  const authSource = readFileSync(
    new URL("../../auth.ts", import.meta.url),
    "utf8"
  );
  const passwordResetSource = readFileSync(
    new URL("../../app/actions/password-reset.ts", import.meta.url),
    "utf8"
  );

  it("does not log plain-text email or password in auth.ts", () => {
    // Verify no console log outputs user email
    assert.equal(
      /console\.(log|info|warn|error)\([^)]*Email:\s*["'`]\$\{email\}/.test(
        authSource
      ),
      false,
      "Must not log email variable in console output"
    );

    // Verify no console log outputs password
    assert.equal(
      /console\.(log|info|warn|error)\([^)]*password/i.test(authSource) &&
        /console\.(log|info|warn|error)\([^)]*\$\{rawPassword\}/.test(authSource),
      false,
      "Must not log raw passwords in console output"
    );

    // Verify user full name is not logged
    assert.equal(
      /console\.(log|info|warn|error)\([^)]*\$\{user\.name\}/.test(authSource),
      false,
      "Must not log user.name in console output"
    );

    // Verify OAuth auto-registration does not log plain-text email
    assert.equal(
      /console\.(log|info|warn|error)\([^)]*Auto-registering[^)]*\$\{email\}/.test(
        authSource
      ),
      false,
      "Must not log email during OAuth auto-registration"
    );
  });

  it("enforces abuse controls in password reset without leaking recipient emails in logs", () => {
    assert.equal(
      /console\.error\("[^"]*",\s*err\)/.test(passwordResetSource),
      false,
      "Must not log unredacted error objects in password reset send"
    );
    assert.match(
      passwordResetSource,
      /checkRateLimit\(\s*emailAbuseKey/
    );
    assert.match(
      passwordResetSource,
      /checkRateLimit\(\s*ipAbuseKey/
    );
  });
});
