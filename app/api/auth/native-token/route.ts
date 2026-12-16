import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { extractTenantFromHost, formatTenantDisplayName } from "@/app/lib/tenant-utils";
import { createBiometricToken } from "@/app/lib/workspace-handoff";
import { findUserByEmail } from "@/app/lib/baserow";

/**
 * Mints a 90-day HMAC-signed biometric device token for the currently authenticated
 * user on a tenant subdomain so the native iOS app can store it in the iOS Keychain
 * and unlock straight into their workspace with Face ID on future launches.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const host = req.headers.get("host") || "";
  const tenant = extractTenantFromHost(host);
  if (!tenant) {
    return NextResponse.json(
      { error: "Biometric enrollment must happen inside a workspace." },
      { status: 400 }
    );
  }

  const member = await findUserByEmail(tenant, email);
  const passwordHash = member?.appPassword || null;

  const token = createBiometricToken(
    {
      email,
      name: session?.user?.name || email,
      tenant,
    },
    { passwordHash }
  );

  return NextResponse.json(
    {
      token,
      tenant,
      orgName: formatTenantDisplayName(tenant),
      email,
    },
    {
      headers: { "Cache-Control": "no-store" },
    }
  );
}
