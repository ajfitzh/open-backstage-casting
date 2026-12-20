// app/api/v1/tickets/performances/[id]/seats/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { parsePerformanceId } from "@/app/lib/box-office";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const { id: rawId } = await context.params;
    const performanceId = parsePerformanceId(rawId);
    if (!performanceId) {
      return NextResponse.json({ error: "Valid performance id is required." }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const [performance] = await db
      .select({ id: schema.performances.id })
      .from(schema.performances)
      .where(
        and(
          eq(schema.performances.id, performanceId),
          eq(schema.performances.organizationId, org.id)
        )
      )
      .limit(1);

    if (!performance) {
      return NextResponse.json({ error: "Performance not found." }, { status: 404, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json(
      { tenant: bearer.tenant, performanceId, seats: [] },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load performance seating.");
  }
}
