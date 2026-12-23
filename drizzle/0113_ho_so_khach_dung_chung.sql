CREATE TABLE "customer_link_map" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_table" text NOT NULL,
	"source_id" uuid NOT NULL,
	"tenant_id" uuid NOT NULL,
	"method" text NOT NULL,
	"batch_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customer_link_map" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "customer_merges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_tenant_id" uuid NOT NULL,
	"to_tenant_id" uuid NOT NULL,
	"moved" jsonb NOT NULL,
	"merged_by" uuid,
	"merged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reverted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "customer_merges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "customer_review_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"tenant_a_id" uuid NOT NULL,
	"tenant_b_id" uuid,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"decision" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_review_items_status_check" CHECK ("customer_review_items"."status" in ('open','resolved'))
);
--> statement-breakpoint
ALTER TABLE "customer_review_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenants" DROP CONSTRAINT "tenants_phone_unique";--> statement-breakpoint
ALTER TABLE "tenants" DROP CONSTRAINT "tenants_individual_required";--> statement-breakpoint
ALTER TABLE "tenants" DROP CONSTRAINT "tenants_company_required";--> statement-breakpoint
ALTER TABLE "tenants" DROP CONSTRAINT "tenants_foreign_required";--> statement-breakpoint
ALTER TABLE "tenants" DROP CONSTRAINT "tenants_vietnamese_required";--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "profile_status" text DEFAULT 'complete' NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "is_visa_free" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "created_via" text;--> statement-breakpoint
ALTER TABLE "customer_link_map" ADD CONSTRAINT "customer_link_map_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_merges" ADD CONSTRAINT "customer_merges_from_tenant_id_tenants_id_fk" FOREIGN KEY ("from_tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_merges" ADD CONSTRAINT "customer_merges_to_tenant_id_tenants_id_fk" FOREIGN KEY ("to_tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_merges" ADD CONSTRAINT "customer_merges_merged_by_user_profiles_id_fk" FOREIGN KEY ("merged_by") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_items" ADD CONSTRAINT "customer_review_items_tenant_a_id_tenants_id_fk" FOREIGN KEY ("tenant_a_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_items" ADD CONSTRAINT "customer_review_items_tenant_b_id_tenants_id_fk" FOREIGN KEY ("tenant_b_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_review_items" ADD CONSTRAINT "customer_review_items_decided_by_user_profiles_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_link_map_source_unique" ON "customer_link_map" USING btree ("source_table","source_id");--> statement-breakpoint
CREATE INDEX "customer_link_map_tenant_idx" ON "customer_link_map" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_review_items_open_pair_unique" ON "customer_review_items" USING btree ("kind","tenant_a_id",coalesce("tenant_b_id", "tenant_a_id")) WHERE "customer_review_items"."status" = 'open';--> statement-breakpoint
CREATE INDEX "customer_review_items_status_idx" ON "customer_review_items" USING btree ("status");--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD CONSTRAINT "short_term_guests_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "short_term_guests_tenant_idx" ON "short_term_guests" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "short_term_guests_stay_tenant_unique" ON "short_term_guests" USING btree ("stay_id","tenant_id") WHERE "short_term_guests"."tenant_id" is not null;--> statement-breakpoint
CREATE INDEX "tenants_phone_idx" ON "tenants" USING btree ("phone");--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_profile_status_check" CHECK ("tenants"."profile_status" in ('complete','needs_info'));--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_individual_required" CHECK ("tenants"."kind" = 'company' or ("tenants"."full_name" is not null and ("tenants"."profile_status" = 'needs_info' or "tenants"."phone" is not null)));--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_company_required" CHECK ("tenants"."kind" <> 'company' or "tenants"."profile_status" = 'needs_info' or ("tenants"."company_name" is not null and "tenants"."tax_code" is not null));--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_foreign_required" CHECK ("tenants"."kind" <> 'foreign' or "tenants"."profile_status" = 'needs_info' or "tenants"."passport_number" is not null);--> statement-breakpoint
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_vietnamese_required" CHECK ("tenants"."kind" <> 'vietnamese' or "tenants"."profile_status" = 'needs_info' or "tenants"."id_number" is not null);