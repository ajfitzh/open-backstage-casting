// app/api/v1/auditions/conflicts/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { projectEventConflictLock } from "@/app/lib/audition-conflicts";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

function parseProductionId(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);

    const productionId = parseProductionId(
      req.nextUrl.searchParams.get("productionId")
    );
    if (!productionId) {
      return NextResponse.json(
        { error: "Valid productionId query parameter is required." },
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

    const db = getDb();
    const rows = await db
      .select({
        id: schema.events.id,
        conflictAllowed: schema.events.conflictAllowed,
        isRequired: schema.events.isRequired,
      })
      .from(schema.events)
      .where(
        and(
          eq(schema.events.organizationId, org.id),
          eq(schema.events.productionId, productionId)
        )
      )
      .orderBy(asc(schema.events.id));

    const items = rows.map(projectEventConflictLock);

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        productionId,
        items,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load audition conflict locks.");
  }
}
