// app/api/v1/auditions/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  computeSlotAvailability,
  projectAuditionSubmission,
} from "@/app/lib/auditions-projection";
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

    const productions = await db
      .select({
        id: schema.productions.id,
        title: schema.productions.title,
      })
      .from(schema.productions)
      .where(eq(schema.productions.organizationId, org.id))
      .orderBy(asc(schema.productions.title));

    const slotRows = await db
      .select({
        id: schema.auditionSlots.id,
        productionId: schema.auditionSlots.productionId,
        timeLabel: schema.auditionSlots.timeLabel,
        dateTime: schema.auditionSlots.dateTime,
        capacity: schema.auditionSlots.capacity,
      })
      .from(schema.auditionSlots)
      .where(eq(schema.auditionSlots.organizationId, org.id))
      .orderBy(asc(schema.auditionSlots.id));

    const countRows = await db
      .select({
        slotId: schema.auditions.slotId,
        bookedCount: sql<number>`count(*)::int`,
      })
      .from(schema.auditions)
      .where(
        and(
          eq(schema.auditions.organizationId, org.id),
          sql`${schema.auditions.slotId} IS NOT NULL`
        )
      )
      .groupBy(schema.auditions.slotId);

    const bookedBySlot = new Map<number, number>();
    for (const row of countRows) {
      if (typeof row.slotId === "number") {
        bookedBySlot.set(row.slotId, Number(row.bookedCount) || 0);
      }
    }

    const slots = slotRows.map((slot) => {
      const availability = computeSlotAvailability(
        slot.capacity,
        bookedBySlot.get(slot.id) ?? 0
      );
      return {
        id: slot.id,
        productionId: slot.productionId,
        timeLabel: slot.timeLabel,
        dateTime: slot.dateTime,
        ...availability,
      };
    });

    const submissionRows = await db
      .select({
        id: schema.auditions.id,
        productionId: schema.auditions.productionId,
        performerId: schema.auditions.performerId,
        slotId: schema.auditions.slotId,
        auditionDate: schema.auditions.auditionDate,
        song: schema.auditions.song,
        monologue: schema.auditions.monologue,
      })
      .from(schema.auditions)
      .where(
        and(
          eq(schema.auditions.organizationId, org.id),
          eq(schema.auditions.performerId, caller.id)
        )
      )
      .orderBy(asc(schema.auditions.id));

    const mySubmissions = submissionRows.map(projectAuditionSubmission);

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        productions,
        slots,
        mySubmissions,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load auditions.");
  }
}
