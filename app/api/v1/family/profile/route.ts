// app/api/v1/family/profile/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  parseFamilyProfilePatch,
  projectFamilyProfile,
} from "@/app/lib/family-profile";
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

    return NextResponse.json(
      { tenant: bearer.tenant, profile: projectFamilyProfile(caller) },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load family profile.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const rawBody = await req.json().catch(() => null);
    const parsed = parseFamilyProfilePatch(rawBody);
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

    const patch = parsed.data;
    const updateValues: Partial<typeof schema.people.$inferInsert> = {};
    if (patch.phone !== undefined) updateValues.phone = patch.phone;
    if (patch.address !== undefined) updateValues.address = patch.address;
    if (patch.familyEmail !== undefined) updateValues.familyEmail = patch.familyEmail;

    if (Object.keys(updateValues).length > 0) {
      const db = getDb();
      await db
        .update(schema.people)
        .set(updateValues)
        .where(
          and(
            eq(schema.people.id, caller.id),
            eq(schema.people.organizationId, org.id)
          )
        );
    }

    const updated = {
      ...caller,
      ...updateValues,
    };

    return NextResponse.json(
      { ok: true, tenant: bearer.tenant, profile: projectFamilyProfile(updated) },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to update family profile.");
  }
}
