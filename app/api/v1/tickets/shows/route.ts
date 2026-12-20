// app/api/v1/tickets/shows/route.ts
import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { projectShow } from "@/app/lib/box-office";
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
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const rows = await db
      .select({
        id: schema.productions.id,
        title: schema.productions.title,
      })
      .from(schema.productions)
      .where(eq(schema.productions.organizationId, org.id))
      .orderBy(asc(schema.productions.title));

    return NextResponse.json(
      { tenant: bearer.tenant, shows: rows.map(projectShow) },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load box office shows.");
  }
}
