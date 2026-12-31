// app/lib/db/shifts-repo.ts
// Repository for Duty Mode shift grants: listing, resolving active grants, accepting, and dropping.

import { and, asc, eq, isNull, lte, gte, sql } from "drizzle-orm";
import { getDb, schema, type OpenBackstageDb } from "@/db";
import { now as scenarioNow } from "@/app/lib/scenario-clock";

export class ShiftError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.name = "ShiftError";
    this.status = status;
    this.code = code;
  }
}

export class ShiftNotFoundError extends ShiftError {
  constructor(message = "Shift grant not found") {
    super(message, 404, "SHIFT_NOT_FOUND");
    this.name = "ShiftNotFoundError";
  }
}

export class ShiftExpiredError extends ShiftError {
  constructor(message = "Cannot accept an expired shift grant") {
    super(message, 400, "SHIFT_EXPIRED");
    this.name = "ShiftExpiredError";
  }
}

export class ShiftDroppedError extends ShiftError {
  constructor(message = "Cannot accept a dropped shift grant") {
    super(message, 400, "SHIFT_DROPPED");
    this.name = "ShiftDroppedError";
  }
}

export type ShiftStatus = "upcoming" | "active" | "expired" | "dropped";

export interface ShiftGrantItem {
  id: number;
  organizationId: number;
  personId: number;
  eventId: number | null;
  productionId: number | null;
  productionTitle: string | null;
  eventDate: string | null;
  startTime: string | null;
  endTime: string | null;
  eventType: string | null;
  role: string;
  startsAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  droppedAt: string | null;
  status: ShiftStatus;
  createdAt: string;
  updatedAt: string;
}

function toIso(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return new Date(val).toISOString();
}

export function computeShiftStatus(
  grant: {
    startsAt: Date | string;
    expiresAt: Date | string;
    droppedAt: Date | string | null;
  },
  referenceNow = new Date()
): ShiftStatus {
  if (grant.droppedAt) return "dropped";
  const nowMs = referenceNow.getTime();
  const startsMs =
    grant.startsAt instanceof Date
      ? grant.startsAt.getTime()
      : new Date(grant.startsAt).getTime();
  const expiresMs =
    grant.expiresAt instanceof Date
      ? grant.expiresAt.getTime()
      : new Date(grant.expiresAt).getTime();

  if (expiresMs < nowMs) return "expired";
  if (startsMs <= nowMs && expiresMs >= nowMs) return "active";
  return "upcoming";
}

interface JoinedShiftRow {
  shift: typeof schema.shiftGrants.$inferSelect;
  event: typeof schema.events.$inferSelect | null;
  production: typeof schema.productions.$inferSelect | null;
}

function formatShiftGrantItem(
  row: JoinedShiftRow,
  now = new Date()
): ShiftGrantItem {
  const s = row.shift;
  const status = computeShiftStatus(s, now);

  return {
    id: s.id,
    organizationId: s.organizationId,
    personId: s.personId,
    eventId: s.eventId,
    productionId: s.productionId,
    productionTitle: row.production?.title ?? null,
    eventDate: row.event?.eventDate ?? null,
    startTime: row.event?.startTime ?? null,
    endTime: row.event?.endTime ?? null,
    eventType: row.event?.eventType ?? null,
    role: s.role,
    startsAt: toIso(s.startsAt)!,
    expiresAt: toIso(s.expiresAt)!,
    acceptedAt: toIso(s.acceptedAt),
    droppedAt: toIso(s.droppedAt),
    status,
    createdAt: toIso(s.createdAt)!,
    updatedAt: toIso(s.updatedAt)!,
  };
}

export async function listPersonShiftGrants(
  orgId: number,
  personId: number,
  options?: {
    now?: Date;
    includeDropped?: boolean;
    db?: OpenBackstageDb;
  }
): Promise<ShiftGrantItem[]> {
  const db = options?.db ?? getDb();
  const now = options?.now ?? (await scenarioNow());

  const rows = await db
    .select({
      shift: schema.shiftGrants,
      event: schema.events,
      production: schema.productions,
    })
    .from(schema.shiftGrants)
    .leftJoin(schema.events, eq(schema.shiftGrants.eventId, schema.events.id))
    .leftJoin(
      schema.productions,
      eq(schema.shiftGrants.productionId, schema.productions.id)
    )
    .where(
      and(
        eq(schema.shiftGrants.organizationId, orgId),
        eq(schema.shiftGrants.personId, personId),
        options?.includeDropped === false
          ? isNull(schema.shiftGrants.droppedAt)
          : undefined
      )
    )
    .orderBy(asc(schema.shiftGrants.startsAt));

  return rows.map((r) => formatShiftGrantItem(r, now));
}

