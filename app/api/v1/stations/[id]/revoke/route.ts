import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { isStaffRole } from "@/app/lib/permissions";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { revokeStationDevice } from "@/app/lib/db/station-devices-repo";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

export interface StationRevokeDeps {
  auth?: () => Promise<any>;
  getOrganizationBySlug?: typeof getOrganizationBySlugPg;
  revokeStationDevice?: typeof revokeStationDevice;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
  deps?: StationRevokeDeps
) {
  try {
    const { id: rawId } = await context.params;
    const stationDeviceId = Number.parseInt(rawId, 10);
    if (!Number.isFinite(stationDeviceId) || stationDeviceId <= 0) {
      return NextResponse.json(
        { error: "Invalid station device ID" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 1. Cookie-based authentication check
    const authFn = deps?.auth ?? auth;
    const session = await authFn();

    if (!session?.user) {
      return NextResponse.json(
        { error: "Unauthorized: staff session required" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    // 2. Role check (must be staff/admin)
    const userRole = (session.user as any).role || "";
    if (!isStaffRole(userRole)) {
      return NextResponse.json(
        { error: "Forbidden: staff access required" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    // 3. Tenant matching & isolation
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
    const hostTenant = extractTenantFromHost(host);
    const sessionTenant = (session.user as any).tenant as string | undefined;

    if (
      hostTenant &&
      sessionTenant &&
      hostTenant.toLowerCase() !== sessionTenant.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Forbidden: cross-tenant access denied" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const tenantSlug = hostTenant || sessionTenant;
    if (!tenantSlug) {
      return NextResponse.json(
        { error: "Tenant could not be resolved from host or session" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const getOrg = deps?.getOrganizationBySlug ?? getOrganizationBySlugPg;
    const org = await getOrg(tenantSlug);
    if (!org) {
      return NextResponse.json(
        { error: "Organization not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const email = session.user.email?.trim().toLowerCase() || "staff";

    // 4. Revocation execution
    const revokeFn = deps?.revokeStationDevice ?? revokeStationDevice;
    const result = await revokeFn(stationDeviceId, org.id, email);

    if (!result) {
      return NextResponse.json(
        { error: "Station device not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        stationDeviceId: result.stationDeviceId,
        organizationId: result.organizationId,
        revokedAt: result.revokedAt.toISOString(),
        revokedByEmail: result.revokedByEmail,
        alreadyRevoked: result.alreadyRevoked,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Failed to revoke station device:", error);
    return NextResponse.json(
      { error: "Failed to revoke station device" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
