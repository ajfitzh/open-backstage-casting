import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createHandoffToken } from "@/app/lib/workspace-handoff";
import {
  DEMO_ACTIVE_TENANT_CAP,
  DEMO_CREATE_BLOCK_MS,
  DEMO_CREATE_MAX_PER_IP,
  DEMO_CREATE_WINDOW_MS,
  DEMO_PASSCODE_COOKIE,
  DEMO_PERSONA_COOKIE,
  demoCreateRateLimitKey,
  demoSigningSecret,
  isDemoModeEnabled,
  readClientIp,
} from "@/app/lib/demo-mode";
import { demoAccessCookieOptions, verifyDemoAccessCookieValue } from "@/app/lib/demo-passcode";
import {
  DEMO_TENANT_COOKIE,
  createDemoTenantCookieValue,
  demoTenantCookieOptions,
} from "@/app/lib/demo-tenant-cookie";
import {
  confirmActiveDemoScenarioTenant,
  resolveDemoTenantFromCookie,
} from "@/app/lib/demo-tenant";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { isDemoLandingHost } from "@/app/lib/tenant-utils";
import { isScenarioTenantSlug } from "@/app/lib/test-scenarios-gate";
import { checkRateLimit, recordFailedAttempt } from "@/app/lib/auth-rate-limit";
import {
  cleanupExpiredScenarioTenants,
  createScenario,
  listScenarioTenants,
  loadScenarioPersona,
} from "@/lib/test-scenarios/builders";
import { getDemoJourney } from "@/lib/test-scenarios/demo-journeys";
import {
  getScenarioCatalogEntry,
  isScenarioName,
  isScenarioPersona,
  type ScenarioPersona,
} from "@/lib/test-scenarios/catalog";

function requestHost(req: NextRequest): string {
  return req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
}

function requestOrigin(req: NextRequest): string {
  const host = requestHost(req);
  const proto =
    req.headers.get("x-forwarded-proto") ||
    (host.includes("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

async function requireDemo(req: NextRequest, allowScenarioTenant: boolean) {
  if (!isDemoModeEnabled() || !isDemoLandingHost(requestHost(req))) {
    return false;
  }
  const cookieStore = await cookies();
  if (verifyDemoAccessCookieValue(cookieStore.get(DEMO_PASSCODE_COOKIE)?.value)) {
    return true;
  }
  if (!allowScenarioTenant) return false;
  const tenant = await resolveDemoTenantFromCookie({
    host: requestHost(req),
    cookieValue: cookieStore.get(DEMO_TENANT_COOKIE)?.value,
  });
  return Boolean(tenant);
}

async function enforceCreateLimits(req: NextRequest) {
  const ip = readClientIp(req.headers);
  const key = demoCreateRateLimitKey(ip);
  const current = await checkRateLimit(key, DEMO_CREATE_MAX_PER_IP, DEMO_CREATE_WINDOW_MS);
  if (!current.allowed) {
    throw new Error("Please wait a bit before starting another practice theater.");
  }
  await cleanupExpiredScenarioTenants().catch(() => undefined);
  const active = await listScenarioTenants();
  if (active.length >= DEMO_ACTIVE_TENANT_CAP) {
    throw new Error("The demo is busy right now. Please try again in a little while.");
  }
  await recordFailedAttempt(
    key,
    DEMO_CREATE_MAX_PER_IP,
    DEMO_CREATE_WINDOW_MS,
    DEMO_CREATE_BLOCK_MS
  );
}

async function handoffResponse(req: NextRequest, tenantSlug: string, persona: ScenarioPersona) {
  const account = await loadScenarioPersona(tenantSlug, persona);
  if (!account) throw new Error("Scenario persona was not created.");
  const active = await confirmActiveDemoScenarioTenant(tenantSlug);
  const org = active ? await getOrganizationBySlugPg(active) : null;
  const expiresAt = org?.settings?.testScenario?.expiresAt;
  const secret = demoSigningSecret();
  const cookieValue =
    active && expiresAt && secret
      ? await createDemoTenantCookieValue({ tenantSlug: active, expiresAt, secret })
      : null;
  if (!cookieValue) throw new Error("Practice theater is not available.");

  const host = requestHost(req);
  const token = createHandoffToken(
    { email: account.email, name: account.name, tenant: tenantSlug },
    { ttlSeconds: 120 }
  );
  const response = NextResponse.redirect(
    `${requestOrigin(req)}/api/auth/handoff?token=${encodeURIComponent(token)}`,
    303
  );
  response.cookies.set(DEMO_TENANT_COOKIE, cookieValue, demoTenantCookieOptions(host));
  const personaCookie = demoAccessCookieOptions(host);
  response.cookies.set(DEMO_PERSONA_COOKIE, persona, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: personaCookie.secure,
    maxAge: personaCookie.maxAge,
  });
  return response;
}

export async function POST(req: NextRequest) {
  const form = await req.formData();
  const intent = String(form.get("intent") || "");

  try {
    if (intent === "home") {
      if (!(await requireDemo(req, true))) {
        return NextResponse.redirect(`${requestOrigin(req)}/demo-site?needPasscode=1`, 303);
      }
      const response = NextResponse.redirect(`${requestOrigin(req)}/`, 303);
      response.cookies.set(DEMO_TENANT_COOKIE, "", { path: "/", maxAge: 0 });
      return response;
    }

    if (intent === "journey") {
      if (!(await requireDemo(req, false))) {
        return NextResponse.redirect(`${requestOrigin(req)}/demo-site?needPasscode=1`, 303);
      }
      const journey = getDemoJourney(String(form.get("journey") || ""));
      if (!journey) throw new Error("Unknown demo journey.");
      await enforceCreateLimits(req);
      const scenario = await createScenario(journey.scenario);
      return handoffResponse(req, scenario.tenantSlug, journey.persona);
    }

    if (intent === "start-over") {
      if (!(await requireDemo(req, true))) {
        return NextResponse.redirect(`${requestOrigin(req)}/demo-site?needPasscode=1`, 303);
      }
      const name = String(form.get("name") || "");
      if (!isScenarioName(name)) throw new Error("Unknown scenario.");
      const catalog = getScenarioCatalogEntry(name);
      const cookieStore = await cookies();
      const personaRaw = String(form.get("persona") || "");
      const cookiePersona = cookieStore.get(DEMO_PERSONA_COOKIE)?.value || "";
      const persona = isScenarioPersona(personaRaw)
        ? personaRaw
        : isScenarioPersona(cookiePersona)
          ? cookiePersona
          : catalog.personas[0];
      await enforceCreateLimits(req);
      const scenario = await createScenario(name);
      return handoffResponse(req, scenario.tenantSlug, persona);
    }

    if (intent === "switch" || intent === "reenter") {
      if (!(await requireDemo(req, true))) {
        return NextResponse.redirect(`${requestOrigin(req)}/demo-site?needPasscode=1`, 303);
      }
      const tenant = String(form.get("tenant") || "").trim().toLowerCase();
      const persona = String(form.get("persona") || "");
      if (!isScenarioTenantSlug(tenant) || !isScenarioPersona(persona)) {
        throw new Error("Unknown theater or role.");
      }
      return handoffResponse(req, tenant, persona);
    }

    return NextResponse.redirect(`${requestOrigin(req)}/demo-site`, 303);
  } catch (error) {
    console.error("[demo-site/enter]", error instanceof Error ? error.message : "failed");
    return NextResponse.redirect(`${requestOrigin(req)}/demo-site`, 303);
  }
}
