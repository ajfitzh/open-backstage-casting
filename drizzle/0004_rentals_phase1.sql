-- btree_gist supplies the integer operator class used by GiST equality on item ids.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
CREATE TABLE "prop_inventory" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"sku" text NOT NULL,
	"qr_code_value" text,
	"name" text NOT NULL,
	"category" text,
	"bin_location" text,
	"photo_url" text,
	"is_serialized" boolean DEFAULT true NOT NULL,
	"quantity_total" integer DEFAULT 1 NOT NULL,
	"replacement_value_cents" integer,
	"status" text DEFAULT 'Available' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prop_qty_chk" CHECK ("prop_inventory"."quantity_total" >= 1 AND (NOT "prop_inventory"."is_serialized" OR "prop_inventory"."quantity_total" = 1)),
	CONSTRAINT "prop_replacement_value_chk" CHECK ("prop_inventory"."replacement_value_cents" IS NULL OR "prop_inventory"."replacement_value_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rental_customers" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"name" text NOT NULL,
	"customer_type" text NOT NULL,
	"contact_name" text,
	"contact_email" text,
	"contact_phone" text,
	"billing_address" text,
	"tax_exempt" boolean DEFAULT false NOT NULL,
	"tax_exempt_cert" text,
	"tax_exempt_expires" date,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rc_customer_type_chk" CHECK ("rental_customers"."customer_type" IN ('school', 'theater', 'church', 'individual', 'other')),
	CONSTRAINT "rc_tax_exempt_chk" CHECK (NOT "rental_customers"."tax_exempt" OR "rental_customers"."tax_exempt_cert" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "rental_item_rates" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"item_type" text NOT NULL,
	"category" text,
	"daily_cents" integer,
	"weekly_cents" integer,
	"flat_cents" integer,
	"deposit_cents" integer DEFAULT 0 NOT NULL,
	"buffer_days" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rir_item_type_chk" CHECK ("rental_item_rates"."item_type" IN ('garment', 'tech', 'prop')),
	CONSTRAINT "rir_rates_chk" CHECK (num_nonnulls("rental_item_rates"."daily_cents", "rental_item_rates"."weekly_cents", "rental_item_rates"."flat_cents") >= 1),
	CONSTRAINT "rir_cents_chk" CHECK (("rental_item_rates"."daily_cents" IS NULL OR "rental_item_rates"."daily_cents" >= 0) AND ("rental_item_rates"."weekly_cents" IS NULL OR "rental_item_rates"."weekly_cents" >= 0) AND ("rental_item_rates"."flat_cents" IS NULL OR "rental_item_rates"."flat_cents" >= 0) AND "rental_item_rates"."deposit_cents" >= 0),
	CONSTRAINT "rir_buffer_chk" CHECK ("rental_item_rates"."buffer_days" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rental_order_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"order_id" integer NOT NULL,
	"garment_id" integer,
	"tech_id" integer,
	"prop_id" integer,
	"quantity" integer DEFAULT 1 NOT NULL,
	"rate_basis" text NOT NULL,
	"unit_rate_cents" integer DEFAULT 0 NOT NULL,
	"line_total_cents" integer DEFAULT 0 NOT NULL,
	"start_on" date NOT NULL,
	"end_on" date NOT NULL,
	"buffer_days" integer DEFAULT 0 NOT NULL,
	"hold_range" daterange GENERATED ALWAYS AS (daterange(start_on, end_on + buffer_days + 1, '[)')) STORED NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"checked_out_at" timestamp with time zone,
	"checked_out_by" integer,
	"checkout_condition" text,
	"returned_at" timestamp with time zone,
	"returned_by" integer,
	"return_condition" text,
	"quantity_returned" integer,
	"quantity_damaged" integer DEFAULT 0 NOT NULL,
	"damage_notes" text,
	"cleaning_notes" text,
	"damage_fee_cents" integer DEFAULT 0 NOT NULL,
	"cleaning_fee_cents" integer DEFAULT 0 NOT NULL,
	"condition_photo_urls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "roi_quantity_chk" CHECK ("rental_order_items"."quantity" >= 1),
	CONSTRAINT "roi_rate_basis_chk" CHECK ("rental_order_items"."rate_basis" IN ('daily', 'weekly', 'flat', 'internal')),
	CONSTRAINT "roi_money_chk" CHECK ("rental_order_items"."unit_rate_cents" >= 0 AND "rental_order_items"."line_total_cents" >= 0 AND "rental_order_items"."damage_fee_cents" >= 0 AND "rental_order_items"."cleaning_fee_cents" >= 0),
	CONSTRAINT "roi_internal_rate_chk" CHECK ("rental_order_items"."rate_basis" <> 'internal' OR ("rental_order_items"."unit_rate_cents" = 0 AND "rental_order_items"."line_total_cents" = 0)),
	CONSTRAINT "roi_dates_chk" CHECK ("rental_order_items"."end_on" >= "rental_order_items"."start_on"),
	CONSTRAINT "roi_buffer_chk" CHECK ("rental_order_items"."buffer_days" >= 0),
	CONSTRAINT "roi_one_item_chk" CHECK (num_nonnulls("rental_order_items"."garment_id", "rental_order_items"."tech_id", "rental_order_items"."prop_id") = 1),
	CONSTRAINT "roi_serial_qty_chk" CHECK ("rental_order_items"."prop_id" IS NOT NULL OR "rental_order_items"."quantity" = 1),
	CONSTRAINT "roi_checkout_condition_chk" CHECK ("rental_order_items"."checkout_condition" IS NULL OR "rental_order_items"."checkout_condition" IN ('new', 'good', 'fair', 'worn')),
	CONSTRAINT "roi_return_condition_chk" CHECK ("rental_order_items"."return_condition" IS NULL OR "rental_order_items"."return_condition" IN ('good', 'fair', 'worn', 'damaged', 'needs_cleaning', 'lost')),
	CONSTRAINT "roi_checkout_chk" CHECK (("rental_order_items"."checked_out_at" IS NULL AND "rental_order_items"."checkout_condition" IS NULL) OR ("rental_order_items"."checked_out_at" IS NOT NULL AND "rental_order_items"."checkout_condition" IS NOT NULL)),
	CONSTRAINT "roi_return_chk" CHECK ("rental_order_items"."quantity_damaged" >= 0 AND "rental_order_items"."quantity_damaged" <= "rental_order_items"."quantity" AND ("rental_order_items"."quantity_returned" IS NULL OR ("rental_order_items"."quantity_returned" >= 0 AND "rental_order_items"."quantity_returned" <= "rental_order_items"."quantity" AND "rental_order_items"."quantity_damaged" <= "rental_order_items"."quantity_returned")) AND ("rental_order_items"."quantity_returned" IS NOT NULL OR "rental_order_items"."quantity_damaged" = 0) AND ("rental_order_items"."returned_at" IS NULL OR ("rental_order_items"."return_condition" IS NOT NULL AND "rental_order_items"."quantity_returned" IS NOT NULL)) AND ("rental_order_items"."return_condition" IS NULL OR "rental_order_items"."returned_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "rental_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"order_number" text NOT NULL,
	"order_kind" text NOT NULL,
	"customer_id" integer,
	"production_id" integer,
	"borrower_person_id" integer,
	"status" text DEFAULT 'draft' NOT NULL,
	"pickup_on" date,
	"due_on" date,
	"returned_on" date,
	"subtotal_cents" integer DEFAULT 0 NOT NULL,
	"discount_cents" integer DEFAULT 0 NOT NULL,
	"tax_cents" integer DEFAULT 0 NOT NULL,
	"damage_fee_cents" integer DEFAULT 0 NOT NULL,
	"deposit_cents" integer DEFAULT 0 NOT NULL,
	"deposit_status" text DEFAULT 'none' NOT NULL,
	"stripe_payment_intent_id" text,
	"notes" text,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ro_kind_chk" CHECK ("rental_orders"."order_kind" IN ('external', 'internal')),
	CONSTRAINT "ro_status_chk" CHECK ("rental_orders"."status" IN ('draft', 'reserved', 'checked_out', 'returned', 'closed', 'cancelled')),
	CONSTRAINT "ro_deposit_status_chk" CHECK ("rental_orders"."deposit_status" IN ('none', 'pending', 'held', 'refunded', 'applied', 'forfeited')),
	CONSTRAINT "ro_money_chk" CHECK ("rental_orders"."subtotal_cents" >= 0 AND "rental_orders"."discount_cents" >= 0 AND "rental_orders"."tax_cents" >= 0 AND "rental_orders"."damage_fee_cents" >= 0 AND "rental_orders"."deposit_cents" >= 0),
	CONSTRAINT "ro_dates_chk" CHECK ("rental_orders"."due_on" >= "rental_orders"."pickup_on"),
	CONSTRAINT "ro_party_chk" CHECK (("rental_orders"."order_kind" = 'external' AND "rental_orders"."customer_id" IS NOT NULL AND "rental_orders"."production_id" IS NULL) OR ("rental_orders"."order_kind" = 'internal' AND "rental_orders"."production_id" IS NOT NULL AND "rental_orders"."customer_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "garment_inventory" ADD COLUMN "is_rentable" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "garment_inventory" ADD COLUMN "replacement_value_cents" integer;--> statement-breakpoint
ALTER TABLE "tech_equipment" ADD COLUMN "is_rentable" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "tech_equipment" ADD COLUMN "replacement_value_cents" integer;--> statement-breakpoint
ALTER TABLE "prop_inventory" ADD CONSTRAINT "prop_inventory_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_customers" ADD CONSTRAINT "rental_customers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_item_rates" ADD CONSTRAINT "rental_item_rates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_order_items" ADD CONSTRAINT "rental_order_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_order_items" ADD CONSTRAINT "rental_order_items_order_id_rental_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."rental_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_order_items" ADD CONSTRAINT "rental_order_items_garment_id_garment_inventory_id_fk" FOREIGN KEY ("garment_id") REFERENCES "public"."garment_inventory"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_order_items" ADD CONSTRAINT "rental_order_items_tech_id_tech_equipment_id_fk" FOREIGN KEY ("tech_id") REFERENCES "public"."tech_equipment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_order_items" ADD CONSTRAINT "rental_order_items_prop_id_prop_inventory_id_fk" FOREIGN KEY ("prop_id") REFERENCES "public"."prop_inventory"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_order_items" ADD CONSTRAINT "rental_order_items_checked_out_by_people_id_fk" FOREIGN KEY ("checked_out_by") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_order_items" ADD CONSTRAINT "rental_order_items_returned_by_people_id_fk" FOREIGN KEY ("returned_by") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_customer_id_rental_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."rental_customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_production_id_productions_id_fk" FOREIGN KEY ("production_id") REFERENCES "public"."productions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_borrower_person_id_people_id_fk" FOREIGN KEY ("borrower_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rental_orders" ADD CONSTRAINT "rental_orders_created_by_people_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "prop_inventory_org_sku_uidx" ON "prop_inventory" USING btree ("organization_id","sku");--> statement-breakpoint
CREATE INDEX "prop_inventory_org_idx" ON "prop_inventory" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "prop_inventory_org_cat_idx" ON "prop_inventory" USING btree ("organization_id","category");--> statement-breakpoint
CREATE INDEX "rental_customers_org_idx" ON "rental_customers" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "rental_item_rates_org_type_category_idx" ON "rental_item_rates" USING btree ("organization_id","item_type","category");--> statement-breakpoint
CREATE INDEX "rental_order_items_org_idx" ON "rental_order_items" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "rental_order_items_order_idx" ON "rental_order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "rental_order_items_garment_idx" ON "rental_order_items" USING btree ("garment_id");--> statement-breakpoint
CREATE INDEX "rental_order_items_tech_idx" ON "rental_order_items" USING btree ("tech_id");--> statement-breakpoint
CREATE INDEX "rental_order_items_prop_idx" ON "rental_order_items" USING btree ("prop_id");--> statement-breakpoint
CREATE INDEX "rental_order_items_prop_hold_gist" ON "rental_order_items" USING gist ("prop_id","hold_range") WHERE "rental_order_items"."prop_id" IS NOT NULL AND "rental_order_items"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "rental_orders_org_order_number_uidx" ON "rental_orders" USING btree ("organization_id","order_number");--> statement-breakpoint
CREATE UNIQUE INDEX "rental_orders_stripe_payment_intent_uidx" ON "rental_orders" USING btree ("stripe_payment_intent_id") WHERE "rental_orders"."stripe_payment_intent_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "rental_orders_org_idx" ON "rental_orders" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "rental_orders_customer_idx" ON "rental_orders" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "rental_orders_production_idx" ON "rental_orders" USING btree ("production_id");--> statement-breakpoint
ALTER TABLE "garment_inventory" ADD CONSTRAINT "garment_replacement_value_chk" CHECK ("garment_inventory"."replacement_value_cents" IS NULL OR "garment_inventory"."replacement_value_cents" >= 0);--> statement-breakpoint
ALTER TABLE "tech_equipment" ADD CONSTRAINT "tech_replacement_value_chk" CHECK ("tech_equipment"."replacement_value_cents" IS NULL OR "tech_equipment"."replacement_value_cents" >= 0);
--> statement-breakpoint
-- Garments and tech equipment are serialized, so one active hold per physical item is enough.
ALTER TABLE "rental_order_items" ADD CONSTRAINT "rental_order_items_garment_overlap_excl" EXCLUDE USING gist ("garment_id" WITH =, "hold_range" WITH &&) WHERE ("garment_id" IS NOT NULL AND "active");
--> statement-breakpoint
ALTER TABLE "rental_order_items" ADD CONSTRAINT "rental_order_items_tech_overlap_excl" EXCLUDE USING gist ("tech_id" WITH =, "hold_range" WITH &&) WHERE ("tech_id" IS NOT NULL AND "active");
--> statement-breakpoint
-- Props deliberately have no exclusion constraint. A predicate such as
-- "prop_id IS NOT NULL AND active AND quantity = 1" would reject two valid
-- one-unit loans of a bulk prop whose quantity_total is greater than 1.
-- rental_check_bulk_qty() locks the prop row and enforces the overlapping sum
-- for both serialized props (quantity_total = 1) and bulk props.
--
-- hold_range is GENERATED ALWAYS. BEFORE ROW triggers see it as null, and a
-- generated column cannot be the sole signal for a date change on every
-- Postgres version, so the function recomputes
-- daterange(start_on, end_on + buffer_days + 1, '[)') and the trigger also
-- listens to those source columns plus hold_range.
CREATE OR REPLACE FUNCTION rental_check_bulk_qty()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  prop_total integer;
  prop_serialized boolean;
  overlapping integer;
  new_range daterange;
BEGIN
  IF NEW.prop_id IS NULL OR NEW.active IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  new_range := daterange(NEW.start_on, (NEW.end_on + NEW.buffer_days + 1), '[)');
  IF new_range IS NULL THEN
    RAISE EXCEPTION 'rental line is missing a hold window'
      USING ERRCODE = '23514';
  END IF;

  SELECT quantity_total, is_serialized
    INTO prop_total, prop_serialized
    FROM prop_inventory
   WHERE id = NEW.prop_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'prop_inventory row % is missing', NEW.prop_id
      USING ERRCODE = '23503';
  END IF;

  IF prop_serialized AND NEW.quantity IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'serialized prop % must be rented with quantity = 1', NEW.prop_id
      USING ERRCODE = '23514';
  END IF;

  SELECT COALESCE(SUM(quantity), 0)
    INTO overlapping
    FROM rental_order_items
   WHERE prop_id = NEW.prop_id
     AND active
     AND hold_range && new_range
     AND id IS DISTINCT FROM NEW.id;

  IF overlapping + NEW.quantity > prop_total THEN
    RAISE EXCEPTION 'prop % hold exceeds quantity_total (% already held, % requested, % on hand)',
      NEW.prop_id, overlapping, NEW.quantity, prop_total
      USING ERRCODE = '23P01';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER rental_order_items_bulk_qty
BEFORE INSERT OR UPDATE OF quantity, start_on, end_on, buffer_days, hold_range, active, prop_id
ON rental_order_items
FOR EACH ROW
EXECUTE FUNCTION rental_check_bulk_qty();
