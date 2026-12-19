// app/api/v1/shifts/[grantId]/accept/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { acceptShiftGrant } from "@/app/lib/db/shifts-repo";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ grantId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);

    const { grantId: rawGrantId } = await context.params;
    const grantId = Number.parseInt(rawGrantId, 10);
    if (!Number.isFinite(grantId) || grantId <= 0) {
      return NextResponse.json(
        { error: "Invalid grantId parameter" },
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

    const person = await findBestPersonByEmail(org.id, bearer.email);
    if (!person) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const grant = await acceptShiftGrant(org.id, person.id, grantId);

    return NextResponse.json(
      {
        ok: true,
        grant,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to accept shift grant.");
  }
}
