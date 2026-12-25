// Hard gate for the test-only scenario harness.
// Disabled unless ENABLE_TEST_SCENARIOS=true, and always 404 on Vercel Production.

export const TEST_SCENARIO_TOKEN_HEADER = "x-test-scenarios-token";
export const TEST_SCENARIO_NOW_HEADER = "x-test-scenario-now";
export const TEST_SCENARIO_NOW_COOKIE = "ob_test_scenario_now";
export const TEST_SCENARIO_SLUG_PREFIX = "scn-";
export const TEST_SCENARIO_TTL_MS = 24 * 60 * 60 * 1000;

export interface TestScenarioGateEnv {
  ENABLE_TEST_SCENARIOS?: string;
  TEST_SCENARIOS_TOKEN?: string;
  VERCEL_ENV?: string;
  DEMO_MODE?: string;
  DEMO_VERCEL_PROJECT_ID?: string;
  VERCEL_PROJECT_ID?: string;
}

function readGateEnv(env: TestScenarioGateEnv | NodeJS.ProcessEnv = process.env): TestScenarioGateEnv {
  return {
    ENABLE_TEST_SCENARIOS: env.ENABLE_TEST_SCENARIOS,
    TEST_SCENARIOS_TOKEN: env.TEST_SCENARIOS_TOKEN,
    VERCEL_ENV: env.VERCEL_ENV,
    DEMO_MODE: env.DEMO_MODE,
    DEMO_VERCEL_PROJECT_ID: env.DEMO_VERCEL_PROJECT_ID,
    VERCEL_PROJECT_ID: env.VERCEL_PROJECT_ID,
  };
}

export function isVercelProduction(
  env: TestScenarioGateEnv | NodeJS.ProcessEnv = process.env
): boolean {
  return readGateEnv(env).VERCEL_ENV === "production";
}

/**
 * The dedicated demo Vercel project may run the sandbox as its Production
 * deployment. The main project never sets DEMO_VERCEL_PROJECT_ID, so a leaked
 * DEMO_MODE flag cannot open Production there.
 */
export function isDedicatedDemoProductionProject(
  env: TestScenarioGateEnv | NodeJS.ProcessEnv = process.env
): boolean {
  const gateEnv = readGateEnv(env);
  if (gateEnv.DEMO_MODE !== "true") return false;
  const expected = (gateEnv.DEMO_VERCEL_PROJECT_ID || "").trim();
  const actual = (gateEnv.VERCEL_PROJECT_ID || "").trim();
  return Boolean(expected) && Boolean(actual) && expected === actual;
}

export function isScenarioProductionBlocked(
  env: TestScenarioGateEnv | NodeJS.ProcessEnv = process.env
): boolean {
  if (!isVercelProduction(env)) return false;
  return !isDedicatedDemoProductionProject(env);
}

export function areTestScenariosEnabled(
  env: TestScenarioGateEnv | NodeJS.ProcessEnv = process.env
): boolean {
  const gateEnv = readGateEnv(env);
  if (isScenarioProductionBlocked(gateEnv)) return false;
  return gateEnv.ENABLE_TEST_SCENARIOS === "true";
}

export function isScenarioTenantSlug(slug: string | null | undefined): boolean {
  const value = (slug || "").trim().toLowerCase();
  return value.startsWith(TEST_SCENARIO_SLUG_PREFIX) && value.length > TEST_SCENARIO_SLUG_PREFIX.length;
}

export type TestScenarioGateResult =
  | { ok: true }
  | { ok: false; status: 401 | 404; error: string };

export function authorizeTestScenarioRequest(input: {
  env?: TestScenarioGateEnv | NodeJS.ProcessEnv;
  providedToken?: string | null;
  requireToken?: boolean;
}): TestScenarioGateResult {
  const env = readGateEnv(input.env ?? process.env);
  if (!areTestScenariosEnabled(env)) {
    return { ok: false, status: 404, error: "Not found." };
  }

  if (input.requireToken === false) {
    return { ok: true };
  }

  const expected = (env.TEST_SCENARIOS_TOKEN || "").trim();
  const provided = (input.providedToken || "").trim();
  if (!expected || !provided || provided !== expected) {
    return { ok: false, status: 401, error: "Unauthorized." };
  }

  return { ok: true };
}

export function readTestScenarioToken(headers: {
  get(name: string): string | null;
}): string | null {
  const header = headers.get(TEST_SCENARIO_TOKEN_HEADER);
  if (header?.trim()) return header.trim();
  const authorization = headers.get("authorization");
  if (authorization?.toLowerCase().startsWith("bearer ")) {
    return authorization.slice(7).trim();
  }
  return null;
}
