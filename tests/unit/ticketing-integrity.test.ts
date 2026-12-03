import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableName } from "drizzle-orm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import * as schema from "../../db/schema/index.ts";
import {
  isSeatUnavailable,
  resolvePerformanceSeatAvailability,
  venueSeatEffect,
} from "../../app/lib/seat-picker-helpers.ts";
import {
  canRedeemPromoUses,
  INACTIVE_TICKET_STATUSES,
  isSeatDoubleBookError,
  isSeatIdentityConflict,
  PromoCapError,
  SEATS_ORG_VENUE_INDEX,
  SEATS_VENUE_IDENTITY_INDEX,
  SeatConflictError,
  TICKETS_ACTIVE_SEAT_INDEX,
  TICKETS_PERFORMANCE_STATUS_INDEX,
  TICKET_ORDERS_PROMO_CODE_INDEX,
  ticketOccupiesSeat,
  ticketingConflictFromError,
} from "../../app/lib/ticketing-integrity.ts";

const dialect = new PgDialect();

function sqlText(value: { queryChunks?: unknown } | undefined): string {
  if (!value) return "";
  try {
    return dialect.sqlToQuery(value as never).sql;
  } catch {
    return "";
  }
}

describe("per-performance seat availability", () => {
  it("keeps seats.status as venue state and reads sold/held from the performance", () => {
    assert.equal(venueSeatEffect("ADA"), "ada");
    assert.equal(venueSeatEffect("accessible"), "ada");
    assert.equal(venueSeatEffect("Disabled"), "blocked");
    assert.equal(venueSeatEffect("obstructed"), "blocked");
    assert.equal(venueSeatEffect("house hold"), "blocked");
    assert.equal(venueSeatEffect("Available"), "available");
    assert.equal(venueSeatEffect("vip"), "available");
    assert.equal(venueSeatEffect("held"), "available");
    assert.equal(venueSeatEffect("sold"), "available");

    assert.equal(
      resolvePerformanceSeatAvailability({
        venueStatus: "available",
        soldForPerformance: true,
        heldForPerformance: false,
      }),
      "taken"
    );
    assert.equal(
      resolvePerformanceSeatAvailability({
        venueStatus: "held",
        soldForPerformance: false,
        heldForPerformance: true,
      }),
      "held"
    );
    assert.equal(
      resolvePerformanceSeatAvailability({
        venueStatus: "ada",
        soldForPerformance: false,
        heldForPerformance: false,
      }),
      "ada"
    );
    assert.equal(
      resolvePerformanceSeatAvailability({
        venueStatus: "held",
        soldForPerformance: false,
        heldForPerformance: false,
      }),
      "available"
    );
    assert.equal(
      resolvePerformanceSeatAvailability({
        venueStatus: "obstructed",
        soldForPerformance: true,
        heldForPerformance: true,
      }),
      "taken"
    );
    assert.equal(isSeatUnavailable("blocked"), true);
    assert.equal(isSeatUnavailable("ada"), false);
  });

  it("treats void, canceled, and refunded tickets as not occupying a seat", () => {
    assert.equal(ticketOccupiesSeat("valid"), true);
    assert.equal(ticketOccupiesSeat("checked_in"), true);
    assert.equal(ticketOccupiesSeat("CHECKED_IN"), true);
    for (const status of INACTIVE_TICKET_STATUSES) {
      assert.equal(ticketOccupiesSeat(status), false);
    }
    assert.equal(ticketOccupiesSeat("voided"), true);
  });
});

