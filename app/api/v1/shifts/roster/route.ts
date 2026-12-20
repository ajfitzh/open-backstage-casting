// app/api/v1/shifts/roster/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveActiveShiftGrants } from "@/app/lib/db/shifts-repo";
import { projectRosterRow } from "@/app/lib/shift-roster";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

function parseEventId(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);

    const eventId = parseEventId(req.nextUrl.searchParams.get("eventId"));
    if (!eventId) {
      return NextResponse.json(
        { error: "Valid eventId query parameter is required." },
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

    const person = await findBestPersonByEmail(org.id, bearer.email);
    if (!person) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const activeGrants = await resolveActiveShiftGrants(org.id, person.id, {
      eventId,
      requireAccepted: true,
    });
    const grant = activeGrants[0];
    if (!grant) {
      return NextResponse.json(
        { error: "No active accepted shift grant for this event." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const db = getDb();
    const rows = await db
      .select({
        personId: schema.people.id,
        fullName: schema.people.fullName,
        checkInTime: schema.attendance.checkInTime,
        checkOutTime: schema.attendance.checkOutTime,
      })
      .from(schema.attendance)
      .innerJoin(schema.people, eq(schema.attendance.personId, schema.people.id))
      .where(
        and(
          eq(schema.attendance.organizationId, org.id),
          eq(schema.attendance.eventId, eventId),
          eq(schema.people.organizationId, org.id)
        )
      )
      .orderBy(asc(schema.people.fullName));

    const items = rows.map((row) =>
      projectRosterRow({
        personId: row.personId,
        displayName: row.fullName ?? "",
        checkedIn: Boolean(row.checkInTime) && !row.checkOutTime,
      })
    );

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        eventId,
        shiftGrantId: grant.id,
        items,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load shift roster.");
  }
}
