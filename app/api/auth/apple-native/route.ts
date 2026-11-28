import { NextRequest, NextResponse } from "next/server";
import { verifyAppleIdentityToken } from "@/app/lib/apple-auth";
import { createGoogleUser, findUserByEmail } from "@/app/lib/baserow";
import { findWorkspacesForEmail } from "@/app/lib/tenant-directory";
import { buildTenantUrl } from "@/app/lib/tenant-utils";
import { createHandoffToken } from "@/app/lib/workspace-handoff";

function sanitizeTenant(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
}

/**
 * Exchanges a native iOS Sign in with Apple identityToken (RS256 JWT) for a
 * short-lived workspace handoff URL so the Capacitor WKWebView can establish
 * an authenticated NextAuth session without opening a browser sheet.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      identityToken?: string;
      fullName?: string;
      tenant?: string;
    };

    const identityToken = typeof body.identityToken === "string" ? body.identityToken.trim() : "";
    if (!identityToken) {
      return NextResponse.json(
        { error: "Missing Apple identity token." },
        { status: 400 }
      );
    }

    const verified = await verifyAppleIdentityToken(identityToken);
    if (!verified) {
      return NextResponse.json(
        { error: "Could not verify Apple Sign-In token. Please try again." },
        { status: 401 }
      );
    }

    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "open-backstage.org";
    const proto =
      req.headers.get("x-forwarded-proto") ||
      (host.includes("localhost") ? "http" : "https");
    const tenant = sanitizeTenant(body.tenant);
    const displayName =
      (typeof body.fullName === "string" ? body.fullName.trim() : "") ||
      verified.email.split("@")[0] ||
      "Member";

    // Case 1: Signing directly into a specific tenant portal
    if (tenant) {
      let existingUser = await findUserByEmail(tenant, verified.email);
      if (!existingUser) {
        await createGoogleUser(tenant, {
          email: verified.email,
          name: displayName,
        });
        existingUser = await findUserByEmail(tenant, verified.email);
      }

      const handoffToken = createHandoffToken(
        {
          email: verified.email,
          name: existingUser?.name || displayName,
          tenant,
        },
        { ttlSeconds: 60 }
      );

      const launchUrl = buildTenantUrl(
        tenant,
        host,
        proto,
        `/api/auth/handoff?token=${encodeURIComponent(handoffToken)}`
      );

      return NextResponse.json({
        launchUrl,
        tenant,
        email: verified.email,
      });
    }

    // Case 2: Main-domain native entry gate — auto-route if exactly 1 workspace matches
    try {
      const { matched } = await findWorkspacesForEmail(verified.email);
      if (matched.length === 1) {
        const onlyOrg = matched[0];
        const handoffToken = createHandoffToken(
          {
            email: verified.email,
            name: onlyOrg.userName || displayName,
            tenant: onlyOrg.slug,
          },
          { ttlSeconds: 60 }
        );
        const launchUrl = buildTenantUrl(
          onlyOrg.slug,
          host,
          proto,
          `/api/auth/handoff?token=${encodeURIComponent(handoffToken)}`
        );

        return NextResponse.json({
          launchUrl,
          tenant: onlyOrg.slug,
          email: verified.email,
        });
      }
    } catch (lookupErr) {
      console.warn("[api/auth/apple-native] Workspace auto-route fallback:", lookupErr);
    }

    // Fallback: route to /workspaces via main-domain handoff
    const mainToken = createHandoffToken(
      {
        email: verified.email,
        name: displayName,
        tenant: "__main__",
      },
      { ttlSeconds: 60 }
    );
    const baseHost = host.includes("open-backstage.org") ? "open-backstage.org" : host;
    const launchUrl = `${proto}://${baseHost}/api/auth/handoff?token=${encodeURIComponent(mainToken)}`;

    return NextResponse.json({
      launchUrl,
      tenant: "",
      email: verified.email,
    });
  } catch (err) {
    console.error("[api/auth/apple-native] Error:", err);
    return NextResponse.json(
      { error: "Unable to complete Sign in with Apple." },
      { status: 500 }
    );
  }
}
