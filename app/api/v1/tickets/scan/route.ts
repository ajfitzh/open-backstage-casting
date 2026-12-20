// app/api/v1/tickets/scan/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveActiveShiftGrants } from "@/app/lib/db/shifts-repo";
import {
  classifyTicketScan,
  parseTicketScanPayload,
} from "@/app/lib/batch7-finish";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const rawBody = await req.json().catch(() => null);
    const parsed = parseTicketScanPayload(rawBody);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const { eventId } = parsed.data;

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }
    const actor = await findBestPersonByEmail(org.id, bearer.email);
    if (!actor) {
      return NextResponse.json({ error: "Person record not found for caller" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const activeGrants = await resolveActiveShiftGrants(org.id, actor.id, {
      eventId,
      requireAccepted: true,
    });
    if (activeGrants.length === 0) {
      return NextResponse.json(
        { error: "No active accepted shift grant for this event." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const outcome = classifyTicketScan({
      found: false,
      matchesShow: false,
      alreadyUsed: false,
    });

    return NextResponse.json(
      { ok: outcome === "valid", outcome, eventId },
      { status: outcome === "valid" ? 200 : 404, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to validate ticket.");
  }
}
