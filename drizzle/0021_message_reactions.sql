CREATE TABLE IF NOT EXISTS "message_reactions" (
  "id" serial PRIMARY KEY NOT NULL,
  "organization_id" integer NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
  "message_id" integer NOT NULL REFERENCES "messages"("id") ON DELETE cascade,
  "actor_key" text NOT NULL,
  "emoji" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "message_reactions_msg_actor_emoji_uidx"
  ON "message_reactions" ("message_id", "actor_key", "emoji");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_reactions_message_idx"
  ON "message_reactions" ("message_id");
