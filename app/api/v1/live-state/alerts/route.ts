// app/api/v1/live-state/alerts/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveDutyAccess } from "@/app/lib/duty-access";
import {
  getDutyRunnerAlertsPg,
  setDutyRunnerAlertsPg,
} from "@/app/lib/db/duty-alerts-repo";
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

    const access = await resolveDutyAccess({
      orgId: org.id,
      person: actor,
      eventId,
      feature: "alerts",
    });
    if (!access.ok) {
      return NextResponse.json(
        { error: access.error },
        { status: access.status, headers: NO_STORE_HEADERS }
      );
    }

    const alerts = access.productionId
      ? await getDutyRunnerAlertsPg(bearer.tenant, access.productionId)
      : [];

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        eventId,
        productionId: access.productionId,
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

    const access = await resolveDutyAccess({
      orgId: org.id,
      person: actor,
      eventId,
      feature: "alerts",
    });
    if (!access.ok) {
      return NextResponse.json(
        { error: access.error },
        { status: access.status, headers: NO_STORE_HEADERS }
      );
    }

    if (!access.productionId) {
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

    const current = await getDutyRunnerAlertsPg(bearer.tenant, access.productionId);
    const result = acknowledgeAlert(current, alertId);

    if (!result.alreadyAcknowledged) {
      await setDutyRunnerAlertsPg(bearer.tenant, access.productionId, result.alerts);
    }

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        eventId,
        productionId: access.productionId,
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
