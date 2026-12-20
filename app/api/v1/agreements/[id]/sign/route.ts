// app/api/v1/agreements/[id]/sign/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  parseAgreementId,
  parseSignAgreementPayload,
} from "@/app/lib/agreement-signing";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const { id: rawId } = await context.params;
    const agreementId = parseAgreementId(rawId);
    if (!agreementId) {
      return NextResponse.json(
        { error: "Valid positive integer agreement id is required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = parseSignAgreementPayload(rawBody);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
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

    const caller = await findBestPersonByEmail(org.id, bearer.email);
    if (!caller) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(schema.signatures)
      .where(
        and(
          eq(schema.signatures.id, agreementId),
          eq(schema.signatures.organizationId, org.id),
          or(
            eq(schema.signatures.personId, caller.id),
            eq(schema.signatures.signerEmail, bearer.email)
          )
        )
      )
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Agreement not found for caller." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    // Idempotent: preserve original signature and timestamp.
    if (existing.signedAt && existing.signedAt.trim().length > 0) {
      return NextResponse.json(
        {
          ok: true,
          id: existing.id,
          alreadySigned: true,
          signedAt: existing.signedAt,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const signedAt = new Date().toISOString();
    await db
      .update(schema.signatures)
      .set({
        parentSignerName: parsed.data.typedName,
        initials: parsed.data.initials ?? existing.initials,
        signerEmail: bearer.email,
        signedAt,
      })
      .where(eq(schema.signatures.id, existing.id));

    return NextResponse.json(
      {
        ok: true,
        id: existing.id,
        alreadySigned: false,
        signedAt,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to sign agreement.");
  }
}
