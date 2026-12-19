import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { isStaffRole } from "@/app/lib/permissions";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import {
  recordStationHeartbeat,
  revokeStationDevice,
  type ActiveStationDeviceRecord,
} from "@/app/lib/db/station-devices-repo";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const HeartbeatSchema = z.object({
  status: z.enum(["online", "degraded", "offline"]).default("online"),
  meta: z.record(z.unknown()).optional(),
});

export interface StationHeartbeatDeps {
  recordStationHeartbeat?: typeof recordStationHeartbeat;
  getOrganizationBySlug?: typeof getOrganizationBySlugPg;
  findStationDevice?: (
    stationDeviceId: number,
    tenantSlug: string
  ) => Promise<ActiveStationDeviceRecord | null>;
}

export async function handleStationHeartbeat(
  req: NextRequest,
  deps?: StationHeartbeatDeps
) {
  try {
    const principal = await requireMobileBearer(req, ["station"], {
      findStationDevice: deps?.findStationDevice,
    });

    if (!principal.stationDeviceId) {
      return NextResponse.json(
        { error: "Invalid station device token: missing station device ID" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    let orgId = principal.organizationId;
    if (!orgId) {
      const getOrg = deps?.getOrganizationBySlug ?? getOrganizationBySlugPg;
      const org = await getOrg(principal.tenant);
      if (!org) {
        return NextResponse.json(
          { error: "Organization not found" },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      orgId = org.id;
    }

    let body: unknown = {};
    try {
      const text = await req.text();
      if (text.trim().length > 0) {
        body = JSON.parse(text);
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const parsed = HeartbeatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid request payload",
          details: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const recordHeartbeat = deps?.recordStationHeartbeat ?? recordStationHeartbeat;
    const updated = await recordHeartbeat(
      principal.stationDeviceId,
      orgId,
      {
        status: parsed.data.status,
        meta: parsed.data.meta,
      }
    );

    if (!updated) {
      return NextResponse.json(
        { error: "Station device not found or inactive" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        station: {
          id: updated.stationDeviceId,
          lastHeartbeatAt: updated.lastHeartbeatAt.toISOString(),
          heartbeatStatus: updated.heartbeatStatus,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: NO_STORE_HEADERS }
      );
    }
    console.error("Station heartbeat failed:", error);
    return NextResponse.json(
      { error: "Failed to record station heartbeat" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export interface StationRevokeDeps {
  auth?: () => Promise<any>;
  getOrganizationBySlug?: typeof getOrganizationBySlugPg;
  revokeStationDevice?: typeof revokeStationDevice;
}

export async function handleStationRevoke(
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
