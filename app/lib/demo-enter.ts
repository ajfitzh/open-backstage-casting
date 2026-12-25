import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { createHandoffToken } from "@/app/lib/workspace-handoff";
import { buildTenantUrl, isDemoLandingHost } from "@/app/lib/tenant-utils";
import { DEMO_PERSONA_COOKIE, demoSigningSecret, isDemoModeEnabled } from "@/app/lib/demo-mode";
import { demoAccessCookieOptions } from "@/app/lib/demo-passcode";
import {
  DEMO_TENANT_COOKIE,
  createDemoTenantCookieValue,
  demoTenantCookieOptions,
} from "@/app/lib/demo-tenant-cookie";
import { confirmActiveDemoScenarioTenant } from "@/app/lib/demo-tenant";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { loadScenarioPersona } from "@/lib/test-scenarios/builders";
import type { ScenarioPersona } from "@/lib/test-scenarios/catalog";

export async function requestHostAndProto(): Promise<{ host: string; proto: string }> {
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") || headerStore.get("host") || "localhost:3001";
  const proto =
    headerStore.get("x-forwarded-proto") ||
    (host.includes("localhost") ? "http" : "https");
  return { host, proto };
}

export async function enterScenarioTenantAs(input: {
  tenantSlug: string;
  persona: ScenarioPersona;
}): Promise<string | never> {
  const account = await loadScenarioPersona(input.tenantSlug, input.persona);
  if (!account) {
    throw new Error("Scenario persona was not created.");
  }

  const { host, proto } = await requestHostAndProto();
  const cookieStore = await cookies();
  const cookieOptions = demoAccessCookieOptions(host);
  cookieStore.set(DEMO_PERSONA_COOKIE, input.persona, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: cookieOptions.secure,
    domain: cookieOptions.domain,
    maxAge: cookieOptions.maxAge,
  });

  const token = createHandoffToken(
    { email: account.email, name: account.name, tenant: input.tenantSlug },
    { ttlSeconds: 120 }
  );
  const handoffPath = `/api/auth/handoff?token=${encodeURIComponent(token)}`;

  if (isDemoModeEnabled() && isDemoLandingHost(host)) {
    const active = await confirmActiveDemoScenarioTenant(input.tenantSlug);
    const org = active ? await getOrganizationBySlugPg(active) : null;
    const expiresAt = org?.settings?.testScenario?.expiresAt;
    const secret = demoSigningSecret();
    const cookieValue =
      active && expiresAt && secret
        ? await createDemoTenantCookieValue({ tenantSlug: active, expiresAt, secret })
        : null;
    if (!cookieValue) {
      throw new Error("Practice theater is not available.");
    }
    cookieStore.set(DEMO_TENANT_COOKIE, cookieValue, demoTenantCookieOptions(host));
    // Sign in inside the action. The production client router does not reliably
    // follow a server-action redirect onto /api or another handoff URL.
    await signIn("credentials", {
      handoffToken: token,
      redirect: false,
    });
    // Caller performs a full navigation. A soft redirect leaves the demo
    // landing route tree on screen because `/` changes meaning with the cookie.
    return "/";
  }

  redirect(buildTenantUrl(input.tenantSlug, host, proto, handoffPath));
}

export function demoHomeUrl(host: string, proto: string): string {
  const hostname = (host || "").split(":")[0].trim().toLowerCase();
  const port = (host || "").includes(":") ? `:${(host || "").split(":")[1]}` : "";
  if (hostname === "demo.localhost" || hostname.endsWith(".demo.localhost")) {
    return `http://demo.localhost${port || ":3001"}/`;
  }
  if (hostname === "demo.open-backstage.org" || hostname.endsWith(".demo.open-backstage.org")) {
    return "https://demo.open-backstage.org/";
  }
  return `${proto}://${host}/`;
}
