import { sql } from "drizzle-orm";
import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  timestamp,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { organizations, people } from "./core.ts";
import { productions } from "./productions.ts";

export const DONATION_TYPES = ["one_time", "ticket_addon", "sponsor"] as const;
export type DonationType = (typeof DONATION_TYPES)[number];

export const DONATION_STATUSES = ["pending", "paid", "refunded"] as const;
export type DonationStatus = (typeof DONATION_STATUSES)[number];

export const donations = pgTable(
  "donations",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "set null",
    }),
    personId: integer("person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    donorName: text("donor_name").notNull(),
    email: text("email").notNull(),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("usd"),
    type: text("type").$type<DonationType>().notNull().default("one_time"),
    sponsorTier: text("sponsor_tier"),
    status: text("status").$type<DonationStatus>().notNull().default("pending"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    isAnonymous: boolean("is_anonymous").notNull().default(false),
    message: text("message"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("donations_org_idx").on(table.organizationId),
    index("donations_org_prod_idx").on(table.organizationId, table.productionId),
    index("donations_org_status_idx").on(table.organizationId, table.status),
    uniqueIndex("donations_stripe_pi_uidx")
      .on(table.stripePaymentIntentId)
      .where(sql`${table.stripePaymentIntentId} is not null`),
    check("donations_amount_cents_positive", sql`${table.amountCents} > 0`),
    check(
      "donations_type_valid",
      sql`${table.type} in ('one_time', 'ticket_addon', 'sponsor')`
    ),
    check(
      "donations_status_valid",
      sql`${table.status} in ('pending', 'paid', 'refunded')`
    ),
  ]
);

export type DonationRow = typeof donations.$inferSelect;
export type NewDonationRow = typeof donations.$inferInsert;
