CREATE TABLE "short_term_cash_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"direction" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "short_term_cash_categories_direction_check" CHECK ("short_term_cash_categories"."direction" in ('in','out'))
);
--> statement-breakpoint
CREATE TABLE "short_term_cash_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"amount" integer NOT NULL,
	"occurred_on" date NOT NULL,
	"facility_id" uuid,
	"room_id" uuid,
	"stay_id" uuid,
	"category_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"advanced_by_user_id" uuid,
	"reimbursed_at" timestamp with time zone,
	"reimbursed_on" date,
	"reimbursed_by" uuid,
	"reimbursement_method" text,
	"reimbursement_note" text DEFAULT '' NOT NULL,
	"recorded_by" uuid NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "short_term_cash_transactions_amount_check" CHECK ("short_term_cash_transactions"."amount" > 0),
	CONSTRAINT "short_term_cash_transactions_kind_check" CHECK ("short_term_cash_transactions"."kind" in ('cash_in','cash_out','staff_advance','fund_topup','fund_withdraw')),
	CONSTRAINT "short_term_cash_transactions_reimburse_method_check" CHECK ("short_term_cash_transactions"."reimbursement_method" is null or "short_term_cash_transactions"."reimbursement_method" in ('external','cash_fund'))
);
--> statement-breakpoint
ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_permission_check";--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_category_id_short_term_cash_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."short_term_cash_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_advanced_by_user_id_user_profiles_id_fk" FOREIGN KEY ("advanced_by_user_id") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_reimbursed_by_user_profiles_id_fk" FOREIGN KEY ("reimbursed_by") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_recorded_by_user_profiles_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "short_term_cash_categories_dir_sort_idx" ON "short_term_cash_categories" USING btree ("direction","sort_order");--> statement-breakpoint
CREATE INDEX "short_term_cash_tx_occurred_idx" ON "short_term_cash_transactions" USING btree ("occurred_on");--> statement-breakpoint
CREATE INDEX "short_term_cash_tx_facility_occurred_idx" ON "short_term_cash_transactions" USING btree ("facility_id","occurred_on");--> statement-breakpoint
CREATE INDEX "short_term_cash_tx_kind_reimbursed_idx" ON "short_term_cash_transactions" USING btree ("kind","reimbursed_at");--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_check" CHECK ("user_permissions"."permission" in ('tenants_contracts','delete_contracts','billing','meters','assets','incidents','short_term_guests','housekeeping','short_term_cash','settings'));

--> statement-breakpoint
INSERT INTO "short_term_cash_categories" ("direction", "name", "sort_order", "is_active")
SELECT v."direction", v."name", v."sort_order", true
FROM (
  VALUES
    ('in', 'Tiền phòng', 1),
    ('in', 'Phụ thu (nhận sớm / trả trễ / thêm khách)', 2),
    ('in', 'Tiền cọc', 3),
    ('in', 'Dịch vụ khác', 4),
    ('out', 'Hoàn tiền phòng / tiền cọc', 1),
    ('out', 'Mua đồ / hỗ trợ khách', 2),
    ('out', 'Chi phí phát sinh khác', 3)
) AS v("direction", "name", "sort_order")
WHERE NOT EXISTS (
  SELECT 1 FROM "short_term_cash_categories" c
  WHERE c."direction" = v."direction" AND lower(c."name") = lower(v."name")
);
