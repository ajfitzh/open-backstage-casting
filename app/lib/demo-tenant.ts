import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { demoSigningSecret, isDemoModeEnabled } from "@/app/lib/demo-mode";
import {
  DEMO_TENANT_COOKIE,
  readCookieValue,
  verifyDemoTenantCookieValue,
} from "@/app/lib/demo-tenant-cookie";
import { isDemoLandingHost } from "@/app/lib/tenant-utils";
import { isScenarioTenantSlug } from "@/app/lib/test-scenarios-gate";

export async function confirmActiveDemoScenarioTenant(
  tenantSlug: string | null | undefined
): Promise<string | null> {
  const slug = (tenantSlug || "").trim().toLowerCase();
  if (!isScenarioTenantSlug(slug)) return null;
  const org = await getOrganizationBySlugPg(slug);
  const scenario = org?.settings?.testScenario;
  if (!scenario?.expiresAt) return null;
  const expires = Date.parse(scenario.expiresAt);
  if (!Number.isFinite(expires) || expires <= Date.now()) return null;
  return slug;
}

export async function resolveRequestTenant(request: Request): Promise<string | null> {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const { extractTenantFromHost } = await import("@/app/lib/tenant-utils");
  const fromHost = extractTenantFromHost(host);
  if (fromHost) return fromHost;
  return resolveDemoTenantFromCookie({
    host,
    cookieHeader: request.headers.get("cookie"),
  });
}

export async function resolveDemoTenantFromHandoffToken(
  token: string,
  host: string
): Promise<string | null> {
  if (!isDemoModeEnabled() || !isDemoLandingHost(host)) return null;
  const { verifyHandoffToken } = await import("@/app/lib/workspace-handoff");
  const encoded = token.split(".")[0];
  if (!encoded) return null;
  try {
    const decoded = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
      tenant?: string;
    };
    const tenant = await confirmActiveDemoScenarioTenant(decoded.tenant);
    if (!tenant) return null;
    return verifyHandoffToken(token, tenant) ? tenant : null;
  } catch {
    return null;
  }
}

export async function resolveDemoTenantFromCookie(input: {
  host: string;
  cookieValue?: string | null;
  cookieHeader?: string | null;
}): Promise<string | null> {
  if (!isDemoModeEnabled()) return null;
  if (!isDemoLandingHost(input.host)) return null;
  const raw =
    input.cookieValue ??
    readCookieValue(input.cookieHeader, DEMO_TENANT_COOKIE);
  const signed = await verifyDemoTenantCookieValue(raw, demoSigningSecret());
  return confirmActiveDemoScenarioTenant(signed);
}
