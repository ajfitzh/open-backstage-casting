// app/api/v1/family/summary/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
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
    const caller = await findBestPersonByEmail(org.id, bearer.email);
    if (!caller) {
      return NextResponse.json({ error: "Person record not found for caller" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const [pendingAgreements] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.signatures)
      .where(
        and(
          eq(schema.signatures.organizationId, org.id),
          or(
            eq(schema.signatures.personId, caller.id),
            eq(schema.signatures.signerEmail, bearer.email)
          ),
          sql`(${schema.signatures.signedAt} IS NULL OR btrim(${schema.signatures.signedAt}) = '')`
        )
      );

    const [submissionCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.auditions)
      .where(
        and(
          eq(schema.auditions.organizationId, org.id),
          eq(schema.auditions.performerId, caller.id)
        )
      );

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        pendingAgreementsCount: Number(pendingAgreements?.count ?? 0),
        auditionSubmissionsCount: Number(submissionCount?.count ?? 0),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load family summary.");
  }
}
