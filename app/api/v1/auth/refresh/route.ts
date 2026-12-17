import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail } from "@/app/lib/baserow";
import { computeCredentialFingerprint } from "@/app/lib/workspace-handoff";
import {
  createMobileAccessToken,
  createMobileRefreshToken,
  mapRoleToScope,
  verifyMobileRefreshToken,
} from "@/app/lib/mobile-bearer";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

export async function POST(req: NextRequest) {
  try {
    type RefreshBody = { refreshToken?: string };
    let body: RefreshBody | null = null;
    try {
      body = (await req.json()) as RefreshBody | null;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const refreshToken =
      typeof body?.refreshToken === "string" ? body.refreshToken.trim() : "";
    if (!refreshToken) {
      return NextResponse.json(
        { error: "Missing refresh token." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const payload = verifyMobileRefreshToken(refreshToken);
    if (!payload || payload.purpose !== "mobile-refresh") {
      return NextResponse.json(
        { error: "Invalid or expired refresh token." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const member = await findUserByEmail(payload.tenant, payload.email);
    if (!member) {
      return NextResponse.json(
        { error: "Account is no longer active in this workspace." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const currentFingerprint = computeCredentialFingerprint(member.appPassword);
    if (payload.pwdFingerprint !== currentFingerprint) {
      return NextResponse.json(
        {
          error:
            "Session has been revoked following a password update. Please sign in again.",
        },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const memberRole = member.role || payload.role || "Parent";
    const memberName = member.name || payload.name || payload.email;
    const scope = mapRoleToScope(memberRole);

    const newAccessToken = createMobileAccessToken({
      email: payload.email,
      name: memberName,
      tenant: payload.tenant,
      role: memberRole,
      scope,
      productionId: payload.productionId,
      pwdFingerprint: currentFingerprint,
    });

    const newRefreshToken = createMobileRefreshToken({
      email: payload.email,
      name: memberName,
      tenant: payload.tenant,
      role: memberRole,
      scope,
      productionId: payload.productionId,
      pwdFingerprint: currentFingerprint,
    });

    return NextResponse.json(
      {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        expiresIn: 900,
        tokenType: "Bearer",
        tenant: payload.tenant,
        email: payload.email,
        name: memberName,
        role: memberRole,
        scope,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Failed to refresh token:", error);
    return NextResponse.json(
      { error: "Internal server error during refresh." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
