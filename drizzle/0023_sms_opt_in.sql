ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "phone_e164" text;
--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "sms_opt_in" boolean DEFAULT false NOT NULL;
