import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { formatAttendanceCsv, type AttendanceSummaryRow } from "@/app/lib/batch8-finish";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, ["staff"]);
    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const events = await db
      .select({
        id: schema.events.id,
        eventDate: schema.events.eventDate,
        eventType: schema.events.eventType,
      })
      .from(schema.events)
      .where(eq(schema.events.organizationId, org.id))
      .orderBy(asc(schema.events.eventDate))
      .limit(50);

    const rows: AttendanceSummaryRow[] = events.map((ev) => ({
      eventId: ev.id,
      eventDate: ev.eventDate ?? "",
      eventType: ev.eventType ?? "Call",
      presentCount: 0,
      absentCount: 0,
    }));

    if (req.nextUrl.searchParams.get("format") === "csv") {
      return new NextResponse(formatAttendanceCsv(rows), {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="attendance-summary.csv"',
        },
      });
    }

    return NextResponse.json({ tenant: bearer.tenant, rows }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE_HEADERS });
    }
    console.error("GET /api/v1/staff/attendance/summary failed:", error);
    return NextResponse.json({ error: "Unable to load attendance summary." }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
