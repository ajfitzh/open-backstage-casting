CREATE TABLE IF NOT EXISTS "donations" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
	"production_id" integer REFERENCES "productions"("id") ON DELETE set null,
	"person_id" integer REFERENCES "people"("id") ON DELETE set null,
	"donor_name" text NOT NULL,
	"email" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" text DEFAULT 'usd' NOT NULL,
	"type" text DEFAULT 'one_time' NOT NULL,
	"sponsor_tier" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"stripe_payment_intent_id" text,
	"is_anonymous" boolean DEFAULT false NOT NULL,
	"message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "donations_amount_cents_positive" CHECK ("amount_cents" > 0),
	CONSTRAINT "donations_type_valid" CHECK ("type" in ('one_time', 'ticket_addon', 'sponsor')),
	CONSTRAINT "donations_status_valid" CHECK ("status" in ('pending', 'paid', 'refunded'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "donations_org_idx" ON "donations" ("organization_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "donations_org_prod_idx" ON "donations" ("organization_id", "production_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "donations_org_status_idx" ON "donations" ("organization_id", "status");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "donations_stripe_pi_uidx" ON "donations" ("stripe_payment_intent_id") WHERE "stripe_payment_intent_id" is not null;
