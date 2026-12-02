CREATE TABLE "asset_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"group" text NOT NULL,
	"code_prefix" text DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_categories_name_unique" UNIQUE("name"),
	CONSTRAINT "asset_categories_group_check" CHECK ("asset_categories"."group" in ('room_asset','infrastructure','stock'))
);
--> statement-breakpoint
CREATE TABLE "asset_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" uuid NOT NULL,
	"name" text NOT NULL,
	"brand" text DEFAULT '' NOT NULL,
	"model" text DEFAULT '' NOT NULL,
	"unit" text DEFAULT 'cái' NOT NULL,
	"default_price" integer DEFAULT 0 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_id" uuid NOT NULL,
	"type" text NOT NULL,
	"occurred_on" date NOT NULL,
	"amount" integer,
	"cash_transaction_id" uuid,
	"actor_id" uuid NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"facility_id" uuid NOT NULL,
	"model_id" uuid,
	"category_id" uuid,
	"name" text NOT NULL,
	"brand" text DEFAULT '' NOT NULL,
	"model" text DEFAULT '' NOT NULL,
	"tracking_group" text DEFAULT 'room_asset' NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"expected_price" integer DEFAULT 0 NOT NULL,
	"state" text DEFAULT 'ordered' NOT NULL,
	"received_on" date,
	"received_by" uuid,
	"stock_item_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchases_code_unique" UNIQUE("code"),
	CONSTRAINT "purchases_quantity_check" CHECK ("purchases"."quantity" >= 1),
	CONSTRAINT "purchases_group_check" CHECK ("purchases"."tracking_group" in ('room_asset','infrastructure','stock'))
);
--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" DROP CONSTRAINT "short_term_cash_tx_purchase_check";--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "brand" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "model_id" uuid;--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "location_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "purchase_id" uuid;--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "replaced_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "maintenance_jobs" ADD COLUMN "asset_id" uuid;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "purchase_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_items" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_items" ADD COLUMN "model_id" uuid;--> statement-breakpoint
ALTER TABLE "asset_models" ADD CONSTRAINT "asset_models_category_id_asset_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."asset_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_events" ADD CONSTRAINT "purchase_events_purchase_id_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "public"."purchases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_model_id_asset_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."asset_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_category_id_asset_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."asset_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchase_events_purchase_idx" ON "purchase_events" USING btree ("purchase_id","occurred_on");--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_category_id_asset_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."asset_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_model_id_asset_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."asset_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_replaced_asset_id_assets_id_fk" FOREIGN KEY ("replaced_asset_id") REFERENCES "public"."assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_jobs" ADD CONSTRAINT "maintenance_jobs_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_category_id_asset_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."asset_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_model_id_asset_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."asset_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "maintenance_jobs_asset_idx" ON "maintenance_jobs" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "short_term_cash_tx_purchase_idx" ON "short_term_cash_transactions" USING btree ("purchase_id");--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_tx_purchase_check" CHECK ((("short_term_cash_transactions"."purchase_id" is not null or "short_term_cash_transactions"."asset_id" is not null) = ("short_term_cash_transactions"."purchase_kind" is not null)) and ("short_term_cash_transactions"."purchase_kind" is null or "short_term_cash_transactions"."kind" = 'cash_out'));--> statement-breakpoint
INSERT INTO "purchases" ("id", "code", "facility_id", "name", "model", "tracking_group", "quantity", "expected_price", "state", "received_on", "received_by", "note", "created_by", "created_at", "updated_at")
SELECT ap."asset_id", a."code", a."facility_id", a."name", a."model",
  CASE WHEN a."location_kind" = 'common' THEN 'infrastructure' ELSE 'room_asset' END,
  ap."quantity", ap."expected_price", ap."state", ap."received_on", ap."received_by", ap."note", ap."created_by", ap."created_at", ap."updated_at"
FROM "asset_purchases" ap
JOIN "assets" a ON a."id" = ap."asset_id"
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
UPDATE "assets" a SET "purchase_id" = ap."asset_id"
FROM "asset_purchases" ap
WHERE a."id" = ap."asset_id" AND a."purchase_id" IS NULL;--> statement-breakpoint
INSERT INTO "purchase_events" ("id", "purchase_id", "type", "occurred_on", "amount", "cash_transaction_id", "actor_id", "note", "created_at")
SELECT e."id", e."asset_id", e."type", e."occurred_on", e."amount", e."cash_transaction_id", e."actor_id", e."note", e."created_at"
FROM "asset_purchase_events" e
WHERE EXISTS (SELECT 1 FROM "purchases" p WHERE p."id" = e."asset_id")
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
UPDATE "short_term_cash_transactions" SET "purchase_id" = "asset_id"
WHERE "asset_id" IS NOT NULL AND "purchase_id" IS NULL;--> statement-breakpoint
UPDATE "contact_links" SET "entity_type" = 'purchase'
WHERE "entity_type" = 'asset_purchase';