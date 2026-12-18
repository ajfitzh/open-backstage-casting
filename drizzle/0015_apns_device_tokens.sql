CREATE TABLE IF NOT EXISTS "apns_device_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
	"person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE CASCADE,
	"token" text NOT NULL,
	"environment" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "apns_device_tokens_org_token_uidx" ON "apns_device_tokens" ("organization_id", "token");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "apns_device_tokens_org_person_idx" ON "apns_device_tokens" ("organization_id", "person_id");