export async function resolveActiveShiftGrants(
  orgId: number,
  personId: number,
  options?: {
    now?: Date;
    eventId?: number;
    requireAccepted?: boolean;
    db?: OpenBackstageDb;
  }
): Promise<ShiftGrantItem[]> {
  const db = options?.db ?? getDb();
  const now = options?.now ?? (await scenarioNow());
  const requireAccepted = options?.requireAccepted ?? true;

  const rows = await db
    .select({
      shift: schema.shiftGrants,
      event: schema.events,
      production: schema.productions,
    })
    .from(schema.shiftGrants)
    .leftJoin(schema.events, eq(schema.shiftGrants.eventId, schema.events.id))
    .leftJoin(
      schema.productions,
      eq(schema.shiftGrants.productionId, schema.productions.id)
    )
    .where(
      and(
        eq(schema.shiftGrants.organizationId, orgId),
        eq(schema.shiftGrants.personId, personId),
        isNull(schema.shiftGrants.droppedAt),
        lte(schema.shiftGrants.startsAt, now),
        gte(schema.shiftGrants.expiresAt, now),
        options?.eventId
          ? eq(schema.shiftGrants.eventId, options.eventId)
          : undefined,
        requireAccepted ? sql`${schema.shiftGrants.acceptedAt} IS NOT NULL` : undefined
      )
    )
    .orderBy(asc(schema.shiftGrants.startsAt));

  return rows.map((r) => formatShiftGrantItem(r, now));
}

export async function acceptShiftGrant(
  orgId: number,
  personId: number,
  grantId: number,
  options?: {
    now?: Date;
    db?: OpenBackstageDb;
  }
): Promise<ShiftGrantItem> {
  const db = options?.db ?? getDb();
  const now = options?.now ?? (await scenarioNow());

  const [existing] = await db
    .select({
      shift: schema.shiftGrants,
      event: schema.events,
      production: schema.productions,
    })
    .from(schema.shiftGrants)
    .leftJoin(schema.events, eq(schema.shiftGrants.eventId, schema.events.id))
    .leftJoin(
      schema.productions,
      eq(schema.shiftGrants.productionId, schema.productions.id)
    )
    .where(eq(schema.shiftGrants.id, grantId))
    .limit(1);

  if (
    !existing ||
    existing.shift.organizationId !== orgId ||
    existing.shift.personId !== personId
  ) {
    throw new ShiftNotFoundError();
  }

  if (existing.shift.droppedAt) {
    throw new ShiftDroppedError();
  }

  const expiresMs =
    existing.shift.expiresAt instanceof Date
      ? existing.shift.expiresAt.getTime()
      : new Date(existing.shift.expiresAt).getTime();

  if (expiresMs < now.getTime()) {
    throw new ShiftExpiredError();
  }

  // Idempotent: if already accepted, return as-is
  if (existing.shift.acceptedAt) {
    return formatShiftGrantItem(existing, now);
  }

  // Transition to accepted
  const [updatedShift] = await db
    .update(schema.shiftGrants)
    .set({
      acceptedAt: now,
      updatedAt: now,
    })
    .where(eq(schema.shiftGrants.id, grantId))
    .returning();

  return formatShiftGrantItem(
    {
      shift: updatedShift,
      event: existing.event,
      production: existing.production,
    },
    now
  );
}

export async function listOrgShiftGrants(
  orgId: number,
  options?: {
    now?: Date;
    includeDropped?: boolean;
    eventId?: number;
    db?: OpenBackstageDb;
  }
): Promise<ShiftGrantItem[]> {
  const db = options?.db ?? getDb();
  const now = options?.now ?? (await scenarioNow());

  const rows = await db
    .select({
      shift: schema.shiftGrants,
      event: schema.events,
      production: schema.productions,
    })
    .from(schema.shiftGrants)
    .leftJoin(schema.events, eq(schema.shiftGrants.eventId, schema.events.id))
    .leftJoin(
      schema.productions,
      eq(schema.shiftGrants.productionId, schema.productions.id)
    )
    .where(
      and(
        eq(schema.shiftGrants.organizationId, orgId),
        options?.eventId
          ? eq(schema.shiftGrants.eventId, options.eventId)
          : undefined,
        options?.includeDropped === false
          ? isNull(schema.shiftGrants.droppedAt)
          : undefined
      )
    )
    .orderBy(asc(schema.shiftGrants.startsAt));

  return rows
    .filter((row) => row.shift.organizationId === orgId)
    .map((row) => formatShiftGrantItem(row, now));
}

