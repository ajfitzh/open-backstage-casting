CREATE TABLE IF NOT EXISTS "auth_rate_limits" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"first_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"blocked_until" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "auth_rate_limits_key_uidx" ON "auth_rate_limits" ("key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "auth_rate_limits_blocked_until_idx" ON "auth_rate_limits" ("blocked_until");
