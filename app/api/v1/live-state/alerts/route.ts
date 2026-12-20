// app/api/v1/live-state/alerts/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveActiveShiftGrants } from "@/app/lib/db/shifts-repo";
import {
  getProductionLiveStatePg,
  upsertProductionLiveStatePg,
} from "@/app/lib/db/show-week-repo";
import {
  acknowledgeAlert,
  parseAcknowledgeAlertPayload,
} from "@/app/lib/runner-alerts";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

function parseEventId(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);

    const eventId = parseEventId(req.nextUrl.searchParams.get("eventId"));
    if (!eventId) {
      return NextResponse.json(
        { error: "Valid eventId query parameter is required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json(
        { error: "Organization not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const actor = await findBestPersonByEmail(org.id, bearer.email);
    if (!actor) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const activeGrants = await resolveActiveShiftGrants(org.id, actor.id, {
      eventId,
      requireAccepted: true,
    });
    const grant = activeGrants[0];
    if (!grant) {
      return NextResponse.json(
        { error: "No active accepted shift grant for this event." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const alerts = grant.productionId
      ? (await getProductionLiveStatePg(bearer.tenant, grant.productionId)).activeRunnerAlerts
      : [];

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        eventId,
        productionId: grant.productionId,
        alerts,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load runner alerts.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);

    const rawBody = await req.json().catch(() => null);
    const parsed = parseAcknowledgeAlertPayload(rawBody);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const { eventId, alertId } = parsed.data;

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json(
        { error: "Organization not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const actor = await findBestPersonByEmail(org.id, bearer.email);
    if (!actor) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const activeGrants = await resolveActiveShiftGrants(org.id, actor.id, {
      eventId,
      requireAccepted: true,
    });
    const grant = activeGrants[0];
    if (!grant) {
      return NextResponse.json(
        { error: "No active accepted shift grant for this event." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (!grant.productionId) {
      return NextResponse.json(
        {
          tenant: bearer.tenant,
          eventId,
          productionId: null,
          alertId,
          alreadyAcknowledged: true,
          remainingCount: 0,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const current = await getProductionLiveStatePg(bearer.tenant, grant.productionId);
    const result = acknowledgeAlert(current.activeRunnerAlerts, alertId);

    if (!result.alreadyAcknowledged) {
      await upsertProductionLiveStatePg(bearer.tenant, grant.productionId, {
        activeRunnerAlerts: result.alerts,
      });
    }

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        eventId,
        productionId: grant.productionId,
        alertId,
        alreadyAcknowledged: result.alreadyAcknowledged,
        remainingCount: result.alerts.length,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to acknowledge runner alert.");
  }
}
