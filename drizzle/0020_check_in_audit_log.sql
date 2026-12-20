CREATE TABLE IF NOT EXISTS "check_in_audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
	"production_id" integer REFERENCES "productions"("id") ON DELETE SET NULL,
	"event_id" integer NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
	"subject_person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE CASCADE,
	"action" text NOT NULL CHECK ("action" IN ('check_in', 'check_out', 'undo')),
	"actor_person_id" integer REFERENCES "people"("id") ON DELETE SET NULL,
	"station_device_id" integer REFERENCES "station_devices"("id") ON DELETE SET NULL,
	"shift_grant_id" integer REFERENCES "shift_grants"("id") ON DELETE SET NULL,
	"reverses_audit_id" integer REFERENCES "check_in_audit_log"("id") ON DELETE RESTRICT,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "check_in_audit_log_org_event_idx" ON "check_in_audit_log" ("organization_id", "event_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "check_in_audit_log_org_subject_idx" ON "check_in_audit_log" ("organization_id", "subject_person_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "check_in_audit_log_reverses_idx" ON "check_in_audit_log" ("reverses_audit_id");
