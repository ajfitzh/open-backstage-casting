CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"actor_email" text NOT NULL,
	"actor_name" text,
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"details" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"person_id" integer NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"purpose" text DEFAULT 'reset' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "password_reset_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "promo_codes" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"production_id" integer,
	"code" text NOT NULL,
	"discount_type" text DEFAULT 'percent' NOT NULL,
	"discount_value" real DEFAULT 0 NOT NULL,
	"max_uses" integer,
	"current_uses" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ticket_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"production_id" integer NOT NULL,
	"performance_id" integer NOT NULL,
	"referred_by_person_id" integer,
	"buyer_name" text NOT NULL,
	"buyer_email" text NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_cents" integer NOT NULL,
	"total_cents" integer NOT NULL,
	"seat_ids" integer[] DEFAULT '{}' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"stripe_session_id" text,
	"stripe_payment_intent_id" text,
	"email_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"order_id" integer NOT NULL,
	"production_id" integer NOT NULL,
	"performance_id" integer NOT NULL,
	"code" text NOT NULL,
	"qr_code_value" text NOT NULL,
	"seat_id" integer,
	"seat_label" text,
	"holder_name" text,
	"status" text DEFAULT 'valid' NOT NULL,
	"checked_in_at" timestamp with time zone,
	"checked_in_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audition_judge_scores" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"production_id" integer NOT NULL,
	"audition_id" integer NOT NULL,
	"judge_person_id" integer,
	"judge_email" text NOT NULL,
	"judge_name" text NOT NULL,
	"judge_role" text DEFAULT 'Judge' NOT NULL,
	"round" text DEFAULT 'audition' NOT NULL,
	"vocal_score" real,
	"acting_score" real,
	"dance_score" real,
	"stage_presence_score" real,
	"callback_vote" text,
	"suggested_roles" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "production_live_state" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"production_id" integer NOT NULL,
	"current_scene_id" integer,
	"current_scene_label" text,
	"on_deck_scene_id" integer,
	"on_deck_scene_label" text,
	"on_deck_cast_names" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active_runner_alerts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rehearsal_dismissed" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scene_script_lines" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"scene_id" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"line_type" text DEFAULT 'dialogue' NOT NULL,
	"character_name" text,
	"line_text" text NOT NULL,
	"blocking_state" jsonb DEFAULT 'null'::jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_show_plots" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"production_id" integer NOT NULL,
	"person_id" integer NOT NULL,
	"mic_number" text,
	"personal_props" text,
	"quick_changes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tech_equipment" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"baserow_key" text,
	"department" text DEFAULT 'Sound' NOT NULL,
	"sku" text NOT NULL,
	"qr_code_value" text,
	"name" text NOT NULL,
	"model_name" text,
	"manufacturer" text,
	"category" text,
	"serial_number" text,
	"status" text DEFAULT 'Available' NOT NULL,
	"location" text,
	"assigned_production_id" integer,
	"assigned_person_id" integer,
	"checked_out_at" timestamp with time zone,
	"photo_url" text,
	"manual_url" text,
	"specs" jsonb DEFAULT '{}'::jsonb,
	"notes" text,
	"last_status_update" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_attachments" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"thread_id" integer NOT NULL,
	"message_id" integer NOT NULL,
	"uploaded_by_person_id" integer,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_signup_claims" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"slot_id" integer NOT NULL,
	"person_id" integer NOT NULL,
	"student_person_id" integer,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_signup_sheets" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"thread_id" integer NOT NULL,
	"message_id" integer,
	"title" text NOT NULL,
	"description" text,
	"allow_multiple_slots_per_family" boolean DEFAULT true NOT NULL,
	"closes_at" timestamp with time zone,
	"created_by_person_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_signup_slots" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"sheet_id" integer NOT NULL,
	"label" text NOT NULL,
	"slot_date" text,
	"slot_time" text,
	"capacity" integer DEFAULT 1 NOT NULL,
	"notes" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_thread_participants" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"thread_id" integer NOT NULL,
	"person_id" integer NOT NULL,
	"participant_role" text DEFAULT 'parent' NOT NULL,
	"last_read_at" timestamp with time zone,
	"is_archived" boolean DEFAULT false NOT NULL,
	"is_muted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_threads" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"kind" text DEFAULT 'direct' NOT NULL,
	"reply_policy" text DEFAULT 'open_two_way' NOT NULL,
	"subject" text NOT NULL,
	"class_id" integer,
	"production_id" integer,
	"student_person_id" integer,
	"created_by_person_id" integer,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_message_preview" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"thread_id" integer NOT NULL,
	"sender_person_id" integer,
	"body" text NOT NULL,
	"is_private_reply" boolean DEFAULT false NOT NULL,
	"visible_to_person_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "performances" ADD COLUMN "doors_open_at" text;--> statement-breakpoint
