// app/api/v1/agreements/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { projectAgreementRow } from "@/app/lib/agreements-projection";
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
        id: schema.signatures.id,
        productionId: schema.signatures.productionId,
        personId: schema.signatures.personId,
        docType: schema.signatures.docType,
        signedAt: schema.signatures.signedAt,
      })
      .from(schema.signatures)
      .where(
        and(
          eq(schema.signatures.organizationId, org.id),
          or(
            eq(schema.signatures.personId, caller.id),
            eq(schema.signatures.signerEmail, bearer.email)
          )
        )
      )
      .orderBy(asc(schema.signatures.id));

    const items = rows.map(projectAgreementRow);

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        items,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load agreements.");
  }
}
