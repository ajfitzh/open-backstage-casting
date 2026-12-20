// app/api/v1/gallery/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { projectApprovedGallery } from "@/app/lib/gallery-projection";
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
    const productionId = parseProductionId(req.nextUrl.searchParams.get("productionId"));
    if (!productionId) {
      return NextResponse.json(
        { error: "Valid productionId query parameter is required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const [production] = await db
      .select({ id: schema.productions.id })
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.id, productionId),
          eq(schema.productions.organizationId, org.id)
        )
      )
      .limit(1);

    if (!production) {
      return NextResponse.json({ error: "Production not found." }, { status: 404, headers: NO_STORE_HEADERS });
    }

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        productionId,
        items: projectApprovedGallery([], productionId),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load show gallery.");
  }
}
