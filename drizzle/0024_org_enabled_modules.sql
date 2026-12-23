ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "enabled_modules" jsonb DEFAULT '{"theater":true,"education":true,"rentals":true,"worship":true}'::jsonb NOT NULL;
