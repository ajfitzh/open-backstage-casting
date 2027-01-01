CREATE TABLE IF NOT EXISTS "script_line_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
	"production_id" integer REFERENCES "productions"("id") ON DELETE SET NULL,
	"script_slug" text NOT NULL,
	"show_title" text NOT NULL,
	"scene_id" text,
	"scene_name" text,
	"line_id" text NOT NULL,
	"line_snippet" text NOT NULL,
	"reporter_person_id" integer REFERENCES "people"("id") ON DELETE SET NULL,
	"reporter_email" text,
	"reporter_role" text,
	"issue_type" text DEFAULT 'typo' NOT NULL,
	"note" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "script_line_reports_issue_type_valid" CHECK ("issue_type" in ('typo', 'wrong_speaker', 'missing_line', 'formatting', 'other')),
	CONSTRAINT "script_line_reports_status_valid" CHECK ("status" in ('open', 'resolved', 'dismissed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "script_line_reports_org_status_idx" ON "script_line_reports" ("organization_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "script_line_reports_org_created_idx" ON "script_line_reports" ("organization_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "script_line_reports_prod_idx" ON "script_line_reports" ("production_id");
