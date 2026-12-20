// app/api/v1/shifts/check-in/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveActiveShiftGrants } from "@/app/lib/db/shifts-repo";
import {
  computeAttendanceTransition,
  parseCheckInPayload,
} from "@/app/lib/shift-check-in";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);

    const rawBody = await req.json().catch(() => null);
    const parsed = parseCheckInPayload(rawBody);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const { eventId, subjectPersonId, action, reversesAuditId } = parsed.data;

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json(
        { error: "Organization not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const actor = await findBestPersonByEmail(org.id, bearer.email);
    if (!actor) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const activeGrants = await resolveActiveShiftGrants(org.id, actor.id, {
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
    const nowIso = new Date().toISOString();

    const result = await db.transaction(async (tx) => {
      let reversingAction: "check_in" | "check_out" | undefined;
      if (action === "undo") {
        const [prior] = await tx
          .select()
          .from(schema.checkInAuditLog)
          .where(
            and(
              eq(schema.checkInAuditLog.id, reversesAuditId!),
              eq(schema.checkInAuditLog.organizationId, org.id),
              eq(schema.checkInAuditLog.eventId, eventId),
              eq(schema.checkInAuditLog.subjectPersonId, subjectPersonId)
            )
          )
          .limit(1);

        if (!prior) {
          return { error: "Audit row to undo was not found.", status: 404 as const };
        }
        if (prior.action === "undo") {
          return { error: "Cannot undo an undo audit row.", status: 400 as const };
        }
        reversingAction = prior.action;
      }

      const [existing] = await tx
        .select()
        .from(schema.attendance)
        .where(
          and(
            eq(schema.attendance.organizationId, org.id),
            eq(schema.attendance.eventId, eventId),
            eq(schema.attendance.personId, subjectPersonId)
          )
        )
        .limit(1);

      const transition = computeAttendanceTransition(
        existing
          ? {
              status: existing.status,
              checkInTime: existing.checkInTime,
              checkOutTime: existing.checkOutTime,
            }
          : null,
        action,
        nowIso,
        reversingAction
      );

      let auditId: number | null = null;

      if (!transition.noOp) {
        if (existing) {
          await tx
            .update(schema.attendance)
            .set({
              status: transition.status,
              checkInTime: transition.checkInTime,
              checkOutTime: transition.checkOutTime,
              checkedInById: actor.id,
              updatedAt: new Date(nowIso),
            })
            .where(eq(schema.attendance.id, existing.id));
        } else {
          await tx.insert(schema.attendance).values({
            organizationId: org.id,
            productionId: grant.productionId,
            eventId,
            personId: subjectPersonId,
            checkedInById: actor.id,
            status: transition.status,
            checkInTime: transition.checkInTime,
            checkOutTime: transition.checkOutTime,
          });
        }

        const [auditRow] = await tx
          .insert(schema.checkInAuditLog)
          .values({
            organizationId: org.id,
            productionId: grant.productionId,
            eventId,
            subjectPersonId,
            action,
            actorPersonId: actor.id,
            shiftGrantId: grant.id,
            reversesAuditId: action === "undo" ? reversesAuditId : null,
          })
          .returning({ id: schema.checkInAuditLog.id });

        auditId = auditRow?.id ?? null;
      }

      return {
        status: 200 as const,
        payload: {
          tenant: bearer.tenant,
          eventId,
          subjectPersonId,
          action,
          noOp: transition.noOp,
          status: transition.status,
          checkInTime: transition.checkInTime,
          checkOutTime: transition.checkOutTime,
          auditId,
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
    return shiftErrorResponse(error, "Unable to process check-in action.");
  }
}