describe("double-booking and seat identity constraints", () => {
  it("defines a partial unique index for active tickets on a performance seat", () => {
    const config = getTableConfig(schema.tickets);
    const index = config.indexes.find((item) => item.config.name === TICKETS_ACTIVE_SEAT_INDEX);
    assert.ok(index);
    assert.equal(index.config.unique, true);
    const where = sqlText(index.config.where).toLowerCase();
    assert.match(where, /seat_id/);
    assert.match(where, /is not null/);
    assert.match(where, /status/);
    for (const status of INACTIVE_TICKET_STATUSES) {
      assert.match(where, new RegExp(status));
    }
    assert.ok(
      config.indexes.some((item) => item.config.name === TICKETS_PERFORMANCE_STATUS_INDEX && !item.config.unique)
    );
  });

  it("keeps the venue seat lookup index and rejects duplicate seat identity", () => {
    const config = getTableConfig(schema.seats);
    assert.ok(config.indexes.some((item) => item.config.name === SEATS_ORG_VENUE_INDEX && !item.config.unique));
    const index = config.indexes.find((item) => item.config.name === SEATS_VENUE_IDENTITY_INDEX);
    assert.ok(index);
    assert.equal(index.config.unique, true);
    const columns = index.config.columns.map((column) => sqlText(column as never).toLowerCase()).join(" | ");
    assert.match(columns, /lower\(trim\(coalesce\(/);
    assert.match(columns, /section/);
    assert.match(columns, /row_label/);
    assert.match(columns, /seat_number/);
    const where = sqlText(index.config.where).toLowerCase();
    assert.match(where, /venue_id/);
    assert.match(where, /is not null/);
  });

  it("maps the active-seat unique violation to a seat conflict and leaves other unique errors alone", () => {
    const seatError = { code: "23505", constraint: TICKETS_ACTIVE_SEAT_INDEX };
    assert.equal(isSeatDoubleBookError(seatError), true);
    assert.deepEqual(ticketingConflictFromError({ cause: seatError }), {
      conflict: "seat",
      error: new SeatConflictError().message,
    });
    assert.equal(isSeatDoubleBookError({ code: "23505", constraint: "tickets_org_code_uidx" }), false);
    assert.equal(
      isSeatDoubleBookError(
        new Error(`duplicate key value violates unique constraint "${TICKETS_ACTIVE_SEAT_INDEX}"`)
      ),
      false
    );
    const wrapped = new Error("Failed query");
    (wrapped as Error & { cause?: unknown }).cause = new Error(
      `duplicate key value violates unique constraint "${TICKETS_ACTIVE_SEAT_INDEX}"`
    );
    (wrapped.cause as { code?: string }).code = "23505";
    assert.equal(isSeatDoubleBookError(wrapped), true);
    assert.equal(isSeatIdentityConflict({ code: "23505", constraint: SEATS_VENUE_IDENTITY_INDEX }), true);
    assert.equal(ticketingConflictFromError(new PromoCapError())?.conflict, "promo");
  });
});

describe("promo code foreign key and usage cap", () => {
  it("references promo_codes and indexes promo_code_id", () => {
    const config = getTableConfig(schema.ticketOrders);
    const promoFk = config.foreignKeys.find((fk) =>
      fk.reference().columns.some((column) => column.name === "promo_code_id")
    );
    assert.ok(promoFk);
    assert.equal(promoFk.onDelete, "set null");
    assert.equal(getTableName(promoFk.reference().foreignTable), "promo_codes");
    assert.ok(config.indexes.some((item) => item.config.name === TICKET_ORDERS_PROMO_CODE_INDEX));
    const checkNames = config.checks.map((check) => check.name);
    assert.ok(checkNames.includes("ticket_orders_quantity_nonnegative"));
    assert.ok(checkNames.includes("ticket_orders_unit_price_cents_nonnegative"));
    assert.ok(checkNames.includes("ticket_orders_total_cents_nonnegative"));
    const promoChecks = getTableConfig(schema.promoCodes).checks.map((check) => check.name);
    assert.ok(promoChecks.includes("promo_codes_current_uses_nonnegative"));
    assert.ok(promoChecks.includes("promo_codes_max_uses_nonnegative"));
  });

  it("refuses a redemption that would pass max_uses and allows an unlimited code", () => {
    assert.equal(canRedeemPromoUses({ maxUses: 2, currentUses: 1, uses: 1 }), true);
    assert.equal(canRedeemPromoUses({ maxUses: 2, currentUses: 2, uses: 1 }), false);
    assert.equal(canRedeemPromoUses({ maxUses: 2, currentUses: 1, uses: 2 }), false);
    assert.equal(canRedeemPromoUses({ maxUses: null, currentUses: 50, uses: 1 }), true);
    assert.equal(canRedeemPromoUses({ maxUses: 0, currentUses: 9, uses: 1 }), true);
    assert.equal(canRedeemPromoUses({ maxUses: 1, currentUses: 0, uses: 0 }), true);
  });

  it("redeems promo uses with a conditional update inside checkout and fulfillment", () => {
    const integrity = readFileSync(new URL("../../app/lib/ticketing-integrity.ts", import.meta.url), "utf8");
    assert.match(integrity, /coalesce\(\$\{schema\.promoCodes\.currentUses\}, 0\) \+ \$\{additionalUses\}/);
    assert.match(integrity, /\$\{schema\.promoCodes\.maxUses\} <= 0/);
    const fulfill = readFileSync(new URL("../../app/lib/db/tickets-repo.ts", import.meta.url), "utf8");
    const door = readFileSync(new URL("../../app/lib/db/phase2-repo.ts", import.meta.url), "utf8");
    const checkout = readFileSync(new URL("../../app/api/tickets/checkout/route.ts", import.meta.url), "utf8");
    assert.match(fulfill, /redeemPromoUses/);
    assert.match(door, /redeemPromoUses/);
    assert.match(checkout, /status: compOrder\.conflict \? 409 : 400/);
    assert.match(checkout, /status: 409/);
    const migration = readFileSync(
      new URL("../../drizzle/0003_ticketing_seating_constraints.sql", import.meta.url),
      "utf8"
    );
    assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS "tickets_active_performance_seat_uidx"/);
    assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS "seats_venue_identity_uidx"/);
    assert.match(migration, /lower\(trim\(coalesce\("section", ''\)\)\)/);
    assert.match(migration, /lower\(trim\(coalesce\("row_label", ''\)\)\)/);
    assert.match(migration, /lower\(trim\(coalesce\("seat_number"::text, ''\)\)\)/);
    assert.match(migration, /ON DELETE SET NULL/);
    assert.match(migration, /IF NOT EXISTS \(\s*SELECT 1 FROM pg_constraint WHERE conname = 'promo_codes_current_uses_nonnegative'/);
  });
});
