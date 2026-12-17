CREATE TABLE IF NOT EXISTS "tv_device_pairings" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"poll_token_hash" text NOT NULL,
	"organization_id" integer,
	"production_id" integer,
	"status" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"approved_by_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tv_device_pairings_code_status_idx" ON "tv_device_pairings" ("code", "status");
