CREATE TABLE IF NOT EXISTS "check_in_audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
	"event_id" integer REFERENCES "events"("id") ON DELETE SET NULL,
	"production_id" integer REFERENCES "productions"("id") ON DELETE SET NULL,
	"person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE CASCADE,
	"action" text NOT NULL,
	"actor_person_id" integer REFERENCES "people"("id") ON DELETE SET NULL,
	"station_device_id" integer REFERENCES "station_devices"("id") ON DELETE SET NULL,
	"shift_grant_id" integer REFERENCES "shift_grants"("id") ON DELETE SET NULL,
	"undo_target_audit_id" integer REFERENCES "check_in_audit_log"("id") ON DELETE SET NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "check_in_audit_org_event_idx" ON "check_in_audit_log" ("organization_id", "event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "check_in_audit_org_person_idx" ON "check_in_audit_log" ("organization_id", "person_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "check_in_audit_org_created_idx" ON "check_in_audit_log" ("organization_id", "created_at");
