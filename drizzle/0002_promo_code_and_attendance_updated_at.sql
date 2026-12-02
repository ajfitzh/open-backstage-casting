ALTER TABLE "ticket_orders" ADD COLUMN "promo_code_id" integer;--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;