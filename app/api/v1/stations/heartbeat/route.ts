import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import {
  recordStationHeartbeat,
  type ActiveStationDeviceRecord,
} from "@/app/lib/db/station-devices-repo";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";

export const dynamic = "force-dynamic";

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

export async function POST(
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
