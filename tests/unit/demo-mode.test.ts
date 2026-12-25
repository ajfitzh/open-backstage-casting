import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  isDemoModeEnabled,
  normalizeDemoPasscodeInput,
  readClientIp,
  readConfiguredDemoPasscode,
  demoCreateRateLimitKey,
  demoPasscodeRateLimitKey,
} from "../../app/lib/demo-mode.ts";
import {
  createDemoAccessCookieValue,
  demoAccessCookieOptions,
  demoPasscodesMatch,
  verifyDemoAccessCookieValue,
  verifyDemoPasscodeAttempt,
} from "../../app/lib/demo-passcode.ts";
import {
  checkRateLimit,
  recordFailedAttempt,
  resetMemoryRateLimits,
} from "../../app/lib/auth-rate-limit.ts";
import { getDemoJourney, DEMO_JOURNEYS } from "../../lib/test-scenarios/demo-journeys.ts";
import {
  createDemoTenantCookieValue,
  verifyDemoTenantCookieValue,
} from "../../app/lib/demo-tenant-cookie.ts";
import { isDemoLiveStripeBlocked } from "../../app/lib/demo-mode.ts";
import { getStripeClient } from "../../app/lib/stripe-helpers.ts";

const enabledEnv = {
  DEMO_MODE: "true",
  ENABLE_TEST_SCENARIOS: "true",
  DEMO_PASSCODE: "1357",
  NEXTAUTH_SECRET: "demo-test-secret",
};

describe("demo mode gate", () => {
  it("stays off unless DEMO_MODE and scenarios are enabled", () => {
    assert.equal(isDemoModeEnabled({}), false);
    assert.equal(isDemoModeEnabled({ DEMO_MODE: "true" }), false);
    assert.equal(
      isDemoModeEnabled({ DEMO_MODE: "true", ENABLE_TEST_SCENARIOS: "true" }),
      true
    );
  });

  it("keeps the main production project closed even if DEMO_MODE leaks", () => {
    assert.equal(
      isDemoModeEnabled({
        DEMO_MODE: "true",
        ENABLE_TEST_SCENARIOS: "true",
        VERCEL_ENV: "production",
      }),
      false
    );
    assert.equal(
      isDemoModeEnabled({
        DEMO_MODE: "true",
        ENABLE_TEST_SCENARIOS: "true",
        VERCEL_ENV: "production",
        DEMO_VERCEL_PROJECT_ID: "prj_demo",
        VERCEL_PROJECT_ID: "prj_main",
      }),
      false
    );
  });

  it("opens demo mode on the dedicated production demo project", () => {
    assert.equal(
      isDemoModeEnabled({
        DEMO_MODE: "true",
        ENABLE_TEST_SCENARIOS: "true",
        VERCEL_ENV: "production",
        DEMO_VERCEL_PROJECT_ID: "prj_demo",
        VERCEL_PROJECT_ID: "prj_demo",
      }),
      true
    );
  });

  it("leaves preview demo behavior unchanged", () => {
    assert.equal(
      isDemoModeEnabled({
        DEMO_MODE: "true",
        ENABLE_TEST_SCENARIOS: "true",
        VERCEL_ENV: "preview",
      }),
      true
    );
  });

  it("accepts only a 4-digit configured passcode", () => {
    assert.equal(readConfiguredDemoPasscode({ DEMO_PASSCODE: "1357" }), "1357");
    assert.equal(readConfiguredDemoPasscode({ DEMO_PASSCODE: "24" }), null);
    assert.equal(readConfiguredDemoPasscode({ DEMO_PASSCODE: "abcd" }), null);
  });
});

describe("demo passcode", () => {
  it("normalizes numeric keypad input", () => {
    assert.equal(normalizeDemoPasscodeInput("1 3-5 7"), "1357");
    assert.equal(normalizeDemoPasscodeInput("13579"), "1357");
  });

  it("compares passcodes without leaking length through the hash check", () => {
    assert.equal(demoPasscodesMatch("1357", "1357"), true);
    assert.equal(demoPasscodesMatch("1357", "2468"), false);
  });

  it("accepts the configured code only when demo mode is on", () => {
    assert.equal(verifyDemoPasscodeAttempt("1357", enabledEnv), true);
    assert.equal(verifyDemoPasscodeAttempt("0000", enabledEnv), false);
    assert.equal(
      verifyDemoPasscodeAttempt("1357", { ...enabledEnv, VERCEL_ENV: "production" }),
      false
    );
    assert.equal(
      verifyDemoPasscodeAttempt("1357", {
        ...enabledEnv,
        VERCEL_ENV: "production",
        DEMO_VERCEL_PROJECT_ID: "prj_demo",
        VERCEL_PROJECT_ID: "prj_demo",
      }),
      true
    );
  });

  it("signs and verifies the remembered access cookie", () => {
    const value = createDemoAccessCookieValue({ env: enabledEnv, nowMs: 1_000, ttlMs: 5_000 });
    assert.ok(value);
    assert.equal(
      verifyDemoAccessCookieValue(value, { env: enabledEnv, nowMs: 2_000 }),
      true
    );
    assert.equal(
      verifyDemoAccessCookieValue(value, { env: enabledEnv, nowMs: 7_000 }),
      false
    );
    assert.equal(
      verifyDemoAccessCookieValue("tampered.cookie", { env: enabledEnv, nowMs: 2_000 }),
      false
    );
  });

  it("scopes the access cookie to the demo host family", () => {
    const deployed = demoAccessCookieOptions("demo.open-backstage.org");
    assert.equal(deployed.domain, ".demo.open-backstage.org");
    assert.equal(deployed.secure, true);
    const local = demoAccessCookieOptions("demo.localhost:3001");
    assert.equal(local.domain, undefined);
    assert.equal(local.secure, false);
  });
});

