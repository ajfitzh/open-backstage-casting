import test from "node:test";
import assert from "node:assert/strict";
import {
  areTestScenariosEnabled,
  authorizeTestScenarioRequest,
  isScenarioTenantSlug,
  isVercelProduction,
  readTestScenarioToken,
} from "../../app/lib/test-scenarios-gate.ts";
import {
  addUtcDays,
  parseScenarioInstant,
  toIsoDate,
} from "../../app/lib/scenario-clock-helpers.ts";
import {
  SCENARIO_CATALOG,
  SCENARIO_NAMES,
  getScenarioCatalogEntry,
  isScenarioName,
  scenarioEmail,
} from "../../lib/test-scenarios/catalog.ts";

test("scenario harness stays off unless the explicit flag is set", () => {
  assert.equal(areTestScenariosEnabled({}), false);
  assert.equal(areTestScenariosEnabled({ ENABLE_TEST_SCENARIOS: "false" }), false);
  assert.equal(areTestScenariosEnabled({ ENABLE_TEST_SCENARIOS: "true" }), true);
});

test("Vercel Production hard-disables scenarios even if the flag is set", () => {
  assert.equal(isVercelProduction({ VERCEL_ENV: "production" }), true);
  assert.equal(
    areTestScenariosEnabled({
      ENABLE_TEST_SCENARIOS: "true",
      VERCEL_ENV: "production",
    }),
    false
  );
  const denied = authorizeTestScenarioRequest({
    env: { ENABLE_TEST_SCENARIOS: "true", VERCEL_ENV: "production", TEST_SCENARIOS_TOKEN: "secret" },
    providedToken: "secret",
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.status, 404);
});

test("API calls require the scenario token when the harness is enabled", () => {
  const missing = authorizeTestScenarioRequest({
    env: { ENABLE_TEST_SCENARIOS: "true", TEST_SCENARIOS_TOKEN: "secret" },
    providedToken: null,
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 401);

  const ok = authorizeTestScenarioRequest({
    env: { ENABLE_TEST_SCENARIOS: "true", TEST_SCENARIOS_TOKEN: "secret" },
    providedToken: "secret",
  });
  assert.equal(ok.ok, true);
});

test("disabled harness returns 404 before checking the token", () => {
  const denied = authorizeTestScenarioRequest({
    env: { ENABLE_TEST_SCENARIOS: "false", TEST_SCENARIOS_TOKEN: "secret" },
    providedToken: "secret",
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.status, 404);
});

test("token reader accepts the dedicated header or a bearer token", () => {
  const headers = new Headers({ "x-test-scenarios-token": "abc" });
  assert.equal(readTestScenarioToken(headers), "abc");
  const bearer = new Headers({ authorization: "Bearer xyz" });
  assert.equal(readTestScenarioToken(bearer), "xyz");
});

test("scenario tenant slugs use the scn- prefix", () => {
  assert.equal(isScenarioTenantSlug("scn-auditions-open-ab12cd"), true);
  assert.equal(isScenarioTenantSlug("qa"), false);
  assert.equal(isScenarioTenantSlug("scn-"), false);
});

test("scenario clock helpers parse and offset ISO dates", () => {
  const instant = parseScenarioInstant("2027-05-15T16:00:00.000Z");
  assert.ok(instant);
  assert.equal(toIsoDate(instant!), "2027-05-15");
  assert.equal(toIsoDate(addUtcDays(instant!, 3)), "2027-05-18");
  assert.equal(parseScenarioInstant("not-a-date"), null);
});

test("catalog scenarios build forward and use fake persona emails", () => {
  assert.equal(SCENARIO_NAMES.length, SCENARIO_CATALOG.length);
  assert.equal(isScenarioName("casting-night"), true);
  assert.equal(getScenarioCatalogEntry("callbacks").buildsOn, "auditions-open");
  assert.equal(
    scenarioEmail("scn-auditions-open-ab12cd", "director"),
    "director@scn-auditions-open-ab12cd.scn.test"
  );
});
