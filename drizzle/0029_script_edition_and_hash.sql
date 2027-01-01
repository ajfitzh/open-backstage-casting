ALTER TABLE "script_scan_jobs" ADD COLUMN IF NOT EXISTS "edition_label" text;
--> statement-breakpoint
ALTER TABLE "script_scan_jobs" ADD COLUMN IF NOT EXISTS "content_hash" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "script_scan_jobs_org_content_hash_idx" ON "script_scan_jobs" ("organization_id", "content_hash");
--> statement-breakpoint
ALTER TABLE "org_script_library" ADD COLUMN IF NOT EXISTS "edition_label" text;
--> statement-breakpoint
ALTER TABLE "org_script_library" ADD COLUMN IF NOT EXISTS "content_hash" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "org_script_library_org_content_hash_idx" ON "org_script_library" ("organization_id", "content_hash");
