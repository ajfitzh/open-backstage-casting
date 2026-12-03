import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableColumns, getTableName } from "drizzle-orm";
import { PgDialect, getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "../../db/schema/index.ts";
import {
  addIsoDays,
  checkCustomerType,
  checkItemRate,
  checkPropQuantity,
  checkRentalOrder,
  checkRentalOrderItem,
  checkReplacementValue,
  checkTaxExempt,
  countPresentItemIds,
  evaluateBulkPropHold,
  hasSerializedHoldConflict,
  rangesOverlap,
  rentalHoldRange,
  type HeldLine,
  type RentalLineInput,
  type RentalOrderParty,
} from "../../db/rentals-rules.ts";

const dialect = new PgDialect();

function columnNames(table: Parameters<typeof getTableColumns>[0]): string[] {
  return Object.keys(getTableColumns(table)).sort();
}

function checkNames(table: Parameters<typeof getTableConfig>[0]): string[] {
  return getTableConfig(table).checks.map((item) => item.name).sort();
}

function foreignKey(table: Parameters<typeof getTableConfig>[0], column: string) {
  return getTableConfig(table).foreignKeys.find((item) =>
    item.reference().columns.some((col) => col.name === column)
  );
}

function orderParty(overrides: Partial<RentalOrderParty> = {}): RentalOrderParty {
  return {
    orderKind: "external",
    customerId: 1,
    productionId: null,
    pickupOn: "2026-12-01",
    dueOn: "2026-12-05",
    subtotalCents: 0,
    discountCents: 0,
    taxCents: 0,
    damageFeeCents: 0,
    depositCents: 0,
    status: "draft",
    depositStatus: "none",
    ...overrides,
  };
}

function line(overrides: Partial<RentalLineInput> = {}): RentalLineInput {
  return {
    garmentId: 1,
    techId: null,
    propId: null,
    quantity: 1,
    rateBasis: "daily",
    unitRateCents: 1000,
    lineTotalCents: 5000,
    startOn: "2026-12-01",
    endOn: "2026-12-05",
    bufferDays: 0,
    checkedOutAt: null,
    checkoutCondition: null,
    returnedAt: null,
    returnCondition: null,
    quantityReturned: null,
    quantityDamaged: 0,
    damageFeeCents: 0,
    cleaningFeeCents: 0,
    ...overrides,
  };
}

function held(overrides: Partial<HeldLine> = {}): HeldLine {
  return {
    id: 1,
    garmentId: null,
    techId: null,
    propId: null,
    quantity: 1,
    active: true,
    startOn: "2026-12-01",
    endOn: "2026-12-05",
    bufferDays: 0,
    ...overrides,
  };
}

const migrationSql = readFileSync(
  new URL("../../drizzle/0004_rentals_phase1.sql", import.meta.url),
  "utf8"
);

describe("phase 1 rental Drizzle schema", () => {
  it("adds prop inventory with no scene or script link", () => {
    assert.equal(getTableName(schema.propInventory), "prop_inventory");
    assert.deepEqual(columnNames(schema.propInventory), [
      "binLocation",
      "category",
      "createdAt",
      "id",
      "isSerialized",
      "name",
      "notes",
      "organizationId",
      "photoUrl",
      "qrCodeValue",
      "quantityTotal",
      "replacementValueCents",
      "sku",
      "status",
      "updatedAt",
    ]);
    for (const forbidden of ["sceneId", "scriptId", "scriptVersionId", "productionId"]) {
      assert.equal(
        forbidden in getTableColumns(schema.propInventory),
        false,
        forbidden
      );
    }
    assert.deepEqual(checkNames(schema.propInventory), [
      "prop_qty_chk",
      "prop_replacement_value_chk",
    ]);
  });

  it("keeps garments and tech equipment serialized and adds rentable value columns", () => {
    for (const table of [schema.garmentInventory, schema.techEquipment]) {
      const columns = getTableColumns(table);
      assert.equal(columns.isRentable.notNull, true);
      assert.equal(columns.replacementValueCents.notNull, false);
      assert.equal(columns.replacementValueCents.columnType, "PgInteger");
    }
    assert.ok(checkNames(schema.garmentInventory).includes("garment_replacement_value_chk"));
    assert.ok(checkNames(schema.techEquipment).includes("tech_replacement_value_chk"));
    assert.equal("quantityTotal" in getTableColumns(schema.garmentInventory), false);
    assert.equal("isSerialized" in getTableColumns(schema.techEquipment), false);
  });

  it("leaves venue rental_rates on real currency columns", () => {
    const columns = getTableColumns(schema.rentalRates);
    assert.equal(columns.flatRate.columnType, "PgReal");
    assert.equal(columns.hourlyRate.columnType, "PgReal");
    assert.equal(columns.weekendRate.columnType, "PgReal");
    assert.equal("dailyCents" in columns, false);
    assert.equal("depositCents" in columns, false);
  });

  it("defines rental customers, item rates, orders, and lines in integer cents", () => {
    assert.deepEqual(columnNames(schema.rentalCustomers), [
      "billingAddress",
      "contactEmail",
      "contactName",
      "contactPhone",
      "createdAt",
      "customerType",
      "id",
      "name",
      "notes",
      "organizationId",
      "taxExempt",
      "taxExemptCert",
      "taxExemptExpires",
      "updatedAt",
    ]);
    assert.deepEqual(columnNames(schema.rentalItemRates), [
      "active",
      "bufferDays",
      "category",
      "createdAt",
      "dailyCents",
      "depositCents",
      "flatCents",
      "id",
      "itemType",
      "organizationId",
      "updatedAt",
      "weeklyCents",
    ]);
    assert.deepEqual(columnNames(schema.rentalOrders), [
      "borrowerPersonId",
      "createdAt",
      "createdBy",
      "customerId",
      "damageFeeCents",
      "depositCents",
      "depositStatus",
      "discountCents",
      "dueOn",
      "id",
      "notes",
      "orderKind",
      "orderNumber",
      "organizationId",
      "pickupOn",
      "productionId",
      "returnedOn",
      "status",
      "stripePaymentIntentId",
      "subtotalCents",
      "taxCents",
      "updatedAt",
    ]);
    assert.deepEqual(columnNames(schema.rentalOrderItems), [
      "active",
      "bufferDays",
      "checkedOutAt",
      "checkedOutBy",
      "checkoutCondition",
      "cleaningFeeCents",
      "cleaningNotes",
      "conditionPhotoUrls",
      "damageFeeCents",
      "damageNotes",
      "endOn",
      "garmentId",
      "holdRange",
      "id",
      "lineTotalCents",
      "orderId",
      "organizationId",
      "propId",
      "quantity",
      "quantityDamaged",
      "quantityReturned",
      "rateBasis",
      "returnCondition",
      "returnedAt",
      "returnedBy",
      "startOn",
      "techId",
      "unitRateCents",
    ]);

    const holdRange = getTableColumns(schema.rentalOrderItems).holdRange;
    assert.equal(holdRange.getSQLType(), "daterange");
    assert.equal(holdRange.notNull, true);
    assert.equal(holdRange.generated?.type, "always");
    assert.equal(holdRange.generated?.mode, "stored");
    assert.match(
      dialect.sqlToQuery(holdRange.generated!.as as never).sql,
      /daterange\(start_on, end_on \+ buffer_days \+ 1, '\[\)'\)/
    );

    const integerColumns = [
      getTableColumns(schema.rentalItemRates).dailyCents,
      getTableColumns(schema.rentalItemRates).weeklyCents,
      getTableColumns(schema.rentalItemRates).flatCents,
      getTableColumns(schema.rentalItemRates).depositCents,
      getTableColumns(schema.rentalOrders).subtotalCents,
      getTableColumns(schema.rentalOrders).depositCents,
      getTableColumns(schema.rentalOrderItems).unitRateCents,
      getTableColumns(schema.rentalOrderItems).lineTotalCents,
      getTableColumns(schema.rentalOrderItems).damageFeeCents,
      getTableColumns(schema.rentalOrderItems).cleaningFeeCents,
      getTableColumns(schema.propInventory).replacementValueCents,
    ];
    for (const column of integerColumns) {
      assert.equal(column.columnType, "PgInteger", column.name);
    }
  });

  it("uses one typed foreign key per line and the approved delete actions", () => {
    const expectations: Array<[Parameters<typeof getTableConfig>[0], string, string, string]> = [
      [schema.propInventory, "organization_id", "organizations", "cascade"],
      [schema.rentalCustomers, "organization_id", "organizations", "cascade"],
      [schema.rentalOrders, "customer_id", "rental_customers", "restrict"],
      [schema.rentalOrders, "production_id", "productions", "set null"],
      [schema.rentalOrders, "borrower_person_id", "people", "set null"],
      [schema.rentalOrders, "created_by", "people", "set null"],
      [schema.rentalOrderItems, "order_id", "rental_orders", "cascade"],
      [schema.rentalOrderItems, "garment_id", "garment_inventory", "restrict"],
      [schema.rentalOrderItems, "tech_id", "tech_equipment", "restrict"],
      [schema.rentalOrderItems, "prop_id", "prop_inventory", "restrict"],
      [schema.rentalOrderItems, "checked_out_by", "people", "set null"],
      [schema.rentalOrderItems, "returned_by", "people", "set null"],
    ];
    for (const [table, column, target, onDelete] of expectations) {
      const key = foreignKey(table, column);
      assert.ok(key, `${getTableName(table)}.${column}`);
      assert.equal(key.onDelete, onDelete, column);
      assert.equal(getTableName(key.reference().foreignTable), target, column);
    }
    assert.ok(checkNames(schema.rentalOrderItems).includes("roi_one_item_chk"));
  });

  it("indexes order lines and the partial prop hold range", () => {
    const indexes = getTableConfig(schema.rentalOrderItems).indexes;
    const names = indexes.map((item) => item.config.name);
    for (const name of [
      "rental_order_items_order_idx",
      "rental_order_items_garment_idx",
      "rental_order_items_tech_idx",
      "rental_order_items_prop_idx",
      "rental_order_items_prop_hold_gist",
    ]) {
      assert.ok(names.includes(name), name);
    }
    const gist = indexes.find((item) => item.config.name === "rental_order_items_prop_hold_gist");
    assert.equal(gist?.config.method, "gist");
    assert.match(dialect.sqlToQuery(gist!.config.where!).sql, /prop_id/i);
    assert.match(dialect.sqlToQuery(gist!.config.where!).sql, /active/i);

    const stripe = getTableConfig(schema.rentalOrders).indexes.find(
      (item) => item.config.name === "rental_orders_stripe_payment_intent_uidx"
    );
    assert.equal(stripe?.config.unique, true);
    assert.match(
      dialect.sqlToQuery(stripe!.config.where!).sql,
      /stripe_payment_intent_id" IS NOT NULL/i
    );
    const orderNumber = getTableConfig(schema.rentalOrders).indexes.find(
      (item) => item.config.name === "rental_orders_org_order_number_uidx"
    );
    assert.equal(orderNumber?.config.unique, true);
  });
});

describe("phase 1 rental migration SQL", () => {
  it("is the next numbered journal entry and chains to the previous snapshot", () => {
    const journal = JSON.parse(
      readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")
    ) as {
      entries: Array<{ idx: number; tag: string; breakpoints: boolean }>;
    };
    assert.equal(journal.entries[3]?.idx, 3);
    assert.equal(journal.entries[3]?.tag, "0003_ticketing_seating_constraints");
    assert.equal(journal.entries[4]?.idx, 4);
    assert.equal(journal.entries[4]?.tag, "0004_rentals_phase1");
    assert.equal(journal.entries[4]?.breakpoints, true);
    const previous = JSON.parse(
      readFileSync(new URL("../../drizzle/meta/0003_snapshot.json", import.meta.url), "utf8")
    ) as { id: string };
    const current = JSON.parse(
      readFileSync(new URL("../../drizzle/meta/0004_snapshot.json", import.meta.url), "utf8")
    ) as { prevId: string };
    assert.equal(current.prevId, previous.id);
  });

  it("installs btree_gist, exclusion constraints, and the bulk quantity trigger", () => {
    assert.match(migrationSql, /CREATE EXTENSION IF NOT EXISTS btree_gist;/);
    assert.match(
      migrationSql,
      /EXCLUDE USING gist \("garment_id" WITH =, "hold_range" WITH &&\) WHERE \("garment_id" IS NOT NULL AND "active"\)/
    );
    assert.match(
      migrationSql,
      /EXCLUDE USING gist \("tech_id" WITH =, "hold_range" WITH &&\) WHERE \("tech_id" IS NOT NULL AND "active"\)/
    );
    assert.doesNotMatch(migrationSql, /EXCLUDE\s+USING\s+gist\s*\(\s*"prop_id"/i);
    assert.match(migrationSql, /CREATE OR REPLACE FUNCTION rental_check_bulk_qty\(\)/);
    assert.match(migrationSql, /FOR UPDATE;/);
    assert.match(migrationSql, /ERRCODE = '23P01'/);
    assert.match(migrationSql, /COALESCE\(SUM\(quantity\), 0\)/);
    assert.match(migrationSql, /prop_serialized AND NEW\.quantity IS DISTINCT FROM 1/);
    assert.match(migrationSql, /hold_range && new_range/);
    assert.match(
      migrationSql,
      /daterange\(NEW\.start_on, \(NEW\.end_on \+ NEW\.buffer_days \+ 1\), '\[\)'\)/
    );
    assert.match(
      migrationSql,
      /BEFORE INSERT OR UPDATE OF quantity, start_on, end_on, buffer_days, hold_range, active, prop_id/
    );
    assert.match(migrationSql, /CREATE INDEX "rental_order_items_prop_hold_gist" ON "rental_order_items" USING gist/);
    assert.match(migrationSql, /CHECK \(num_nonnulls\("rental_item_rates"\."daily_cents", "rental_item_rates"\."weekly_cents", "rental_item_rates"\."flat_cents"\) >= 1\)/);
    assert.match(migrationSql, /CHECK \(num_nonnulls\("rental_order_items"\."garment_id", "rental_order_items"\."tech_id", "rental_order_items"\."prop_id"\) = 1\)/);
    assert.match(migrationSql, /CHECK \("prop_inventory"\."quantity_total" >= 1 AND \(NOT "prop_inventory"\."is_serialized" OR "prop_inventory"\."quantity_total" = 1\)\)/);
    assert.match(migrationSql, /"order_kind" = 'external' AND "rental_orders"\."customer_id" IS NOT NULL AND "rental_orders"\."production_id" IS NULL/);
    assert.match(migrationSql, /"order_kind" = 'internal' AND "rental_orders"\."production_id" IS NOT NULL AND "rental_orders"\."customer_id" IS NULL/);
    assert.match(migrationSql, /"rate_basis" <> 'internal' OR \("rental_order_items"\."unit_rate_cents" = 0 AND "rental_order_items"\."line_total_cents" = 0\)/);
    assert.match(migrationSql, /WHERE "rental_orders"\."stripe_payment_intent_id" IS NOT NULL/);
  });

  it("does not add deferred script breakdown or production accounting tables", () => {
    for (const forbidden of [
      "script_works",
      "script_versions",
      "script_version_lines",
      "scene_id",
      "chart_of_accounts",
      "journal_entries",
      "general_ledger",
    ]) {
      assert.equal(migrationSql.includes(forbidden), false, forbidden);
    }
  });
});

describe("phase 1 rental constraint helpers", () => {
  it("builds the half-open hold range and treats the buffer day as occupied", () => {
    assert.equal(addIsoDays("2026-12-31", 1), "2027-01-01");
    assert.deepEqual(rentalHoldRange("2026-12-01", "2026-12-05", 1), {
      start: "2026-12-01",
      endExclusive: "2026-12-07",
    });
    assert.deepEqual(rentalHoldRange("2026-12-05", "2026-12-05", 0), {
      start: "2026-12-05",
      endExclusive: "2026-12-06",
    });
    const first = rentalHoldRange("2026-12-01", "2026-12-05", 0);
    const nextDay = rentalHoldRange("2026-12-06", "2026-12-06", 0);
    const bufferedIntoNext = rentalHoldRange("2026-12-01", "2026-12-05", 1);
    assert.equal(rangesOverlap(first, nextDay), false);
    assert.equal(rangesOverlap(bufferedIntoNext, nextDay), true);
    assert.equal(rangesOverlap(first, first), true);
  });

  it("enforces prop quantity, replacement value, tax exemption, and rate cards", () => {
    assert.equal(checkPropQuantity({ isSerialized: true, quantityTotal: 1 }).ok, true);
    assert.equal(checkPropQuantity({ isSerialized: true, quantityTotal: 5 }).ok, false);
    assert.equal(checkPropQuantity({ isSerialized: false, quantityTotal: 20 }).ok, true);
    assert.equal(checkPropQuantity({ isSerialized: false, quantityTotal: 1 }).ok, true);
    assert.equal(checkPropQuantity({ isSerialized: false, quantityTotal: 0 }).ok, false);
    assert.equal(checkReplacementValue(null).ok, true);
    assert.equal(checkReplacementValue(0).ok, true);
    assert.equal(checkReplacementValue(-1).ok, false);
    assert.equal(checkTaxExempt({ taxExempt: false, taxExemptCert: null }).ok, true);
    assert.equal(checkTaxExempt({ taxExempt: true, taxExemptCert: "CERT-9" }).ok, true);
    assert.equal(checkTaxExempt({ taxExempt: true, taxExemptCert: null }).ok, false);
    assert.equal(checkCustomerType("church").ok, true);
    assert.equal(checkCustomerType("festival").ok, false);
    assert.equal(
      checkItemRate({
        itemType: "garment",
        dailyCents: null,
        weeklyCents: null,
        flatCents: null,
        depositCents: 0,
        bufferDays: 0,
      }).ok,
      false
    );
    assert.equal(
      checkItemRate({
        itemType: "prop",
        dailyCents: 500,
        weeklyCents: null,
        flatCents: null,
        depositCents: 0,
        bufferDays: 0,
      }).ok,
      true
    );
    assert.equal(
      checkItemRate({
        itemType: "tech",
        dailyCents: 500,
        weeklyCents: null,
        flatCents: null,
        depositCents: -1,
        bufferDays: 0,
      }).ok,
      false
    );
    assert.equal(
      checkItemRate({
        itemType: "venue",
        dailyCents: 500,
        weeklyCents: null,
        flatCents: null,
        depositCents: 0,
        bufferDays: 0,
      }).ok,
      false
    );
    assert.equal(
      checkItemRate({
        itemType: "garment",
        dailyCents: 500,
        weeklyCents: null,
        flatCents: null,
        depositCents: 0,
        bufferDays: -1,
      }).ok,
      false
    );
  });

  it("separates external customers from internal production loans", () => {
    assert.equal(checkRentalOrder(orderParty()).ok, true);
    assert.equal(
      checkRentalOrder(orderParty({ orderKind: "internal", customerId: null, productionId: 9 })).ok,
      true
    );
    for (const invalid of [
      orderParty({ customerId: null }),
      orderParty({ productionId: 9 }),
      orderParty({ orderKind: "internal", customerId: 1, productionId: 9 }),
      orderParty({ orderKind: "internal", customerId: null, productionId: null }),
      orderParty({ dueOn: "2026-11-30" }),
      orderParty({ discountCents: -1 }),
      orderParty({ status: "lost" }),
      orderParty({ depositStatus: "cashed" }),
      orderParty({ orderKind: "comp" }),
    ]) {
      assert.equal(checkRentalOrder(invalid).ok, false);
    }
    assert.equal(checkRentalOrder(orderParty({ pickupOn: null, dueOn: null })).ok, true);
    assert.equal(
      checkRentalOrder(orderParty({ pickupOn: "2026-12-05", dueOn: "2026-12-05" })).ok,
      true
    );
  });

  it("requires exactly one item id and consistent checkout, price, and return data", () => {
    assert.equal(countPresentItemIds(1, null, null), 1);
    assert.equal(countPresentItemIds(null, null, null), 0);
    assert.equal(countPresentItemIds(1, 2, null), 2);
    assert.equal(checkRentalOrderItem(line()).ok, true);
    assert.equal(checkRentalOrderItem(line({ garmentId: null, propId: 4, quantity: 6 })).ok, true);
    assert.equal(
      checkRentalOrderItem(
        line({
          rateBasis: "internal",
          unitRateCents: 0,
          lineTotalCents: 0,
        })
      ).ok,
      true
    );
    const violations: Array<[Partial<RentalLineInput>, string]> = [
      [{ quantity: 0 }, "roi_quantity_chk"],
      [{ rateBasis: "hourly" }, "roi_rate_basis_chk"],
      [{ unitRateCents: -1 }, "roi_money_chk"],
      [{ rateBasis: "internal", unitRateCents: 100, lineTotalCents: 0 }, "roi_internal_rate_chk"],
      [{ endOn: "2026-11-30" }, "roi_dates_chk"],
      [{ bufferDays: -1 }, "roi_buffer_chk"],
      [{ garmentId: null }, "roi_one_item_chk"],
      [{ garmentId: 1, techId: 2 }, "roi_one_item_chk"],
      [{ quantity: 2 }, "roi_serial_qty_chk"],
      [{ checkoutCondition: "ruined" }, "roi_checkout_condition_chk"],
      [{ returnCondition: "missing" }, "roi_return_condition_chk"],
      [{ checkedOutAt: "2026-12-01T00:00:00Z" }, "roi_checkout_chk"],
      [{ quantityDamaged: 1 }, "roi_return_chk"],
      [
        { returnedAt: "2026-12-06T00:00:00Z", quantityReturned: 1 },
        "roi_return_chk",
      ],
      [
        {
          returnedAt: "2026-12-06T00:00:00Z",
          returnCondition: "damaged",
          quantityReturned: 1,
          quantityDamaged: 2,
        },
        "roi_return_chk",
      ],
    ];
    for (const [overrides, constraint] of violations) {
      const result = checkRentalOrderItem(line(overrides));
      assert.equal(result.ok, false, constraint);
      if (!result.ok) assert.equal(result.constraint, constraint);
    }
    assert.equal(
      checkRentalOrderItem(
        line({
          checkedOutAt: "2026-12-01T00:00:00Z",
          checkoutCondition: "good",
          returnedAt: "2026-12-06T00:00:00Z",
          returnCondition: "needs_cleaning",
          quantityReturned: 1,
          cleaningFeeCents: 250,
        })
      ).ok,
      true
    );
  });

  it("blocks overlapping serialized holds and allows concurrent one-unit bulk prop loans", () => {
    const garment = held({ garmentId: 7 });
    const overlap = held({ id: 2, garmentId: 7, startOn: "2026-12-05", endOn: "2026-12-06" });
    const adjacent = held({ id: 3, garmentId: 7, startOn: "2026-12-06", endOn: "2026-12-07" });
    const otherGarment = held({ id: 4, garmentId: 8, startOn: "2026-12-01", endOn: "2026-12-05" });
    const inactive = held({
      id: 5,
      garmentId: 7,
      active: false,
      startOn: "2026-12-01",
      endOn: "2026-12-05",
    });
    assert.equal(hasSerializedHoldConflict([garment, overlap]), true);
    assert.equal(hasSerializedHoldConflict([garment, adjacent]), false);
    assert.equal(hasSerializedHoldConflict([garment, otherGarment]), false);
    assert.equal(hasSerializedHoldConflict([garment, inactive]), false);
    const tech = held({ techId: 3, endOn: "2026-12-02", bufferDays: 1 });
    const techOverlap = held({ id: 9, techId: 3, startOn: "2026-12-03", endOn: "2026-12-03" });
    assert.equal(hasSerializedHoldConflict([tech, techOverlap]), true);

    const bulk = {
      isSerialized: false,
      quantityTotal: 20,
    };
    const firstUnit = held({ propId: 4, quantity: 1 });
    const secondUnit = held({ id: 2, propId: 4, quantity: 1 });
    assert.deepEqual(
      evaluateBulkPropHold({ ...bulk, line: secondUnit, existing: [firstUnit] }),
      { ok: true }
    );
    const heavy = held({ id: 3, propId: 4, quantity: 19 });
    const over = evaluateBulkPropHold({
      ...bulk,
      line: heavy,
      existing: [firstUnit, secondUnit],
    });
    assert.equal(over.ok, false);
    if (!over.ok) assert.equal(over.code, "23P01");

    const serialized = evaluateBulkPropHold({
      isSerialized: true,
      quantityTotal: 1,
      line: held({ propId: 5, quantity: 2 }),
      existing: [],
    });
    assert.equal(serialized.ok, false);
    if (!serialized.ok) assert.equal(serialized.code, "23514");

    const secondSerialized = evaluateBulkPropHold({
      isSerialized: true,
      quantityTotal: 1,
      line: held({ id: 2, propId: 5, quantity: 1 }),
      existing: [held({ propId: 5, quantity: 1 })],
    });
    assert.equal(secondSerialized.ok, false);
    if (!secondSerialized.ok) assert.equal(secondSerialized.code, "23P01");

    assert.equal(
      evaluateBulkPropHold({
        ...bulk,
        line: held({ propId: null, quantity: 4 }),
        existing: [firstUnit],
      }).ok,
      true
    );
    assert.equal(
      evaluateBulkPropHold({
        ...bulk,
        line: held({ id: 8, propId: 4, quantity: 20, active: false }),
        existing: [firstUnit],
      }).ok,
      true
    );
    assert.equal(
      evaluateBulkPropHold({
        ...bulk,
        line: held({ id: 1, propId: 4, quantity: 20 }),
        existing: [held({ id: 1, propId: 4, quantity: 1 })],
      }).ok,
      true
    );
  });
});
