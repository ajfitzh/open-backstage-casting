-- Ticketing and seating integrity. Idempotent: indexes use IF NOT EXISTS and
-- constraints are added only when missing. Re-running is a no-op.
--
-- The only data write clears ticket_orders.promo_code_id when it points at a
-- missing promo code, so the foreign key can be added. Rows with a real promo
-- code are left alone. A database with 0 ticket_orders is unchanged.
UPDATE "ticket_orders" AS o
SET "promo_code_id" = NULL
WHERE "promo_code_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "promo_codes" AS p WHERE p."id" = o."promo_code_id"
  );
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ticket_orders_promo_code_id_promo_codes_id_fk'
  ) THEN
    ALTER TABLE "ticket_orders"
      ADD CONSTRAINT "ticket_orders_promo_code_id_promo_codes_id_fk"
      FOREIGN KEY ("promo_code_id") REFERENCES "public"."promo_codes"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION;
  END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "seats_venue_identity_uidx" ON "seats" USING btree ("organization_id","venue_id",lower(trim(coalesce("section", ''))),lower(trim(coalesce("row_label", ''))),lower(trim(coalesce("seat_number"::text, '')))) WHERE "seats"."venue_id" is not null and (
          length(trim(coalesce("seats"."section", ''))) > 0
          or length(trim(coalesce("seats"."row_label", ''))) > 0
          or "seats"."seat_number" is not null
        );
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_orders_promo_code_idx" ON "ticket_orders" USING btree ("promo_code_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_performance_status_idx" ON "tickets" USING btree ("performance_id","status");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tickets_active_performance_seat_uidx" ON "tickets" USING btree ("performance_id","seat_id") WHERE "tickets"."seat_id" is not null and "tickets"."status" not in ('void', 'canceled', 'cancelled', 'refunded');
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'performances_ticket_price_nonnegative') THEN
    ALTER TABLE "performances" ADD CONSTRAINT "performances_ticket_price_nonnegative" CHECK ("performances"."ticket_price" is null or "performances"."ticket_price" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'performances_total_inventory_nonnegative') THEN
    ALTER TABLE "performances" ADD CONSTRAINT "performances_total_inventory_nonnegative" CHECK ("performances"."total_inventory" is null or "performances"."total_inventory" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'performances_tickets_sold_nonnegative') THEN
    ALTER TABLE "performances" ADD CONSTRAINT "performances_tickets_sold_nonnegative" CHECK ("performances"."tickets_sold" is null or "performances"."tickets_sold" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'productions_ticket_price_standard_nonnegative') THEN
    ALTER TABLE "productions" ADD CONSTRAINT "productions_ticket_price_standard_nonnegative" CHECK ("productions"."ticket_price_standard" is null or "productions"."ticket_price_standard" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'productions_ticket_price_at_door_nonnegative') THEN
    ALTER TABLE "productions" ADD CONSTRAINT "productions_ticket_price_at_door_nonnegative" CHECK ("productions"."ticket_price_at_door" is null or "productions"."ticket_price_at_door" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promo_codes_discount_value_nonnegative') THEN
    ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_discount_value_nonnegative" CHECK ("promo_codes"."discount_value" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promo_codes_current_uses_nonnegative') THEN
    ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_current_uses_nonnegative" CHECK ("promo_codes"."current_uses" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'promo_codes_max_uses_nonnegative') THEN
    ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_max_uses_nonnegative" CHECK ("promo_codes"."max_uses" is null or "promo_codes"."max_uses" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ticket_orders_quantity_nonnegative') THEN
    ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_quantity_nonnegative" CHECK ("ticket_orders"."quantity" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ticket_orders_unit_price_cents_nonnegative') THEN
    ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_unit_price_cents_nonnegative" CHECK ("ticket_orders"."unit_price_cents" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ticket_orders_total_cents_nonnegative') THEN
    ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_total_cents_nonnegative" CHECK ("ticket_orders"."total_cents" >= 0);
  END IF;
END $$;
