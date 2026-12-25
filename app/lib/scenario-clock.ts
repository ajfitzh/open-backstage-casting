// Server-side clock for lifecycle scenarios. Real wall time is used unless
// test scenarios are enabled and a scenario tenant (or test header/cookie)
// supplies an override.

import { cookies, headers } from "next/headers";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";
import {
  TEST_SCENARIO_NOW_COOKIE,
  TEST_SCENARIO_NOW_HEADER,
  areTestScenariosEnabled,
  isScenarioTenantSlug,
} from "@/app/lib/test-scenarios-gate";
import {
  parseScenarioInstant,
  toIsoDate,
} from "@/app/lib/scenario-clock-helpers";

export { addUtcDays, parseScenarioInstant, toIsoDate } from "@/app/lib/scenario-clock-helpers";

async function readScenarioClockOverride(): Promise<Date | null> {
  if (!areTestScenariosEnabled()) return null;

  try {
    const headerStore = await headers();
    const headerNow = parseScenarioInstant(headerStore.get(TEST_SCENARIO_NOW_HEADER));
    if (headerNow) return headerNow;

    const cookieStore = await cookies();
    const cookieNow = parseScenarioInstant(cookieStore.get(TEST_SCENARIO_NOW_COOKIE)?.value);
    if (cookieNow) return cookieNow;

    const host = headerStore.get("x-forwarded-host") || headerStore.get("host") || "";
    const { resolveDemoTenantFromCookie } = await import("@/app/lib/demo-tenant");
    const tenant =
      extractTenantFromHost(host) ||
      (await resolveDemoTenantFromCookie({
        host,
        cookieValue: cookieStore.get("ob_demo_tenant")?.value,
      }));
    if (!isScenarioTenantSlug(tenant)) return null;

    const org = await getOrganizationBySlugPg(tenant!);
    return parseScenarioInstant(org?.settings?.testScenario?.clockNow);
  } catch {
    return null;
  }
}

/** Current instant for scenario-aware server date logic. */
export async function now(): Promise<Date> {
  return (await readScenarioClockOverride()) ?? new Date();
}

export async function todayIso(): Promise<string> {
  return toIsoDate(await now());
}
