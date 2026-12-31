// app/api/v1/shifts/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { listPersonShiftGrants } from "@/app/lib/db/shifts-repo";
import { listRoleDutyEntries } from "@/app/lib/duty-access";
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

    const person = await findBestPersonByEmail(org.id, bearer.email);
    if (!person) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const grants = await listPersonShiftGrants(org.id, person.id);
    const duty = await listRoleDutyEntries({
      orgId: org.id,
      person,
      existingGrants: grants,
    });

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        items: [...grants, ...duty],
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to list shifts.");
  }
}
