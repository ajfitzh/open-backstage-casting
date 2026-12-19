CREATE TABLE IF NOT EXISTS "shift_grants" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
	"person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE CASCADE,
	"event_id" integer REFERENCES "events"("id") ON DELETE SET NULL,
	"production_id" integer REFERENCES "productions"("id") ON DELETE SET NULL,
	"role" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"dropped_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shift_grants_org_person_idx" ON "shift_grants" ("organization_id", "person_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shift_grants_org_event_idx" ON "shift_grants" ("organization_id", "event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "shift_grants_org_window_idx" ON "shift_grants" ("organization_id", "starts_at", "expires_at");
