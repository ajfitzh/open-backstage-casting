import { sql } from "drizzle-orm";
import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  timestamp,
  date,
  jsonb,
  index,
  uniqueIndex,
  check,
  customType,
} from "drizzle-orm/pg-core";
import { organizations, people } from "./core.ts";
import { productions } from "./productions.ts";
import { garmentInventory, techEquipment } from "./wardrobe-academy.ts";

const daterange = customType<{ data: string }>({
  dataType() {
    return "daterange";
  },
});

export const propInventory = pgTable(
  "prop_inventory",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    qrCodeValue: text("qr_code_value"),
    name: text("name").notNull(),
    category: text("category"),
    binLocation: text("bin_location"),
    photoUrl: text("photo_url"),
    isSerialized: boolean("is_serialized").notNull().default(true),
    quantityTotal: integer("quantity_total").notNull().default(1),
    replacementValueCents: integer("replacement_value_cents"),
    status: text("status").notNull().default("Available"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("prop_inventory_org_sku_uidx").on(table.organizationId, table.sku),
    index("prop_inventory_org_idx").on(table.organizationId),
    index("prop_inventory_org_cat_idx").on(table.organizationId, table.category),
    check(
      "prop_qty_chk",
      sql`${table.quantityTotal} >= 1 AND (NOT ${table.isSerialized} OR ${table.quantityTotal} = 1)`
    ),
    check(
      "prop_replacement_value_chk",
      sql`${table.replacementValueCents} IS NULL OR ${table.replacementValueCents} >= 0`
    ),
  ]
);

export const rentalCustomers = pgTable(
  "rental_customers",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    customerType: text("customer_type").notNull(),
    contactName: text("contact_name"),
    contactEmail: text("contact_email"),
    contactPhone: text("contact_phone"),
    billingAddress: text("billing_address"),
    taxExempt: boolean("tax_exempt").notNull().default(false),
    taxExemptCert: text("tax_exempt_cert"),
    taxExemptExpires: date("tax_exempt_expires", { mode: "string" }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("rental_customers_org_idx").on(table.organizationId),
    check(
      "rc_customer_type_chk",
      sql`${table.customerType} IN ('school', 'theater', 'church', 'individual', 'other')`
    ),
    check(
      "rc_tax_exempt_chk",
      sql`NOT ${table.taxExempt} OR ${table.taxExemptCert} IS NOT NULL`
    ),
  ]
);

export const rentalItemRates = pgTable(
  "rental_item_rates",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    itemType: text("item_type").notNull(),
    category: text("category"),
    dailyCents: integer("daily_cents"),
    weeklyCents: integer("weekly_cents"),
    flatCents: integer("flat_cents"),
    depositCents: integer("deposit_cents").notNull().default(0),
    bufferDays: integer("buffer_days").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("rental_item_rates_org_type_category_idx").on(
      table.organizationId,
      table.itemType,
      table.category
    ),
    check(
      "rir_item_type_chk",
      sql`${table.itemType} IN ('garment', 'tech', 'prop')`
    ),
    check(
      "rir_rates_chk",
      sql`num_nonnulls(${table.dailyCents}, ${table.weeklyCents}, ${table.flatCents}) >= 1`
    ),
    check(
      "rir_cents_chk",
      sql`(${table.dailyCents} IS NULL OR ${table.dailyCents} >= 0) AND (${table.weeklyCents} IS NULL OR ${table.weeklyCents} >= 0) AND (${table.flatCents} IS NULL OR ${table.flatCents} >= 0) AND ${table.depositCents} >= 0`
    ),
    check("rir_buffer_chk", sql`${table.bufferDays} >= 0`),
  ]
);

