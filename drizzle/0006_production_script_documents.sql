CREATE TABLE "production_script_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"organization_id" integer NOT NULL,
	"production_id" integer NOT NULL,
	"document" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "production_script_documents" ADD CONSTRAINT "production_script_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "production_script_documents" ADD CONSTRAINT "production_script_documents_production_id_productions_id_fk" FOREIGN KEY ("production_id") REFERENCES "public"."productions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "production_script_documents_org_prod_uidx" ON "production_script_documents" USING btree ("organization_id","production_id");--> statement-breakpoint
CREATE INDEX "production_script_documents_org_idx" ON "production_script_documents" USING btree ("organization_id");