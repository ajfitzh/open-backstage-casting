import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHandoffToken } from "@/app/lib/workspace-handoff";
import { buildTenantUrl } from "@/app/lib/tenant-utils";
import { DEMO_PERSONA_COOKIE } from "@/app/lib/demo-mode";
import { demoAccessCookieOptions } from "@/app/lib/demo-passcode";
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
}): Promise<never> {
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
  redirect(
    buildTenantUrl(
      input.tenantSlug,
      host,
      proto,
      `/api/auth/handoff?token=${encodeURIComponent(token)}`
    )
  );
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
