// app/api/v1/playbill/[productionId]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { parsePositiveId, projectPublicPlaybill } from "@/app/lib/batch7-finish";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ productionId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const { productionId: rawId } = await context.params;
    const productionId = parsePositiveId(rawId);
    if (!productionId) {
      return NextResponse.json({ error: "Valid productionId is required." }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const [production] = await db
      .select({
        id: schema.productions.id,
        title: schema.productions.title,
      })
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

    const playbill = projectPublicPlaybill({
      productionId: production.id,
      title: production.title,
      orgName: org.name,
      synopsis: null,
      bios: [],
    });

    return NextResponse.json(
      { tenant: bearer.tenant, playbill },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load playbill.");
  }
}
