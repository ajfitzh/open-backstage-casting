CREATE TABLE IF NOT EXISTS "station_device_pairings" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"poll_token_hash" text NOT NULL,
	"organization_id" integer REFERENCES "organizations"("id") ON DELETE CASCADE,
	"room_id" text,
	"label" text,
	"capabilities" jsonb,
	"override_pin_hash" text,
	"status" text NOT NULL,
	"station_device_id" integer REFERENCES "station_devices"("id") ON DELETE SET NULL,
	"approved_by_email" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "station_device_pairings_code_status_idx" ON "station_device_pairings" ("code", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "station_device_pairings_org_status_idx" ON "station_device_pairings" ("organization_id", "status");