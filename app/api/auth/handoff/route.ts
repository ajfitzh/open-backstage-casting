import { NextRequest, NextResponse } from "next/server";
import { signIn } from "@/auth";
import { buildTenantUrl, extractTenantFromHost } from "@/app/lib/tenant-utils";
import {
  createHandoffToken,
  verifyHandoffToken,
} from "@/app/lib/workspace-handoff";
import { findWorkspacesForEmail } from "@/app/lib/tenant-directory";

function getRequestOrigin(req: NextRequest): string {
  const host =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    req.nextUrl.host;
  const proto =
    req.headers.get("x-forwarded-proto") ||
    (host.includes("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function GET(req: NextRequest) {
  const origin = getRequestOrigin(req);
  const token = req.nextUrl.searchParams.get("token") || "";
  const host =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    req.nextUrl.host;
  const proto =
    req.headers.get("x-forwarded-proto") ||
    (host.includes("localhost") ? "http" : "https");
  const hostTenant = extractTenantFromHost(host);
  const { resolveDemoTenantFromCookie } = await import("@/app/lib/demo-tenant");
  const tenant =
    hostTenant ||
    (await resolveDemoTenantFromCookie({
      host,
      cookieHeader: req.headers.get("cookie"),
    }));
  const expectedScope = tenant || "__main__";

  if (!token) {
    return NextResponse.redirect(`${origin}/login?error=HandoffMissing`);
  }

  const verified = verifyHandoffToken(token, expectedScope);
  if (!verified) {
    return NextResponse.redirect(`${origin}/login?error=HandoffExpired`);
  }

  try {
    await signIn("credentials", {
      handoffToken: token,
      redirect: false,
    });

    // Tenant subdomain handoff routes directly to the workspace dashboard.
    if (tenant) {
      return NextResponse.redirect(`${origin}/`);
    }

    // Main-domain handoff (from native iOS Google Sign-In):
    // If the user belongs to exactly 1 organization, skip the workspace picker
    // and launch straight into their theater dashboard!
    try {
      const { matched } = await findWorkspacesForEmail(verified.email);
      if (matched.length === 1) {
        const onlyOrg = matched[0];
        const tenantToken = createHandoffToken(
          {
            email: verified.email,
            name: verified.name || onlyOrg.userName || verified.email,
            tenant: onlyOrg.slug,
          },
          { ttlSeconds: 60 }
        );
        const directUrl = buildTenantUrl(
          onlyOrg.slug,
          host,
          proto,
          `/api/auth/handoff?token=${encodeURIComponent(tenantToken)}`
        );
        return NextResponse.redirect(directUrl);
      }
    } catch (lookupError) {
      console.warn("[api/auth/handoff] Workspace auto-route fallback:", lookupError);
    }

    return NextResponse.redirect(`${origin}/workspaces`);
  } catch (error) {
    console.error("[api/auth/handoff] Sign-in handoff failed:", error);
    return NextResponse.redirect(`${origin}/login?error=HandoffFailed`);
  }
}
