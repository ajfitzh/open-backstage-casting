CREATE TABLE IF NOT EXISTS "org_script_library" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
	"title" text NOT NULL,
	"author" text,
	"status" text DEFAULT 'idea' NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"notes" text,
	"source_production_id" integer REFERENCES "productions"("id") ON DELETE SET NULL,
	"uploaded_by_email" text,
	"document" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_script_library_status_valid" CHECK ("status" in ('idea', 'active', 'archived'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "org_script_library_org_status_idx" ON "org_script_library" ("organization_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "org_script_library_org_updated_idx" ON "org_script_library" ("organization_id", "updated_at");
