CREATE TABLE IF NOT EXISTS "user_identities" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
	"person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE CASCADE,
	"provider" text NOT NULL,
	"provider_subject" text,
	"linked_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	CONSTRAINT "user_identities_provider_valid" CHECK ("provider" in ('apple', 'google'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_identities_org_person_provider_uidx" ON "user_identities" ("organization_id", "person_id", "provider");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_identities_org_provider_subject_uidx" ON "user_identities" ("organization_id", "provider", "provider_subject") WHERE "provider_subject" is not null;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_identities_org_provider_linked_email_uidx" ON "user_identities" ("organization_id", "provider", lower("linked_email")) WHERE "linked_email" is not null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_identities_org_person_idx" ON "user_identities" ("organization_id", "person_id");
