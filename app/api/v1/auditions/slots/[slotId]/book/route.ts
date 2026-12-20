// app/api/v1/auditions/slots/[slotId]/book/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  evaluateBookingEligibility,
  parseSlotId,
} from "@/app/lib/audition-booking";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slotId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const { slotId: rawSlotId } = await context.params;
    const slotId = parseSlotId(rawSlotId);
    if (!slotId) {
      return NextResponse.json(
        { error: "Valid positive integer slotId is required." },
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
    const result = await db.transaction(async (tx) => {
      const [slot] = await tx
        .select()
        .from(schema.auditionSlots)
        .where(
          and(
            eq(schema.auditionSlots.id, slotId),
            eq(schema.auditionSlots.organizationId, org.id)
          )
        )
        .limit(1);

      if (!slot) {
        return { error: "Audition slot not found.", status: 404 as const };
      }

      const [existing] = await tx
        .select()
        .from(schema.auditions)
        .where(
          and(
            eq(schema.auditions.organizationId, org.id),
            eq(schema.auditions.performerId, caller.id),
            slot.productionId !== null
              ? eq(schema.auditions.productionId, slot.productionId)
              : sql`${schema.auditions.productionId} IS NULL`
          )
        )
        .limit(1);

      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.auditions)
        .where(
          and(
            eq(schema.auditions.organizationId, org.id),
            eq(schema.auditions.slotId, slot.id)
          )
        );

      const decision = evaluateBookingEligibility({
        capacity: slot.capacity,
        bookedCount: Number(countRow?.count ?? 0),
        callerAlreadyInSlot: existing?.slotId === slot.id,
      });

      if (decision === "idempotent" && existing) {
        return {
          status: 200 as const,
          payload: {
            ok: true,
            idempotent: true,
            rescheduled: false,
            auditionId: existing.id,
            slotId: slot.id,
          },
        };
      }

      // On full slot, return 409 without releasing any existing booking.
      if (decision === "full") {
        return { error: "Audition slot is full.", status: 409 as const };
      }

      if (existing) {
        const previousSlotId = existing.slotId;
        await tx
          .update(schema.auditions)
          .set({ slotId: slot.id, updatedAt: new Date() })
          .where(eq(schema.auditions.id, existing.id));

        return {
          status: 200 as const,
          payload: {
            ok: true,
            idempotent: false,
            rescheduled: previousSlotId !== null && previousSlotId !== slot.id,
            auditionId: existing.id,
            slotId: slot.id,
          },
        };
      }

      const [inserted] = await tx
        .insert(schema.auditions)
        .values({
          organizationId: org.id,
          productionId: slot.productionId,
          performerId: caller.id,
          slotId: slot.id,
        })
        .returning({ id: schema.auditions.id });

      return {
        status: 200 as const,
        payload: {
          ok: true,
          idempotent: false,
          rescheduled: false,
          auditionId: inserted?.id ?? null,
          slotId: slot.id,
        },
      };
    });

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(result.payload, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return shiftErrorResponse(error, "Unable to book audition slot.");
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slotId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const { slotId: rawSlotId } = await context.params;
    const slotId = parseSlotId(rawSlotId);
    if (!slotId) {
      return NextResponse.json(
        { error: "Valid positive integer slotId is required." },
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
    const updated = await db
      .update(schema.auditions)
      .set({ slotId: null, updatedAt: new Date() })
      .where(
        and(
          eq(schema.auditions.organizationId, org.id),
          eq(schema.auditions.performerId, caller.id),
          eq(schema.auditions.slotId, slotId)
        )
      )
      .returning({ id: schema.auditions.id });

    if (updated.length === 0) {
      return NextResponse.json(
        { error: "No booking found for caller in this slot." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, auditionId: updated[0]?.id ?? null, slotId },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to cancel audition slot booking.");
  }
}
