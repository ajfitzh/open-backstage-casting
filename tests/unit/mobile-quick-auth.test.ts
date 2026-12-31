import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_MOBILE_QA_EMAIL,
  buildMobileAuthPayload,
  listMobileQaTesterAccounts,
  parseDemoScenarioRequest,
  resolveMobileQaTesterRequest,
} from "../../app/lib/mobile-quick-auth.ts";
import { verifyBearerToken, verifyMobileRefreshToken } from "../../app/lib/mobile-bearer.ts";
import { verifyBiometricToken } from "../../app/lib/workspace-handoff.ts";

const originalNodeEnv = process.env.NODE_ENV;
const originalQaFlag = process.env.ENABLE_QA_TESTER_LOGIN;

function restoreEnv() {
  if (originalNodeEnv === undefined) {
    delete (process.env as Record<string, string | undefined>).NODE_ENV;
  } else {
    (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
  }
  if (originalQaFlag === undefined) {
    delete process.env.ENABLE_QA_TESTER_LOGIN;
  } else {
    process.env.ENABLE_QA_TESTER_LOGIN = originalQaFlag;
  }
}

describe("mobile quick-auth QA tester helpers", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("lists public QA tester accounts without passwords when enabled", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.ENABLE_QA_TESTER_LOGIN = "true";

    const result = listMobileQaTesterAccounts();
    assert.equal(result.enabled, true);
    assert.equal(result.tenant, "qa");
    assert.ok(result.accounts.length >= 5);
    for (const account of result.accounts) {
      assert.equal("password" in account, false);
      assert.ok(account.email.endsWith("@qa.test"));
    }
  });

  it("returns disabled and empty accounts when QA login is off", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.ENABLE_QA_TESTER_LOGIN = "false";

    const result = listMobileQaTesterAccounts();
    assert.equal(result.enabled, false);
    assert.deepEqual(result.accounts, []);
  });

  it("resolves default and explicit QA accounts and rejects non-QA tenants or unknown emails", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.ENABLE_QA_TESTER_LOGIN = "true";

    const fallback = resolveMobileQaTesterRequest({});
    assert.equal(fallback.ok, true);
    if (fallback.ok) {
      assert.equal(fallback.tenant, "qa");
      assert.equal(fallback.account.email, DEFAULT_MOBILE_QA_EMAIL);
    }

    const parent = resolveMobileQaTesterRequest({ email: "  PARENT@qa.test ", tenant: "QA" });
    assert.equal(parent.ok, true);
    if (parent.ok) {
      assert.equal(parent.account.email, "parent@qa.test");
    }

    const wrongTenant = resolveMobileQaTesterRequest({ tenant: "cytfred", email: "parent@qa.test" });
    assert.equal(wrongTenant.ok, false);
    if (!wrongTenant.ok) {
      assert.equal(wrongTenant.status, 403);
    }

    const unknownEmail = resolveMobileQaTesterRequest({ tenant: "qa", email: "real@example.com" });
    assert.equal(unknownEmail.ok, false);
    if (!unknownEmail.ok) {
      assert.equal(unknownEmail.status, 400);
    }

    const nonStringTenant = resolveMobileQaTesterRequest({ tenant: 123, email: "admin@qa.test" });
    assert.equal(nonStringTenant.ok, true);

    process.env.ENABLE_QA_TESTER_LOGIN = "false";
    const disabled = resolveMobileQaTesterRequest({ email: "director@qa.test" });
    assert.equal(disabled.ok, false);
    if (!disabled.ok) {
      assert.equal(disabled.status, 403);
    }
  });
});

