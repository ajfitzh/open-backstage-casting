CREATE TABLE IF NOT EXISTS "script_scan_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
	"submitted_by_person_id" integer REFERENCES "people"("id") ON DELETE SET NULL,
	"submitted_by_email" text,
	"show_title" text NOT NULL,
	"permissions_confirmed" boolean DEFAULT false NOT NULL,
	"source_type" text NOT NULL,
	"source_object_keys" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"result_script_slug" text,
	"quality_score" integer,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "script_scan_jobs_permissions_required" CHECK ("permissions_confirmed" = true),
	CONSTRAINT "script_scan_jobs_source_type_valid" CHECK ("source_type" in ('pdf', 'images')),
	CONSTRAINT "script_scan_jobs_status_valid" CHECK ("status" in ('queued', 'processing', 'ready', 'failed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "script_scan_jobs_org_status_idx" ON "script_scan_jobs" ("organization_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "script_scan_jobs_org_created_idx" ON "script_scan_jobs" ("organization_id", "created_at");
