"use server";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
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
  DEMO_PASSCODE_COOKIE,
  DEMO_PASSCODE_MAX_ATTEMPTS,
  DEMO_PASSCODE_WINDOW_MS,
  DEMO_PERSONA_COOKIE,
  demoCreateRateLimitKey,
  demoPasscodeRateLimitKey,
  isDemoModeEnabled,
  normalizeDemoPasscodeInput,
  readClientIp,
} from "@/app/lib/demo-mode";
import {
  createDemoAccessCookieValue,
  demoAccessCookieOptions,
  verifyDemoAccessCookieValue,
  verifyDemoPasscodeAttempt,
} from "@/app/lib/demo-passcode";
import { enterScenarioTenantAs, requestHostAndProto } from "@/app/lib/demo-enter";
import { isScenarioTenantSlug } from "@/app/lib/test-scenarios-gate";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";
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

function assertDemoEnabled() {
  if (!isDemoModeEnabled()) {
    notFound();
  }
}

async function requireDemoAccess(options?: { allowScenarioTenant?: boolean }) {
  assertDemoEnabled();
  const cookieStore = await cookies();
  if (verifyDemoAccessCookieValue(cookieStore.get(DEMO_PASSCODE_COOKIE)?.value)) {
    return;
  }

  if (options?.allowScenarioTenant) {
    const { host } = await requestHostAndProto();
    const tenant = extractTenantFromHost(host);
    if (isScenarioTenantSlug(tenant)) {
      return;
    }
    const { resolveDemoTenantFromCookie } = await import("@/app/lib/demo-tenant");
    const cookieStore = await cookies();
    const demoTenant = await resolveDemoTenantFromCookie({
      host,
      cookieValue: cookieStore.get("ob_demo_tenant")?.value,
    });
    if (demoTenant) {
      return;
    }
  }

  redirect("/demo-site?needPasscode=1");
}

async function enforceCreateLimits() {
  const headerStore = await headers();
  const ip = readClientIp(headerStore);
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

export async function submitDemoPasscodeAction(formData: FormData) {
  assertDemoEnabled();
  const headerStore = await headers();
  const ip = readClientIp(headerStore);
  const key = demoPasscodeRateLimitKey(ip);
  const limit = await checkRateLimit(key, DEMO_PASSCODE_MAX_ATTEMPTS, DEMO_PASSCODE_WINDOW_MS);
  if (!limit.allowed) {
    redirect("/demo-site?passcode=wait");
  }

  const provided = normalizeDemoPasscodeInput(String(formData.get("passcode") || ""));
  if (!verifyDemoPasscodeAttempt(provided)) {
    await recordFailedAttempt(
      key,
      DEMO_PASSCODE_MAX_ATTEMPTS,
      DEMO_PASSCODE_WINDOW_MS,
      DEMO_PASSCODE_BLOCK_MS
    );
    redirect("/demo-site?passcode=wrong");
  }

  await clearRateLimit(key);
  const { host } = await requestHostAndProto();
  const value = createDemoAccessCookieValue();
  if (!value) {
    redirect("/demo-site?passcode=wrong");
  }
  const cookieStore = await cookies();
  cookieStore.set(DEMO_PASSCODE_COOKIE, value, demoAccessCookieOptions(host));
  redirect("/demo-site");
}

export async function startDemoJourneyAction(formData: FormData) {
  await requireDemoAccess();
  const journey = getDemoJourney(String(formData.get("journey") || ""));
  if (!journey) {
    throw new Error("Unknown demo journey.");
  }

  await enforceCreateLimits();
  const scenario = await createScenario(journey.scenario);
  await enterScenarioTenantAs({
    tenantSlug: scenario.tenantSlug,
    persona: journey.persona,
  });
}

export async function startOverScenarioAction(formData: FormData) {
  await requireDemoAccess({ allowScenarioTenant: true });
  const name = String(formData.get("name") || "");
  const personaRaw = String(formData.get("persona") || "");
  if (!isScenarioName(name)) {
    throw new Error("Unknown scenario.");
  }
  const catalog = getScenarioCatalogEntry(name);
  const cookieStore = await cookies();
  const cookiePersona = cookieStore.get(DEMO_PERSONA_COOKIE)?.value || "";
  const persona = isScenarioPersona(personaRaw)
    ? personaRaw
    : isScenarioPersona(cookiePersona)
      ? cookiePersona
      : catalog.personas[0];

  await enforceCreateLimits();
  const scenario = await createScenario(name);
  await enterScenarioTenantAs({ tenantSlug: scenario.tenantSlug, persona });
}

export async function switchScenarioRoleAction(formData: FormData) {
  await requireDemoAccess({ allowScenarioTenant: true });
  const tenant = String(formData.get("tenant") || "").trim().toLowerCase();
  const persona = String(formData.get("persona") || "");
  if (!isScenarioTenantSlug(tenant) || !isScenarioPersona(persona)) {
    throw new Error("Unknown theater or role.");
  }
  const account = await loadScenarioPersona(tenant, persona as ScenarioPersona);
  if (!account) {
    throw new Error("That role is not available in this theater.");
  }
  await enterScenarioTenantAs({ tenantSlug: tenant, persona: persona as ScenarioPersona });
}

export async function reenterScenarioPersonaAction(formData: FormData) {
  await requireDemoAccess({ allowScenarioTenant: true });
  const tenant = String(formData.get("tenant") || "").trim().toLowerCase();
  const persona = String(formData.get("persona") || "");
  if (!isScenarioTenantSlug(tenant) || !isScenarioPersona(persona)) {
    throw new Error("Unknown theater or role.");
  }
  await enterScenarioTenantAs({ tenantSlug: tenant, persona: persona as ScenarioPersona });
}

export async function backToDemoHomeAction() {
  assertDemoEnabled();
  const cookieStore = await cookies();
  cookieStore.set("ob_demo_tenant", "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
