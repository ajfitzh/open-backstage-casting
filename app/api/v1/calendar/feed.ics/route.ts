// app/api/v1/calendar/feed.ics/route.ts
import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { buildCalendarFeedIcs } from "@/app/lib/calendar-ics";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

function toIcsDate(eventDate: string | null, time: string | null): string {
  const datePart = (eventDate ?? "20260101").replace(/-/g, "").slice(0, 8);
  const timePart = (time ?? "1800").replace(/:/g, "").padEnd(4, "0").slice(0, 4);
  return `${datePart}T${timePart}00Z`;
}

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const rows = await db
      .select({
        id: schema.events.id,
        eventType: schema.events.eventType,
        eventDate: schema.events.eventDate,
        startTime: schema.events.startTime,
        endTime: schema.events.endTime,
      })
      .from(schema.events)
      .where(eq(schema.events.organizationId, org.id))
      .orderBy(asc(schema.events.eventDate));

    const ics = buildCalendarFeedIcs(
      `${org.name} Schedule`,
      rows.map((row) => ({
        id: row.id,
        summary: row.eventType || "Rehearsal",
        dtStart: toIcsDate(row.eventDate, row.startTime),
        dtEnd: toIcsDate(row.eventDate, row.endTime),
      }))
    );

    return new NextResponse(ics, {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        "Content-Type": "text/calendar; charset=utf-8",
      },
    });
  } catch (error) {
    return shiftErrorResponse(error, "Unable to generate calendar feed.");
  }
}
