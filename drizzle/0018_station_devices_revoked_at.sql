ALTER TABLE "station_devices" ADD COLUMN "revoked_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "station_devices" ADD COLUMN "revoked_by_email" text;