export const rentalOrders = pgTable(
  "rental_orders",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull(),
    orderKind: text("order_kind").notNull(),
    customerId: integer("customer_id").references(() => rentalCustomers.id, {
      onDelete: "restrict",
    }),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "set null",
    }),
    borrowerPersonId: integer("borrower_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("draft"),
    pickupOn: date("pickup_on", { mode: "string" }),
    dueOn: date("due_on", { mode: "string" }),
    returnedOn: date("returned_on", { mode: "string" }),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    discountCents: integer("discount_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    damageFeeCents: integer("damage_fee_cents").notNull().default(0),
    depositCents: integer("deposit_cents").notNull().default(0),
    depositStatus: text("deposit_status").notNull().default("none"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    notes: text("notes"),
    createdBy: integer("created_by").references(() => people.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("rental_orders_org_order_number_uidx").on(
      table.organizationId,
      table.orderNumber
    ),
    uniqueIndex("rental_orders_stripe_payment_intent_uidx")
      .on(table.stripePaymentIntentId)
      .where(sql`${table.stripePaymentIntentId} IS NOT NULL`),
    index("rental_orders_org_idx").on(table.organizationId),
    index("rental_orders_customer_idx").on(table.customerId),
    index("rental_orders_production_idx").on(table.productionId),
    check(
      "ro_kind_chk",
      sql`${table.orderKind} IN ('external', 'internal')`
    ),
    check(
      "ro_status_chk",
      sql`${table.status} IN ('draft', 'reserved', 'checked_out', 'returned', 'closed', 'cancelled')`
    ),
    check(
      "ro_deposit_status_chk",
      sql`${table.depositStatus} IN ('none', 'pending', 'held', 'refunded', 'applied', 'forfeited')`
    ),
    check(
      "ro_money_chk",
      sql`${table.subtotalCents} >= 0 AND ${table.discountCents} >= 0 AND ${table.taxCents} >= 0 AND ${table.damageFeeCents} >= 0 AND ${table.depositCents} >= 0`
    ),
    check("ro_dates_chk", sql`${table.dueOn} >= ${table.pickupOn}`),
    check(
      "ro_party_chk",
      sql`(${table.orderKind} = 'external' AND ${table.customerId} IS NOT NULL AND ${table.productionId} IS NULL) OR (${table.orderKind} = 'internal' AND ${table.productionId} IS NOT NULL AND ${table.customerId} IS NULL)`
    ),
  ]
);

export const rentalOrderItems = pgTable(
  "rental_order_items",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    orderId: integer("order_id")
      .notNull()
      .references(() => rentalOrders.id, { onDelete: "cascade" }),
    garmentId: integer("garment_id").references(() => garmentInventory.id, {
      onDelete: "restrict",
    }),
    techId: integer("tech_id").references(() => techEquipment.id, {
      onDelete: "restrict",
    }),
    propId: integer("prop_id").references(() => propInventory.id, {
      onDelete: "restrict",
    }),
    quantity: integer("quantity").notNull().default(1),
    rateBasis: text("rate_basis").notNull(),
    unitRateCents: integer("unit_rate_cents").notNull().default(0),
    lineTotalCents: integer("line_total_cents").notNull().default(0),
    startOn: date("start_on", { mode: "string" }).notNull(),
    endOn: date("end_on", { mode: "string" }).notNull(),
    bufferDays: integer("buffer_days").notNull().default(0),
    holdRange: daterange("hold_range")
      .generatedAlwaysAs(
        sql`daterange(start_on, end_on + buffer_days + 1, '[)')`
      )
      .notNull(),
    active: boolean("active").notNull().default(true),
    checkedOutAt: timestamp("checked_out_at", { withTimezone: true }),
    checkedOutBy: integer("checked_out_by").references(() => people.id, {
      onDelete: "set null",
    }),
    checkoutCondition: text("checkout_condition"),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    returnedBy: integer("returned_by").references(() => people.id, {
      onDelete: "set null",
    }),
    returnCondition: text("return_condition"),
    quantityReturned: integer("quantity_returned"),
    quantityDamaged: integer("quantity_damaged").notNull().default(0),
    damageNotes: text("damage_notes"),
    cleaningNotes: text("cleaning_notes"),
    damageFeeCents: integer("damage_fee_cents").notNull().default(0),
    cleaningFeeCents: integer("cleaning_fee_cents").notNull().default(0),
    conditionPhotoUrls: jsonb("condition_photo_urls")
      .$type<string[]>()
      .notNull()
      .default([]),
  },
  (table) => [
    index("rental_order_items_org_idx").on(table.organizationId),
    index("rental_order_items_order_idx").on(table.orderId),
    index("rental_order_items_garment_idx").on(table.garmentId),
    index("rental_order_items_tech_idx").on(table.techId),
    index("rental_order_items_prop_idx").on(table.propId),
    index("rental_order_items_prop_hold_gist")
      .using("gist", table.propId, table.holdRange)
      .where(sql`${table.propId} IS NOT NULL AND ${table.active}`),
    check("roi_quantity_chk", sql`${table.quantity} >= 1`),
    check(
      "roi_rate_basis_chk",
      sql`${table.rateBasis} IN ('daily', 'weekly', 'flat', 'internal')`
    ),
    check(
      "roi_money_chk",
      sql`${table.unitRateCents} >= 0 AND ${table.lineTotalCents} >= 0 AND ${table.damageFeeCents} >= 0 AND ${table.cleaningFeeCents} >= 0`
    ),
    check(
      "roi_internal_rate_chk",
      sql`${table.rateBasis} <> 'internal' OR (${table.unitRateCents} = 0 AND ${table.lineTotalCents} = 0)`
    ),
    check("roi_dates_chk", sql`${table.endOn} >= ${table.startOn}`),
    check("roi_buffer_chk", sql`${table.bufferDays} >= 0`),
    check(
      "roi_one_item_chk",
      sql`num_nonnulls(${table.garmentId}, ${table.techId}, ${table.propId}) = 1`
    ),
    check(
      "roi_serial_qty_chk",
      sql`${table.propId} IS NOT NULL OR ${table.quantity} = 1`
    ),
    check(
      "roi_checkout_condition_chk",
      sql`${table.checkoutCondition} IS NULL OR ${table.checkoutCondition} IN ('new', 'good', 'fair', 'worn')`
    ),
    check(
      "roi_return_condition_chk",
      sql`${table.returnCondition} IS NULL OR ${table.returnCondition} IN ('good', 'fair', 'worn', 'damaged', 'needs_cleaning', 'lost')`
    ),
    check(
      "roi_checkout_chk",
      sql`(${table.checkedOutAt} IS NULL AND ${table.checkoutCondition} IS NULL) OR (${table.checkedOutAt} IS NOT NULL AND ${table.checkoutCondition} IS NOT NULL)`
    ),
    check(
      "roi_return_chk",
      sql`${table.quantityDamaged} >= 0 AND ${table.quantityDamaged} <= ${table.quantity} AND (${table.quantityReturned} IS NULL OR (${table.quantityReturned} >= 0 AND ${table.quantityReturned} <= ${table.quantity} AND ${table.quantityDamaged} <= ${table.quantityReturned})) AND (${table.quantityReturned} IS NOT NULL OR ${table.quantityDamaged} = 0) AND (${table.returnedAt} IS NULL OR (${table.returnCondition} IS NOT NULL AND ${table.quantityReturned} IS NOT NULL)) AND (${table.returnCondition} IS NULL OR ${table.returnedAt} IS NOT NULL)`
    ),
  ]
);