ALTER TABLE "performances" ADD COLUMN "ticket_price" real;--> statement-breakpoint
ALTER TABLE "performances" ADD COLUMN "sales_open" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "productions" ADD COLUMN "cast_published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "productions" ADD COLUMN "allow_parent_stage_feed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "cast_track" text DEFAULT 'All';--> statement-breakpoint
ALTER TABLE "auditions" ADD COLUMN "callback_video_url" text;--> statement-breakpoint
ALTER TABLE "scenes" ADD COLUMN "blocking_data" jsonb DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "class_enrollments" ADD COLUMN "status" text DEFAULT 'enrolled' NOT NULL;--> statement-breakpoint
ALTER TABLE "class_enrollments" ADD COLUMN "paid_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "class_enrollments" ADD COLUMN "stripe_session_id" text;--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "tuition_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "capacity" integer DEFAULT 20;--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "waitlist_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "garment_inventory" ADD COLUMN "status" text DEFAULT 'Available' NOT NULL;--> statement-breakpoint
ALTER TABLE "garment_inventory" ADD COLUMN "assigned_production_id" integer;--> statement-breakpoint
ALTER TABLE "garment_inventory" ADD COLUMN "assigned_person_id" integer;--> statement-breakpoint
ALTER TABLE "garment_inventory" ADD COLUMN "checked_out_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_production_id_productions_id_fk" FOREIGN KEY ("production_id") REFERENCES "public"."productions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_production_id_productions_id_fk" FOREIGN KEY ("production_id") REFERENCES "public"."productions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_performance_id_performances_id_fk" FOREIGN KEY ("performance_id") REFERENCES "public"."performances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_orders" ADD CONSTRAINT "ticket_orders_referred_by_person_id_people_id_fk" FOREIGN KEY ("referred_by_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_order_id_ticket_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."ticket_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_production_id_productions_id_fk" FOREIGN KEY ("production_id") REFERENCES "public"."productions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_performance_id_performances_id_fk" FOREIGN KEY ("performance_id") REFERENCES "public"."performances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_seat_id_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."seats"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audition_judge_scores" ADD CONSTRAINT "audition_judge_scores_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audition_judge_scores" ADD CONSTRAINT "audition_judge_scores_production_id_productions_id_fk" FOREIGN KEY ("production_id") REFERENCES "public"."productions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audition_judge_scores" ADD CONSTRAINT "audition_judge_scores_audition_id_auditions_id_fk" FOREIGN KEY ("audition_id") REFERENCES "public"."auditions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audition_judge_scores" ADD CONSTRAINT "audition_judge_scores_judge_person_id_people_id_fk" FOREIGN KEY ("judge_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_live_state" ADD CONSTRAINT "production_live_state_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_live_state" ADD CONSTRAINT "production_live_state_production_id_productions_id_fk" FOREIGN KEY ("production_id") REFERENCES "public"."productions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_script_lines" ADD CONSTRAINT "scene_script_lines_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_script_lines" ADD CONSTRAINT "scene_script_lines_scene_id_scenes_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scenes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_show_plots" ADD CONSTRAINT "student_show_plots_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_show_plots" ADD CONSTRAINT "student_show_plots_production_id_productions_id_fk" FOREIGN KEY ("production_id") REFERENCES "public"."productions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_show_plots" ADD CONSTRAINT "student_show_plots_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tech_equipment" ADD CONSTRAINT "tech_equipment_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tech_equipment" ADD CONSTRAINT "tech_equipment_assigned_production_id_productions_id_fk" FOREIGN KEY ("assigned_production_id") REFERENCES "public"."productions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tech_equipment" ADD CONSTRAINT "tech_equipment_assigned_person_id_people_id_fk" FOREIGN KEY ("assigned_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_thread_id_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."message_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_uploaded_by_person_id_people_id_fk" FOREIGN KEY ("uploaded_by_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_claims" ADD CONSTRAINT "message_signup_claims_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_claims" ADD CONSTRAINT "message_signup_claims_slot_id_message_signup_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."message_signup_slots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_claims" ADD CONSTRAINT "message_signup_claims_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_claims" ADD CONSTRAINT "message_signup_claims_student_person_id_people_id_fk" FOREIGN KEY ("student_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_sheets" ADD CONSTRAINT "message_signup_sheets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_sheets" ADD CONSTRAINT "message_signup_sheets_thread_id_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."message_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_sheets" ADD CONSTRAINT "message_signup_sheets_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_sheets" ADD CONSTRAINT "message_signup_sheets_created_by_person_id_people_id_fk" FOREIGN KEY ("created_by_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_slots" ADD CONSTRAINT "message_signup_slots_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_signup_slots" ADD CONSTRAINT "message_signup_slots_sheet_id_message_signup_sheets_id_fk" FOREIGN KEY ("sheet_id") REFERENCES "public"."message_signup_sheets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_thread_participants" ADD CONSTRAINT "message_thread_participants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_thread_participants" ADD CONSTRAINT "message_thread_participants_thread_id_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."message_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_thread_participants" ADD CONSTRAINT "message_thread_participants_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_production_id_productions_id_fk" FOREIGN KEY ("production_id") REFERENCES "public"."productions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_student_person_id_people_id_fk" FOREIGN KEY ("student_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_created_by_person_id_people_id_fk" FOREIGN KEY ("created_by_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_thread_id_message_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."message_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_person_id_people_id_fk" FOREIGN KEY ("sender_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_visible_to_person_id_people_id_fk" FOREIGN KEY ("visible_to_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_org_created_idx" ON "audit_logs" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_org_action_idx" ON "audit_logs" USING btree ("organization_id","action");--> statement-breakpoint
CREATE INDEX "password_reset_tokens_org_email_idx" ON "password_reset_tokens" USING btree ("organization_id","email");--> statement-breakpoint
CREATE INDEX "password_reset_tokens_person_idx" ON "password_reset_tokens" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "promo_codes_org_code_uidx" ON "promo_codes" USING btree ("organization_id","code");--> statement-breakpoint
CREATE INDEX "promo_codes_org_prod_idx" ON "promo_codes" USING btree ("organization_id","production_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_orders_stripe_session_uidx" ON "ticket_orders" USING btree ("stripe_session_id");--> statement-breakpoint
CREATE INDEX "ticket_orders_org_perf_idx" ON "ticket_orders" USING btree ("organization_id","performance_id");--> statement-breakpoint
CREATE INDEX "ticket_orders_org_prod_idx" ON "ticket_orders" USING btree ("organization_id","production_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_org_code_uidx" ON "tickets" USING btree ("organization_id","code");--> statement-breakpoint
CREATE INDEX "tickets_org_order_idx" ON "tickets" USING btree ("organization_id","order_id");--> statement-breakpoint
CREATE INDEX "tickets_org_perf_idx" ON "tickets" USING btree ("organization_id","performance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "audition_judge_scores_unique_ballot_uidx" ON "audition_judge_scores" USING btree ("organization_id","audition_id","judge_email","round");--> statement-breakpoint
CREATE INDEX "audition_judge_scores_org_prod_idx" ON "audition_judge_scores" USING btree ("organization_id","production_id");--> statement-breakpoint
CREATE INDEX "audition_judge_scores_audition_idx" ON "audition_judge_scores" USING btree ("audition_id");--> statement-breakpoint
CREATE UNIQUE INDEX "production_live_state_org_prod_uidx" ON "production_live_state" USING btree ("organization_id","production_id");--> statement-breakpoint
CREATE INDEX "production_live_state_org_idx" ON "production_live_state" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "scene_script_lines_org_scene_idx" ON "scene_script_lines" USING btree ("organization_id","scene_id");--> statement-breakpoint
CREATE INDEX "scene_script_lines_scene_order_idx" ON "scene_script_lines" USING btree ("scene_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "student_show_plots_org_prod_person_uidx" ON "student_show_plots" USING btree ("organization_id","production_id","person_id");--> statement-breakpoint
CREATE INDEX "student_show_plots_org_prod_idx" ON "student_show_plots" USING btree ("organization_id","production_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tech_equipment_org_baserow_key_uidx" ON "tech_equipment" USING btree ("organization_id","baserow_key");--> statement-breakpoint
CREATE UNIQUE INDEX "tech_equipment_org_sku_uidx" ON "tech_equipment" USING btree ("organization_id","sku");--> statement-breakpoint
CREATE INDEX "tech_equipment_org_dept_idx" ON "tech_equipment" USING btree ("organization_id","department");--> statement-breakpoint
CREATE INDEX "tech_equipment_org_prod_idx" ON "tech_equipment" USING btree ("organization_id","assigned_production_id");--> statement-breakpoint
CREATE INDEX "message_attachments_thread_idx" ON "message_attachments" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "message_attachments_message_idx" ON "message_attachments" USING btree ("message_id");--> statement-breakpoint
CREATE UNIQUE INDEX "message_signup_claims_slot_person_uidx" ON "message_signup_claims" USING btree ("slot_id","person_id");--> statement-breakpoint
CREATE INDEX "message_signup_claims_org_person_idx" ON "message_signup_claims" USING btree ("organization_id","person_id");--> statement-breakpoint
CREATE INDEX "message_signup_sheets_thread_idx" ON "message_signup_sheets" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "message_signup_slots_sheet_idx" ON "message_signup_slots" USING btree ("sheet_id");--> statement-breakpoint
CREATE UNIQUE INDEX "message_thread_participants_thread_person_uidx" ON "message_thread_participants" USING btree ("thread_id","person_id");--> statement-breakpoint
CREATE INDEX "message_thread_participants_org_person_idx" ON "message_thread_participants" USING btree ("organization_id","person_id");--> statement-breakpoint
CREATE INDEX "message_threads_org_last_msg_idx" ON "message_threads" USING btree ("organization_id","last_message_at");--> statement-breakpoint
CREATE INDEX "message_threads_org_class_idx" ON "message_threads" USING btree ("organization_id","class_id");--> statement-breakpoint
CREATE INDEX "message_threads_org_prod_idx" ON "message_threads" USING btree ("organization_id","production_id");--> statement-breakpoint
CREATE INDEX "messages_thread_created_idx" ON "messages" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "messages_org_sender_idx" ON "messages" USING btree ("organization_id","sender_person_id");--> statement-breakpoint
ALTER TABLE "garment_inventory" ADD CONSTRAINT "garment_inventory_assigned_production_id_productions_id_fk" FOREIGN KEY ("assigned_production_id") REFERENCES "public"."productions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garment_inventory" ADD CONSTRAINT "garment_inventory_assigned_person_id_people_id_fk" FOREIGN KEY ("assigned_person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "garment_inventory_org_prod_idx" ON "garment_inventory" USING btree ("organization_id","assigned_production_id");