export async function createShiftGrant(
  orgId: number,
  input: {
    personId: number;
    eventId: number;
    productionId?: number | null;
    role: string;
    startsAt: Date;
    expiresAt: Date;
  },
  options?: {
    now?: Date;
    db?: OpenBackstageDb;
  }
): Promise<ShiftGrantItem> {
  const db = options?.db ?? getDb();
  const now = options?.now ?? (await scenarioNow());
  const role = input.role.trim();
  if (!role) {
    throw new ShiftError("Role label is required.", 400, "SHIFT_ROLE_REQUIRED");
  }
  if (!(input.expiresAt.getTime() > input.startsAt.getTime())) {
    throw new ShiftError(
      "expiresAt must be after startsAt.",
      400,
      "SHIFT_WINDOW_INVALID"
    );
  }

  const [person] = await db
    .select()
    .from(schema.people)
    .where(
      and(eq(schema.people.id, input.personId), eq(schema.people.organizationId, orgId))
    )
    .limit(1);
  if (!person || person.organizationId !== orgId || person.id !== input.personId) {
    throw new ShiftError("Person not found in this organization.", 404, "PERSON_NOT_FOUND");
  }

  const [event] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, input.eventId), eq(schema.events.organizationId, orgId)))
    .limit(1);
  if (!event || event.organizationId !== orgId || event.id !== input.eventId) {
    throw new ShiftError("Event not found in this organization.", 404, "EVENT_NOT_FOUND");
  }

  const productionId = input.productionId ?? event.productionId ?? null;
  let production: typeof schema.productions.$inferSelect | null = null;
  if (productionId) {
    const [prod] = await db
      .select()
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.id, productionId),
          eq(schema.productions.organizationId, orgId)
        )
      )
      .limit(1);
    if (!prod || prod.organizationId !== orgId || prod.id !== productionId) {
      throw new ShiftError(
        "Production not found in this organization.",
        404,
        "PRODUCTION_NOT_FOUND"
      );
    }
    production = prod;
  }

  const [created] = await db
    .insert(schema.shiftGrants)
    .values({
      organizationId: orgId,
      personId: input.personId,
      eventId: input.eventId,
      productionId,
      role,
      startsAt: input.startsAt,
      expiresAt: input.expiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return formatShiftGrantItem(
    {
      shift: created,
      event,
      production,
    },
    now
  );
}

export async function revokeShiftGrant(
  orgId: number,
  grantId: number,
  options?: {
    now?: Date;
    db?: OpenBackstageDb;
  }
): Promise<ShiftGrantItem> {
  const db = options?.db ?? getDb();
  const now = options?.now ?? (await scenarioNow());

  const [existing] = await db
    .select({
      shift: schema.shiftGrants,
      event: schema.events,
      production: schema.productions,
    })
    .from(schema.shiftGrants)
    .leftJoin(schema.events, eq(schema.shiftGrants.eventId, schema.events.id))
    .leftJoin(
      schema.productions,
      eq(schema.shiftGrants.productionId, schema.productions.id)
    )
    .where(eq(schema.shiftGrants.id, grantId))
    .limit(1);

  if (!existing || existing.shift.organizationId !== orgId) {
    throw new ShiftNotFoundError();
  }

  if (existing.shift.droppedAt) {
    return formatShiftGrantItem(existing, now);
  }

  const [updatedShift] = await db
    .update(schema.shiftGrants)
    .set({
      droppedAt: now,
      updatedAt: now,
    })
    .where(eq(schema.shiftGrants.id, grantId))
    .returning();

  return formatShiftGrantItem(
    {
      shift: updatedShift,
      event: existing.event,
      production: existing.production,
    },
    now
  );
}

export async function dropShiftGrant(
  orgId: number,
  personId: number,
  grantId: number,
  options?: {
    now?: Date;
    db?: OpenBackstageDb;
  }
): Promise<ShiftGrantItem> {
  const db = options?.db ?? getDb();
  const now = options?.now ?? (await scenarioNow());

  const [existing] = await db
    .select({
      shift: schema.shiftGrants,
      event: schema.events,
      production: schema.productions,
    })
    .from(schema.shiftGrants)
    .leftJoin(schema.events, eq(schema.shiftGrants.eventId, schema.events.id))
    .leftJoin(
      schema.productions,
      eq(schema.shiftGrants.productionId, schema.productions.id)
    )
    .where(eq(schema.shiftGrants.id, grantId))
    .limit(1);

  if (
    !existing ||
    existing.shift.organizationId !== orgId ||
    existing.shift.personId !== personId
  ) {
    throw new ShiftNotFoundError();
  }

  // Idempotent: if already dropped, return as-is
  if (existing.shift.droppedAt) {
    return formatShiftGrantItem(existing, now);
  }

  // Transition to dropped
  const [updatedShift] = await db
    .update(schema.shiftGrants)
    .set({
      droppedAt: now,
      updatedAt: now,
    })
    .where(eq(schema.shiftGrants.id, grantId))
    .returning();

  return formatShiftGrantItem(
    {
      shift: updatedShift,
      event: existing.event,
      production: existing.production,
    },
    now
  );
}
