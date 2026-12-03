// Shared ticketing integrity rules: which tickets occupy a seat, how promo
// caps are decided, and how Postgres unique violations become conflicts.

import { and, eq, sql, type SQL } from "drizzle-orm";
import { schema, type OpenBackstageDb } from "../../db/index.ts";

/**
 * Ticket statuses that release a seat. The live writer uses `void` when an
 * order is canceled or refunded. `canceled`, `cancelled`, and `refunded` are
 * the order words, excluded as well so they cannot keep a seat occupied.
 * `valid` and `checked_in` stay active.
 */
export const INACTIVE_TICKET_STATUSES = ["void", "canceled", "cancelled", "refunded"] as const;

export const TICKETS_ACTIVE_SEAT_INDEX = "tickets_active_performance_seat_uidx";
export const TICKETS_PERFORMANCE_STATUS_INDEX = "tickets_performance_status_idx";
export const SEATS_VENUE_IDENTITY_INDEX = "seats_venue_identity_uidx";
export const SEATS_ORG_VENUE_INDEX = "seats_org_venue_idx";
export const TICKET_ORDERS_PROMO_CODE_INDEX = "ticket_orders_promo_code_idx";

export const SEAT_CONFLICT_MESSAGE =
  "One or more selected seats were just reserved by another buyer. Please pick different seats.";
export const PROMO_CAP_MESSAGE = "This promo code has reached its usage limit.";
export const SEAT_IDENTITY_CONFLICT_MESSAGE =
  "Two seats in this venue share the same section, row, and seat number.";

export type TicketingConflict = "seat" | "promo";

export class SeatConflictError extends Error {
  readonly conflict = "seat" as const;
  constructor(message = SEAT_CONFLICT_MESSAGE) {
    super(message);
    this.name = "SeatConflictError";
  }
}

export class PromoCapError extends Error {
  readonly conflict = "promo" as const;
  constructor(message = PROMO_CAP_MESSAGE) {
    super(message);
    this.name = "PromoCapError";
  }
}

export function ticketOccupiesSeat(status: string | null | undefined): boolean {
  const normalized = (status ?? "valid").trim().toLowerCase();
  return !(INACTIVE_TICKET_STATUSES as readonly string[]).includes(normalized);
}

export function activeTicketStatusSql(status: SQL): SQL {
  return sql`${status} not in ('void', 'canceled', 'cancelled', 'refunded')`;
}

/**
 * Unlimited when maxUses is null or not positive, matching applyPromoCodeDiscount.
 * A redemption of `uses` fits only when currentUses + uses does not pass the cap.
 */
export function canRedeemPromoUses(input: {
  maxUses: number | null;
  currentUses: number;
  uses: number;
}): boolean {
  const uses = Math.floor(input.uses);
  if (uses <= 0) return true;
  if (input.maxUses == null || input.maxUses <= 0) return true;
  const current = Number.isFinite(input.currentUses) ? input.currentUses : 0;
  return current + uses <= input.maxUses;
}

/** SQL twin of canRedeemPromoUses. Evaluated inside the UPDATE so two checkouts cannot both pass. */
export function promoWithinCap(additionalUses: number): SQL {
  return sql`(
    ${schema.promoCodes.maxUses} is null
    or ${schema.promoCodes.maxUses} <= 0
    or coalesce(${schema.promoCodes.currentUses}, 0) + ${additionalUses} <= ${schema.promoCodes.maxUses}
  )`;
}

type PromoWriter = {
  update: OpenBackstageDb["update"];
};

export async function redeemPromoUses(
  tx: PromoWriter,
  input: { organizationId: number; promoCodeId: number; uses: number }
): Promise<void> {
  if (input.uses <= 0) return;
  const updated = await tx
    .update(schema.promoCodes)
    .set({
      currentUses: sql`coalesce(${schema.promoCodes.currentUses}, 0) + ${input.uses}`,
    })
    .where(
      and(
        eq(schema.promoCodes.organizationId, input.organizationId),
        eq(schema.promoCodes.id, input.promoCodeId),
        promoWithinCap(input.uses)
      )
    )
    .returning({ id: schema.promoCodes.id });
  if (updated.length === 0) throw new PromoCapError();
}

function errorChain(error: unknown): object[] {
  const seen = new Set<unknown>();
  const chain: object[] = [];
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    const cause = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
    current = cause;
  }
  return chain;
}

function readString(error: object, key: string): string | undefined {
  if (!(key in error)) return undefined;
  const value = (error as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

export function isUniqueViolation(error: unknown): boolean {
  return errorChain(error).some((item) => readString(item, "code") === "23505");
}

export function postgresConstraintName(error: unknown): string | undefined {
  for (const item of errorChain(error)) {
    const named = readString(item, "constraint");
    if (named) return named;
    const message = readString(item, "message") || "";
    const match = message.match(/constraint "([^"]+)"/i);
    if (match) return match[1];
  }
  return undefined;
}

export function isSeatDoubleBookError(error: unknown): boolean {
  if (error instanceof SeatConflictError) return true;
  return isUniqueViolation(error) && postgresConstraintName(error) === TICKETS_ACTIVE_SEAT_INDEX;
}

export function isSeatIdentityConflict(error: unknown): boolean {
  return isUniqueViolation(error) && postgresConstraintName(error) === SEATS_VENUE_IDENTITY_INDEX;
}

export function ticketingConflictFromError(
  error: unknown
): { conflict: TicketingConflict; error: string } | null {
  if (error instanceof PromoCapError) {
    return { conflict: "promo", error: error.message };
  }
  if (isSeatDoubleBookError(error)) {
    return {
      conflict: "seat",
      error: error instanceof SeatConflictError ? error.message : SEAT_CONFLICT_MESSAGE,
    };
  }
  return null;
}