describe("demo rate limits", () => {
  beforeEach(() => {
    resetMemoryRateLimits();
  });

  it("reads the first forwarded IP and builds stable keys", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" });
    assert.equal(readClientIp(headers), "203.0.113.9");
    assert.equal(demoPasscodeRateLimitKey("203.0.113.9"), "demo-passcode:203.0.113.9");
    assert.equal(demoCreateRateLimitKey("203.0.113.9"), "demo-create:203.0.113.9");
  });

  it("blocks further passcode checks after a handful of failures", async () => {
    const key = demoPasscodeRateLimitKey("198.51.100.20");
    for (let i = 0; i < 5; i++) {
      await recordFailedAttempt(key, 5, 60_000, 60_000);
    }
    const blocked = await checkRateLimit(key, 5, 60_000);
    assert.equal(blocked.allowed, false);
  });
});

describe("demo tenant cookie", () => {
  it("accepts a signed unexpired scenario tenant and rejects tampering", async () => {
    const value = await createDemoTenantCookieValue({
      tenantSlug: "scn-check-in-ab12",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      secret: "demo-test-secret",
    });
    assert.ok(value);
    assert.equal(await verifyDemoTenantCookieValue(value, "demo-test-secret"), "scn-check-in-ab12");
    assert.equal(await verifyDemoTenantCookieValue(`${value}x`, "demo-test-secret"), null);
    assert.equal(await verifyDemoTenantCookieValue(value, "other-secret"), null);
  });

  it("rejects non-scenario tenants and expired cookies", async () => {
    assert.equal(
      await createDemoTenantCookieValue({
        tenantSlug: "qa",
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        secret: "demo-test-secret",
      }),
      null
    );
    const expired = await createDemoTenantCookieValue({
      tenantSlug: "scn-check-in-ab12",
      expiresAt: new Date(Date.now() - 1_000).toISOString(),
      secret: "demo-test-secret",
    });
    assert.equal(await verifyDemoTenantCookieValue(expired, "demo-test-secret"), null);
  });
});

describe("demo live stripe guard", () => {
  it("blocks live keys only in demo mode and never needs the full secret", () => {
    assert.equal(
      isDemoLiveStripeBlocked({
        DEMO_MODE: "true",
        ENABLE_TEST_SCENARIOS: "true",
        STRIPE_SECRET_KEY: "sk_live_example",
      }),
      true
    );
    assert.equal(
      isDemoLiveStripeBlocked({
        DEMO_MODE: "true",
        ENABLE_TEST_SCENARIOS: "true",
        STRIPE_SECRET_KEY: "sk_test_example",
      }),
      false
    );
    assert.equal(
      isDemoLiveStripeBlocked({
        ENABLE_TEST_SCENARIOS: "true",
        STRIPE_SECRET_KEY: "sk_live_example",
      }),
      false
    );
  });

  it("refuses to construct a Stripe client when demo mode sees a live key", () => {
    const previous = {
      DEMO_MODE: process.env.DEMO_MODE,
      ENABLE_TEST_SCENARIOS: process.env.ENABLE_TEST_SCENARIOS,
      STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
      VERCEL_ENV: process.env.VERCEL_ENV,
    };
    process.env.DEMO_MODE = "true";
    process.env.ENABLE_TEST_SCENARIOS = "true";
    process.env.STRIPE_SECRET_KEY = "sk_live_example";
    delete process.env.VERCEL_ENV;
    try {
      assert.throws(() => getStripeClient(), /Payments are simulated in the demo/);
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});

describe("demo journeys", () => {
  it("exposes the family-facing practice paths", () => {
    assert.equal(DEMO_JOURNEYS.length >= 5, true);
    assert.equal(getDemoJourney("check-in")?.persona, "checkin");
    assert.equal(getDemoJourney("tickets")?.scenario, "tickets-on-sale");
    assert.equal(getDemoJourney("missing"), null);
  });
});
