// Real check-in tallies for GET /api/v1/family/hub (IOS-13).
// Counts are aggregate only: no names or attendance notes leave this helper.

import { and, eq, inArray } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";

export interface CheckInCountSummary {
  checkedInCount: number;
  totalCastCount: number;
}

export const EMPTY_CHECK_IN_COUNTS: CheckInCountSummary = {
  checkedInCount: 0,
  totalCastCount: 0,
};

function isPositiveInt(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isCurrentlyCheckedIn(row: {
  checkInTime: string | null;
  checkOutTime: string | null;
}): boolean {
  return Boolean(row.checkInTime) && !row.checkOutTime;
}

/**
 * Tallies currently checked-in people against the called-cast set.
 * Unknown attendance rows are ignored so household-only views stay aggregate.
 */
export function tallyCheckInCounts(
  calledPersonIds: number[],
  attendanceRows: Array<{
    personId: number | null;
    checkInTime: string | null;
    checkOutTime: string | null;
  }>
): CheckInCountSummary {
  const called = new Set(calledPersonIds.filter(isPositiveInt));
  const checked = new Set<number>();
  for (const row of attendanceRows) {
    if (!isPositiveInt(row.personId) || !called.has(row.personId)) continue;
    if (isCurrentlyCheckedIn(row)) checked.add(row.personId);
  }
  return {
    checkedInCount: checked.size,
    totalCastCount: called.size,
  };
}

function isFullCastEvent(event: {
  isRequired: boolean | null;
  eventType: string | null;
}): boolean {
  const eventType = (event.eventType || "Rehearsal").trim();
  return (
    Boolean(event.isRequired) ||
    /performance|tech|dress|full\s*run|full\s*cast|read\s*through|sitzprobe|orientation/i.test(
      eventType
    )
  );
}

async function loadCalledPersonIds(input: {
  organizationId: number;
  productionId: number;
  eventId: number;
  event: { isRequired: boolean | null; eventType: string | null };
}): Promise<number[]> {
  const db = getDb();
  const assignmentRows = await db
    .select({
      personId: schema.assignments.personId,
    })
    .from(schema.assignments)
    .where(
      and(
        eq(schema.assignments.organizationId, input.organizationId),
        eq(schema.assignments.productionId, input.productionId)
      )
    );

  const assignedIds = Array.from(
    new Set(
      assignmentRows
        .map((row) => row.personId)
        .filter((id): id is number => isPositiveInt(id))
    )
  );
  if (assignedIds.length === 0) return [];

  const slotRows = await db
    .select({
      sceneId: schema.scheduleSlots.sceneId,
    })
    .from(schema.scheduleSlots)
    .where(
      and(
        eq(schema.scheduleSlots.organizationId, input.organizationId),
        eq(schema.scheduleSlots.eventId, input.eventId)
      )
    );

  if (slotRows.length === 0 || isFullCastEvent(input.event)) {
    return assignedIds;
  }

  const sceneIds = Array.from(
    new Set(slotRows.map((slot) => slot.sceneId).filter(isPositiveInt))
  );
  if (sceneIds.length === 0) return assignedIds;

  const sceneAssignRows = await db
    .select({
      personId: schema.sceneAssignments.personId,
      sceneId: schema.sceneAssignments.sceneId,
    })
    .from(schema.sceneAssignments)
    .where(
      and(
        eq(schema.sceneAssignments.organizationId, input.organizationId),
        eq(schema.sceneAssignments.productionId, input.productionId),
        inArray(schema.sceneAssignments.personId, assignedIds)
      )
    );

  if (sceneAssignRows.length === 0) return assignedIds;

  const scenesByPerson = new Map<number, Set<number>>();
  for (const row of sceneAssignRows) {
    if (!isPositiveInt(row.personId) || !isPositiveInt(row.sceneId)) continue;
    let set = scenesByPerson.get(row.personId);
    if (!set) {
      set = new Set();
      scenesByPerson.set(row.personId, set);
    }
    set.add(row.sceneId);
  }

  const sceneIdSet = new Set(sceneIds);
  return assignedIds.filter((personId) => {
    const scenes = scenesByPerson.get(personId);
    if (!scenes || scenes.size === 0) return true;
    for (const sceneId of scenes) {
      if (sceneIdSet.has(sceneId)) return true;
    }
    return false;
  });
}

/**
 * Loads checked-in / called-cast counts for one event.
 * `eventExternalId` may be the events primary key or a legacy baserow id.
 */
export async function loadEventCheckInCounts(input: {
  organizationId: number;
  eventExternalId: number;
  productionExternalId?: number | null;
}): Promise<CheckInCountSummary> {
  if (!isPostgresEnabled() || !isPositiveInt(input.organizationId) || !isPositiveInt(input.eventExternalId)) {
    return EMPTY_CHECK_IN_COUNTS;
  }

  try {
    const db = getDb();
    const event = await resolveOrgRowByPkThenBaserowId(
      db,
      schema.events,
      input.organizationId,
      input.eventExternalId
    );
    if (!event) return EMPTY_CHECK_IN_COUNTS;

    let productionId = event.productionId;
    if (!productionId && isPositiveInt(input.productionExternalId)) {
      const production = await resolveOrgRowByPkThenBaserowId(
        db,
        schema.productions,
        input.organizationId,
        input.productionExternalId
      );
      productionId = production?.id ?? null;
    }
    if (!productionId) return EMPTY_CHECK_IN_COUNTS;

    const calledPersonIds = await loadCalledPersonIds({
      organizationId: input.organizationId,
      productionId,
      eventId: event.id,
      event,
    });

    const attendanceRows = await db
      .select({
        personId: schema.attendance.personId,
        checkInTime: schema.attendance.checkInTime,
        checkOutTime: schema.attendance.checkOutTime,
      })
      .from(schema.attendance)
      .where(
        and(
          eq(schema.attendance.organizationId, input.organizationId),
          eq(schema.attendance.eventId, event.id)
        )
      );

    return tallyCheckInCounts(calledPersonIds, attendanceRows);
  } catch (error) {
    console.error("Unable to load family hub check-in counts:", error);
    return EMPTY_CHECK_IN_COUNTS;
  }
}
