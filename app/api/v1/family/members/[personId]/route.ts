// app/api/v1/family/members/[personId]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { parseMemberPatch } from "@/app/lib/family-profile";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

function parsePersonId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ personId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const { personId: rawPersonId } = await context.params;
    const personId = parsePersonId(rawPersonId);
    if (!personId) {
      return NextResponse.json({ error: "Valid personId is required." }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = parseMemberPatch(rawBody);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }
    const caller = await findBestPersonByEmail(org.id, bearer.email);
    if (!caller) {
      return NextResponse.json({ error: "Person record not found for caller" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const [target] = await db
      .select()
      .from(schema.people)
      .where(
        and(
          eq(schema.people.id, personId),
          eq(schema.people.organizationId, org.id)
        )
      )
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "Member not found." }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const inSameHousehold =
      target.id === caller.id ||
      (caller.familyId !== null && target.familyId === caller.familyId) ||
      target.parent1Id === caller.id ||
      target.parent2Id === caller.id ||
      target.parent3Id === caller.id;

    if (!inSameHousehold) {
      return NextResponse.json({ error: "Forbidden: member is outside caller household." }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const updateValues: Partial<typeof schema.people.$inferInsert> = {};
    if (parsed.data.firstName !== undefined) updateValues.firstName = parsed.data.firstName;
    if (parsed.data.lastName !== undefined) updateValues.lastName = parsed.data.lastName;

    if (Object.keys(updateValues).length > 0) {
      await db
        .update(schema.people)
        .set(updateValues)
        .where(eq(schema.people.id, target.id));
    }

    return NextResponse.json(
      {
        ok: true,
        personId: target.id,
        applied: Object.keys(updateValues),
        sensitiveChangeStatus: parsed.data.sensitiveChangeRequest ? "pending_review" : "none",
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to update household member.");
  }
}
