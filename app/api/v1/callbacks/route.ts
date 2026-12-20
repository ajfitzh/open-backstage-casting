// app/api/v1/callbacks/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { projectCallbackNotice } from "@/app/lib/callbacks";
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

    const db = getDb();
    const rows = await db
      .select({
        id: schema.auditions.id,
        productionId: schema.auditions.productionId,
        callbackStatus: schema.auditions.callbackStatus,
        callbackNotifiedAt: schema.auditions.callbackNotifiedAt,
      })
      .from(schema.auditions)
      .where(
        and(
          eq(schema.auditions.organizationId, org.id),
          eq(schema.auditions.performerId, caller.id),
          isNotNull(schema.auditions.callbackStatus)
        )
      )
      .orderBy(asc(schema.auditions.id));

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        items: rows.map(projectCallbackNotice),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load callbacks.");
  }
}
