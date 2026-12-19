CREATE TABLE IF NOT EXISTS "station_devices" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
	"room_id" text NOT NULL,
	"label" text NOT NULL,
	"capabilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"token_hash" text NOT NULL,
	"override_pin_hash" text,
	"last_heartbeat_at" timestamp with time zone,
	"heartbeat_status" text DEFAULT 'offline' NOT NULL,
	"heartbeat_meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "station_devices_token_hash_uidx" ON "station_devices" ("token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "station_devices_org_room_idx" ON "station_devices" ("organization_id", "room_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "station_devices_org_heartbeat_idx" ON "station_devices" ("organization_id", "last_heartbeat_at");