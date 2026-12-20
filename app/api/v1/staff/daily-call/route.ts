import { NextRequest, NextResponse } from "next/server";
import { eq, gte, asc, and } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, ["staff"]);
    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return json({ error: "Organization not found." }, 404);
    }

    const db = getDb();
    const todayIso = new Date().toISOString().slice(0, 10);
    const rows = await db
      .select({
        id: schema.events.id,
        eventType: schema.events.eventType,
        notes: schema.events.notes,
        eventDate: schema.events.eventDate,
        startTime: schema.events.startTime,
        endTime: schema.events.endTime,
        productionId: schema.events.productionId,
        isRequired: schema.events.isRequired,
      })
      .from(schema.events)
      .where(
        and(
          eq(schema.events.organizationId, org.id),
          gte(schema.events.eventDate, todayIso)
        )
      )
      .orderBy(asc(schema.events.eventDate), asc(schema.events.startTime))
      .limit(25);

    const events = rows.map((row) => ({
      id: row.id,
      title: row.eventType || "Call",
      eventDate: row.eventDate ?? todayIso,
      startTime: row.startTime,
      endTime: row.endTime,
      location: null,
      productionId: row.productionId,
    }));

    return json({ tenant: bearer.tenant, date: todayIso, events });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("GET /api/v1/staff/daily-call failed:", error);
    return json({ error: "Unable to load daily call." }, 500);
  }
}
