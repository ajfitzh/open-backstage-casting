// Demo sandbox gate. Active only when DEMO_MODE=true and test scenarios are
// enabled, and never on Vercel Production.

import {
  areTestScenariosEnabled,
  isVercelProduction,
  type TestScenarioGateEnv,
} from "@/app/lib/test-scenarios-gate";

export const DEMO_PASSCODE_COOKIE = "ob_demo_access";
export const DEMO_PERSONA_COOKIE = "ob_demo_persona";
export const DEMO_PASSCODE_LENGTH = 4;
export const DEMO_PASSCODE_MAX_ATTEMPTS = 5;
export const DEMO_PASSCODE_WINDOW_MS = 15 * 60 * 1000;
export const DEMO_PASSCODE_BLOCK_MS = 15 * 60 * 1000;
export const DEMO_CREATE_MAX_PER_IP = 8;
export const DEMO_CREATE_WINDOW_MS = 60 * 60 * 1000;
export const DEMO_CREATE_BLOCK_MS = 60 * 60 * 1000;
export const DEMO_ACTIVE_TENANT_CAP = 40;
export const DEMO_ACCESS_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface DemoModeEnv extends TestScenarioGateEnv {
  DEMO_MODE?: string;
  DEMO_PASSCODE?: string;
  NEXTAUTH_SECRET?: string;
  AUTH_SECRET?: string;
  CRON_SECRET?: string;
}

function readDemoEnv(env: DemoModeEnv | NodeJS.ProcessEnv = process.env): DemoModeEnv {
  return {
    DEMO_MODE: env.DEMO_MODE,
    DEMO_PASSCODE: env.DEMO_PASSCODE,
    ENABLE_TEST_SCENARIOS: env.ENABLE_TEST_SCENARIOS,
    TEST_SCENARIOS_TOKEN: env.TEST_SCENARIOS_TOKEN,
    VERCEL_ENV: env.VERCEL_ENV,
    NEXTAUTH_SECRET: env.NEXTAUTH_SECRET,
    AUTH_SECRET: env.AUTH_SECRET,
    CRON_SECRET: env.CRON_SECRET,
  };
}

export function isDemoModeEnabled(
  env: DemoModeEnv | NodeJS.ProcessEnv = process.env
): boolean {
  const demoEnv = readDemoEnv(env);
  if (isVercelProduction(demoEnv)) return false;
  if (!areTestScenariosEnabled(demoEnv)) return false;
  return demoEnv.DEMO_MODE === "true";
}

export function readConfiguredDemoPasscode(
  env: DemoModeEnv | NodeJS.ProcessEnv = process.env
): string | null {
  const value = (readDemoEnv(env).DEMO_PASSCODE || "").trim();
  return /^\d{4}$/.test(value) ? value : null;
}

export function demoSigningSecret(
  env: DemoModeEnv | NodeJS.ProcessEnv = process.env
): string | null {
  const demoEnv = readDemoEnv(env);
  const secret = (demoEnv.NEXTAUTH_SECRET || demoEnv.AUTH_SECRET || "").trim();
  return secret || null;
}

export function normalizeDemoPasscodeInput(value: string | null | undefined): string {
  return String(value || "").replace(/\D/g, "").slice(0, DEMO_PASSCODE_LENGTH);
}

export function readClientIp(headers: {
  get(name: string): string | null;
}): string {
  const forwarded = headers.get("x-forwarded-for");
  const hop = forwarded?.split(",")[0]?.trim();
  if (hop) return hop;
  const realIp = headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

export function demoPasscodeRateLimitKey(ip: string): string {
  return `demo-passcode:${ip || "unknown"}`;
}

export function demoCreateRateLimitKey(ip: string): string {
  return `demo-create:${ip || "unknown"}`;
}
