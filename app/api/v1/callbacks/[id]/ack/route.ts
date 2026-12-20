// app/api/v1/callbacks/[id]/ack/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { parseCallbackId } from "@/app/lib/callbacks";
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
    const callbackId = parseCallbackId(rawId);
    if (!callbackId) {
      return NextResponse.json(
        { error: "Valid positive integer callback id is required." },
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
      .from(schema.auditions)
      .where(
        and(
          eq(schema.auditions.id, callbackId),
          eq(schema.auditions.organizationId, org.id),
          eq(schema.auditions.performerId, caller.id)
        )
      )
      .limit(1);

    if (!existing || !existing.callbackStatus) {
      return NextResponse.json(
        { error: "Callback notice not found for caller." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (existing.callbackStatus === "acknowledged") {
      return NextResponse.json(
        { ok: true, id: existing.id, alreadyAcknowledged: true, status: "acknowledged" },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    await db
      .update(schema.auditions)
      .set({ callbackStatus: "acknowledged", updatedAt: new Date() })
      .where(eq(schema.auditions.id, existing.id));

    return NextResponse.json(
      { ok: true, id: existing.id, alreadyAcknowledged: false, status: "acknowledged" },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to acknowledge callback.");
  }
}
