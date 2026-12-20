// app/api/v1/compliance/status/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  classifyClearanceStatus,
  type ClearanceSummaryItem,
} from "@/app/lib/compliance-status";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json(
        { error: "Organization not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const caller = await findBestPersonByEmail(org.id, bearer.email);
    if (!caller) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const settings = (org.settings ?? {}) as {
      volunteerClearancesByPerson?: Record<string, { expiresAt?: string | null }>;
    };
    const record = settings.volunteerClearancesByPerson?.[String(caller.id)];
    const expiresAt =
      typeof record?.expiresAt === "string" && record.expiresAt.trim().length > 0
        ? record.expiresAt.trim()
        : null;

    const summary: ClearanceSummaryItem = {
      personId: caller.id,
      status: classifyClearanceStatus(expiresAt),
      expiresAt,
    };

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        items: [summary],
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load compliance status.");
  }
}