describe("mobile quick-auth demo scenario parser", () => {
  it("parses journey, scenario, and switch intents", () => {
    const journey = parseDemoScenarioRequest({
      intent: "journey",
      journey: "casting-night",
      passcode: "1 3-5 7",
    });
    assert.equal(journey.ok, true);
    if (journey.ok && journey.intent === "journey") {
      assert.equal(journey.passcode, "1357");
      assert.equal(journey.journey.scenario, "casting-night");
      assert.equal(journey.journey.persona, "artistic");
    }

    const scenarioDefaultPersona = parseDemoScenarioRequest({
      intent: "scenario",
      scenario: "callbacks",
      passcode: "2468",
    });
    assert.equal(scenarioDefaultPersona.ok, true);
    if (scenarioDefaultPersona.ok && scenarioDefaultPersona.intent === "scenario") {
      assert.equal(scenarioDefaultPersona.scenario, "callbacks");
      assert.equal(scenarioDefaultPersona.persona, "director");
    }

    const scenarioExplicitPersona = parseDemoScenarioRequest({
      intent: "scenario",
      scenario: "rehearsals-week-1",
      persona: "parent",
      passcode: "2468",
    });
    assert.equal(scenarioExplicitPersona.ok, true);
    if (scenarioExplicitPersona.ok && scenarioExplicitPersona.intent === "scenario") {
      assert.equal(scenarioExplicitPersona.persona, "parent");
    }

    const roleSwitch = parseDemoScenarioRequest({
      intent: "switch",
      tenant: "SCN-callbacks-abc123",
      persona: "checkin",
    });
    assert.equal(roleSwitch.ok, true);
    if (roleSwitch.ok && roleSwitch.intent === "switch") {
      assert.equal(roleSwitch.tenant, "scn-callbacks-abc123");
      assert.equal(roleSwitch.persona, "checkin");
      assert.equal(roleSwitch.passcode, "");
    }
  });

  it("rejects malformed payloads and unknown journeys, scenarios, tenants, or personas", () => {
    assert.equal(parseDemoScenarioRequest(null).ok, false);
    assert.equal(parseDemoScenarioRequest("bad").ok, false);
    assert.equal(parseDemoScenarioRequest({ intent: "unknown" }).ok, false);
    assert.equal(parseDemoScenarioRequest({ intent: "journey", journey: "missing" }).ok, false);
    assert.equal(parseDemoScenarioRequest({ intent: "journey" }).ok, false);
    assert.equal(parseDemoScenarioRequest({ intent: "scenario", scenario: "nope" }).ok, false);
    assert.equal(parseDemoScenarioRequest({ intent: "scenario" }).ok, false);
    assert.equal(
      parseDemoScenarioRequest({ intent: "scenario", scenario: "callbacks", persona: "invalid" }).ok,
      false
    );
    assert.equal(
      parseDemoScenarioRequest({ intent: "switch", tenant: "cytfred", persona: "director" }).ok,
      false
    );
    assert.equal(
      parseDemoScenarioRequest({ intent: "switch", tenant: "scn-callbacks-abc", persona: "bad" }).ok,
      false
    );
    assert.equal(parseDemoScenarioRequest({ intent: "switch" }).ok, false);
  });
});

describe("buildMobileAuthPayload", () => {
  it("mints matching access, refresh, and biometric tokens for staff and parent roles", () => {
    const secret = "unit-test-secret";
    const nowMs = Date.UTC(2026, 5, 1, 12, 0, 0);

    const staffPayload = buildMobileAuthPayload(
      {
        email: "director@qa.test",
        name: "Dana Director",
        tenant: "qa",
        role: "Director",
        appPasswordHash: "$2a$10$hash",
      },
      { secret, nowMs }
    );

    assert.equal(staffPayload.role, "Director");
    assert.equal(staffPayload.scope, "staff");
    assert.equal(staffPayload.tokenType, "Bearer");

    const access = verifyBearerToken(staffPayload.accessToken, { secret, nowMs });
    assert.equal(access?.purpose, "mobile-access");
    assert.equal(access?.tenant, "qa");
    assert.equal(access?.scope, "staff");

    const refresh = verifyMobileRefreshToken(staffPayload.refreshToken, "qa", { secret, nowMs });
    assert.equal(refresh?.email, "director@qa.test");

    const bio = verifyBiometricToken(staffPayload.biometricToken, "qa", { secret, nowMs });
    assert.equal(bio?.email, "director@qa.test");
    assert.equal(bio?.pwdFingerprint, access?.pwdFingerprint);

    const defaultRolePayload = buildMobileAuthPayload(
      {
        email: "parent@scn-demo.scn.test",
        name: "Pat Placeholder",
        tenant: "scn-demo",
      },
      { secret, nowMs }
    );
    assert.equal(defaultRolePayload.role, "Parent");
    assert.equal(defaultRolePayload.scope, "parent");
  });
});

describe("mobile quick-auth routes enforce gates", () => {
  it("gates demo-scenario behind isDemoModeEnabled and isDemoLandingHost and supports qa-tester in exchange", () => {
    const demoRoute = readFileSync("app/api/v1/auth/demo-scenario/route.ts", "utf8");
    const exchangeRoute = readFileSync("app/api/v1/auth/exchange/route.ts", "utf8");

    assert.match(demoRoute, /isDemoModeEnabled\(\)/);
    assert.match(demoRoute, /isDemoLandingHost\(/);
    assert.match(demoRoute, /verifyDemoPasscodeAttempt/);
    assert.match(exchangeRoute, /method === "qa-tester"/);
    assert.match(exchangeRoute, /switch-workspace/);
    assert.match(exchangeRoute, /createBiometricToken/);
  });
});
