import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail } from "@/app/lib/baserow";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  checkRateLimit,
  clearRateLimit,
  recordFailedAttempt,
} from "@/app/lib/auth-rate-limit";
import {
  DEMO_ACTIVE_TENANT_CAP,
  DEMO_CREATE_BLOCK_MS,
  DEMO_CREATE_MAX_PER_IP,
  DEMO_CREATE_WINDOW_MS,
  DEMO_PASSCODE_BLOCK_MS,
  DEMO_PASSCODE_MAX_ATTEMPTS,
  DEMO_PASSCODE_WINDOW_MS,
  demoCreateRateLimitKey,
  demoPasscodeRateLimitKey,
  isDemoModeEnabled,
  readClientIp,
} from "@/app/lib/demo-mode";
import { verifyDemoPasscodeAttempt } from "@/app/lib/demo-passcode";
import { confirmActiveDemoScenarioTenant } from "@/app/lib/demo-tenant";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import {
  buildMobileAuthPayload,
  parseDemoScenarioRequest,
} from "@/app/lib/mobile-quick-auth";
import { isDemoLandingHost } from "@/app/lib/tenant-utils";
import {
  cleanupExpiredScenarioTenants,
  createScenario,
  listScenarioTenants,
  loadScenarioPersona,
} from "@/lib/test-scenarios/builders";
import { DEMO_JOURNEYS } from "@/lib/test-scenarios/demo-journeys";
import {
  SCENARIO_CATALOG,
  SCENARIO_PERSONA_SPECS,
  type ScenarioPersona,
} from "@/lib/test-scenarios/catalog";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

function requestHost(req: NextRequest): string {
  return req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
}

function isAllowedDemoRequest(req: NextRequest): boolean {
  return isDemoModeEnabled() && isDemoLandingHost(requestHost(req));
}

async function verifyPasscodeWithRateLimit(
  req: NextRequest,
  passcode: string
): Promise<{ ok: true } | { ok: false; status: 401 | 429; error: string }> {
  const ip = readClientIp(req.headers);
  const key = demoPasscodeRateLimitKey(ip);
  const limit = await checkRateLimit(
    key,
    DEMO_PASSCODE_MAX_ATTEMPTS,
    DEMO_PASSCODE_WINDOW_MS
  );
  if (!limit.allowed) {
    return {
      ok: false,
      status: 429,
      error: "Too many passcode attempts. Please wait a few minutes and try again.",
    };
  }

  if (!verifyDemoPasscodeAttempt(passcode)) {
    await recordFailedAttempt(
      key,
      DEMO_PASSCODE_MAX_ATTEMPTS,
      DEMO_PASSCODE_WINDOW_MS,
      DEMO_PASSCODE_BLOCK_MS
    );
    return {
      ok: false,
      status: 401,
      error: "Invalid 4-digit demo passcode.",
    };
  }

  await clearRateLimit(key);
  return { ok: true };
}

async function enforceCreateLimits(
  req: NextRequest
): Promise<{ ok: true } | { ok: false; status: 429 | 503; error: string }> {
  const ip = readClientIp(req.headers);
  const key = demoCreateRateLimitKey(ip);
  const current = await checkRateLimit(
    key,
    DEMO_CREATE_MAX_PER_IP,
    DEMO_CREATE_WINDOW_MS
  );
  if (!current.allowed) {
    return {
      ok: false,
      status: 429,
      error: "Please wait a bit before starting another practice theater.",
    };
  }

  await cleanupExpiredScenarioTenants().catch(() => undefined);
  const active = await listScenarioTenants();
  if (active.length >= DEMO_ACTIVE_TENANT_CAP) {
    return {
      ok: false,
      status: 503,
      error: "The demo is busy right now. Please try again in a little while.",
    };
  }

  await recordFailedAttempt(
    key,
    DEMO_CREATE_MAX_PER_IP,
    DEMO_CREATE_WINDOW_MS,
    DEMO_CREATE_BLOCK_MS
  );
  return { ok: true };
}

async function hasBearerForTenant(
  req: NextRequest,
  tenant: string
): Promise<boolean> {
  if (!req.headers.get("authorization")) return false;
  try {
    const principal = await requireMobileBearer(req, ["parent", "actor", "staff"]);
    return principal.tenant.toLowerCase() === tenant.toLowerCase();
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  if (!isAllowedDemoRequest(req)) {
    return NextResponse.json(
      { error: "Not found." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      journeys: DEMO_JOURNEYS,
      scenarios: SCENARIO_CATALOG,
      personas: SCENARIO_PERSONA_SPECS.map((spec) => ({
        key: spec.key,
        label: spec.label,
      })),
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

export async function POST(req: NextRequest) {
  if (!isAllowedDemoRequest(req)) {
    return NextResponse.json(
      { error: "Not found." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = parseDemoScenarioRequest(body);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: parsed.status, headers: NO_STORE_HEADERS }
    );
  }

  try {
    let tenantSlug = "";
    let persona: ScenarioPersona;
    let scenarioName: string | undefined;

    if (parsed.intent === "switch") {
      const authorizedByBearer = await hasBearerForTenant(req, parsed.tenant);
      if (!authorizedByBearer) {
        const passcodeResult = await verifyPasscodeWithRateLimit(req, parsed.passcode);
        if (!passcodeResult.ok) {
          return NextResponse.json(
            { error: passcodeResult.error },
            { status: passcodeResult.status, headers: NO_STORE_HEADERS }
          );
        }
      }

      const activeTenant = await confirmActiveDemoScenarioTenant(parsed.tenant);
      if (!activeTenant) {
        return NextResponse.json(
          { error: "Practice theater has expired or could not be found." },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      const org = await getOrganizationBySlugPg(activeTenant);
      tenantSlug = activeTenant;
      persona = parsed.persona;
      scenarioName = org?.settings?.testScenario?.name;
    } else {
      const passcodeResult = await verifyPasscodeWithRateLimit(req, parsed.passcode);
      if (!passcodeResult.ok) {
        return NextResponse.json(
          { error: passcodeResult.error },
          { status: passcodeResult.status, headers: NO_STORE_HEADERS }
        );
      }

      const createLimit = await enforceCreateLimits(req);
      if (!createLimit.ok) {
        return NextResponse.json(
          { error: createLimit.error },
          { status: createLimit.status, headers: NO_STORE_HEADERS }
        );
      }

      const targetScenario =
        parsed.intent === "journey" ? parsed.journey.scenario : parsed.scenario;
      persona = parsed.intent === "journey" ? parsed.journey.persona : parsed.persona;
      const created = await createScenario(targetScenario);
      tenantSlug = created.tenantSlug;
      scenarioName = targetScenario;
    }

    const account = await loadScenarioPersona(tenantSlug, persona);
    if (!account) {
      return NextResponse.json(
        { error: "That role is not available in this practice theater." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const member = await findUserByEmail(tenantSlug, account.email);
    if (!member) {
      return NextResponse.json(
        { error: "Scenario account is not active in this practice theater." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const org = await getOrganizationBySlugPg(tenantSlug);
    const authPayload = buildMobileAuthPayload({
      email: member.email,
      name: member.name || account.name,
      tenant: tenantSlug,
      role: member.role,
      appPasswordHash: member.appPassword,
    });

    return NextResponse.json(
      {
        ...authPayload,
        orgName: org?.name ?? tenantSlug,
        scenarioName: scenarioName ?? org?.settings?.testScenario?.name ?? null,
        persona,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error(
      "[api/v1/auth/demo-scenario] Error:",
      error instanceof Error ? error.message : "unknown"
    );
    return NextResponse.json(
      { error: "Unable to launch practice theater." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
