import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail } from "@/app/lib/baserow";
import { buildTenantUrl } from "@/app/lib/tenant-utils";
import {
  createHandoffToken,
  verifyBiometricToken,
} from "@/app/lib/workspace-handoff";

function sanitizeTenant(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
}

/**
 * Exchanges a long-lived Keychain biometric token (submitted over HTTPS POST body
 * only after Face ID / Touch ID succeeds) for a short-lived 60-second handoff URL
 * that logs the user directly into their tenant workspace.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { token?: string; tenant?: string };
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const tenant = sanitizeTenant(body?.tenant);

    if (!token || !tenant) {
      return NextResponse.json(
        { error: "Missing biometric credentials." },
        { status: 400 }
      );
    }

    const verified = verifyBiometricToken(token, tenant);
    if (!verified) {
      return NextResponse.json(
        { error: "Saved Face ID session has expired. Please sign in again." },
        { status: 401 }
      );
    }

    // Confirm user still has access to this workspace
    const member = await findUserByEmail(tenant, verified.email);
    if (!member) {
      return NextResponse.json(
        { error: "Account is no longer active in this workspace." },
        { status: 403 }
      );
    }

    const shortLivedHandoff = createHandoffToken(
      {
        email: verified.email,
        name: member.name || verified.name || verified.email,
        tenant,
      },
      { ttlSeconds: 60 }
    );

    const host = req.headers.get("host") || req.nextUrl.host;
    const proto =
      req.headers.get("x-forwarded-proto") ||
      (host.includes("localhost") ? "http" : "https");

    const launchUrl = buildTenantUrl(
      tenant,
      host,
      proto,
      `/api/auth/handoff?token=${encodeURIComponent(shortLivedHandoff)}`
    );

    return NextResponse.json(
      { launchUrl, tenant },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api/auth/biometric-exchange] Error:", error);
    return NextResponse.json(
      { error: "Could not complete Face ID sign-in." },
      { status: 500 }
    );
  }
}
