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
import { now, todayIso } from "../../app/lib/scenario-clock.ts";
import { rejectIfGated } from "../../app/lib/test-scenarios-http.ts";
import { withRequestContext } from "./helpers/request-context.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";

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

test("dedicated demo production project can enable scenarios", () => {
  assert.equal(
    areTestScenariosEnabled({
      ENABLE_TEST_SCENARIOS: "true",
      VERCEL_ENV: "production",
      DEMO_MODE: "true",
      DEMO_VERCEL_PROJECT_ID: "prj_demo",
      VERCEL_PROJECT_ID: "prj_demo",
    }),
    true
  );
  assert.equal(
    areTestScenariosEnabled({
      ENABLE_TEST_SCENARIOS: "true",
      VERCEL_ENV: "production",
      DEMO_MODE: "true",
      VERCEL_PROJECT_ID: "prj_main",
    }),
    false
  );
  assert.equal(
    areTestScenariosEnabled({
      ENABLE_TEST_SCENARIOS: "true",
      VERCEL_ENV: "production",
      DEMO_MODE: "true",
      DEMO_VERCEL_PROJECT_ID: "prj_demo",
      VERCEL_PROJECT_ID: "prj_main",
    }),
    false
  );
  assert.equal(
    areTestScenariosEnabled({
      ENABLE_TEST_SCENARIOS: "true",
      VERCEL_ENV: "preview",
    }),
    true
  );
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

test("scenario clock uses wall time unless a request override is present", async () => {
  const previous = process.env.ENABLE_TEST_SCENARIOS;
  delete process.env.ENABLE_TEST_SCENARIOS;
  const wall = await now();
  assert.ok(Math.abs(wall.getTime() - Date.now()) < 5_000);
  assert.match(await todayIso(), /^\d{4}-\d{2}-\d{2}$/);

  process.env.ENABLE_TEST_SCENARIOS = "true";
  const overridden = await withRequestContext(
    { headers: { host: "localhost:3001", "x-test-scenario-now": "2026-05-15T16:00:00.000Z" } },
    () => now()
  );
  assert.equal(overridden.toISOString(), "2026-05-15T16:00:00.000Z");

  const cookieNow = await withRequestContext(
    {
      headers: { host: "localhost:3001" },
      cookies: { ob_test_scenario_now: "2026-06-01T00:00:00.000Z" },
    },
    () => now()
  );
  assert.equal(cookieNow.toISOString(), "2026-06-01T00:00:00.000Z");

  const restoreDb = installDbCache({
    organizations: [
      {
        id: 1,
        slug: "scn-clock-ab12",
        settings: { testScenario: { clockNow: "2026-07-04T12:00:00.000Z" } },
      },
    ],
  });
  try {
    const tenantNow = await withRequestContext(
      { headers: { host: "scn-clock-ab12.localhost:3001" } },
      () => now()
    );
    assert.equal(tenantNow.toISOString(), "2026-07-04T12:00:00.000Z");
  } finally {
    restoreDb();
    if (previous === undefined) delete process.env.ENABLE_TEST_SCENARIOS;
    else process.env.ENABLE_TEST_SCENARIOS = previous;
  }
});

test("rejectIfGated returns 404 when disabled and 401 without a token", () => {
  const previousFlag = process.env.ENABLE_TEST_SCENARIOS;
  delete process.env.ENABLE_TEST_SCENARIOS;
  delete process.env.VERCEL_ENV;
  const disabled = rejectIfGated(new Request("http://localhost/api/test/scenarios"));
  assert.equal(disabled?.status, 404);
  if (previousFlag === undefined) delete process.env.ENABLE_TEST_SCENARIOS;
  else process.env.ENABLE_TEST_SCENARIOS = previousFlag;

  const previous = {
    ENABLE_TEST_SCENARIOS: process.env.ENABLE_TEST_SCENARIOS,
    TEST_SCENARIOS_TOKEN: process.env.TEST_SCENARIOS_TOKEN,
    VERCEL_ENV: process.env.VERCEL_ENV,
  };
  process.env.ENABLE_TEST_SCENARIOS = "true";
  process.env.TEST_SCENARIOS_TOKEN = "secret";
  delete process.env.VERCEL_ENV;
  try {
    const unauthorized = rejectIfGated(new Request("http://localhost/api/test/scenarios"));
    assert.equal(unauthorized?.status, 401);
    const allowed = rejectIfGated(
      new Request("http://localhost/api/test/scenarios", {
        headers: { "x-test-scenarios-token": "secret" },
      })
    );
    assert.equal(allowed, null);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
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
