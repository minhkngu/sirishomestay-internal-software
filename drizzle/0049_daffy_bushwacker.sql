CREATE TABLE "housekeeping_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"facility_id" uuid NOT NULL,
	"room_id" uuid NOT NULL,
	"stay_id" uuid,
	"scheduled_date" date NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'auto' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"assigned_to" uuid,
	"completed_by" uuid,
	"completed_at" timestamp with time zone,
	"guest_notified_at" timestamp with time zone,
	"guest_notified_by" uuid,
	"note" text DEFAULT '' NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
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
	"fund_status" text DEFAULT 'in_fund' NOT NULL,
	"collected_at" timestamp with time zone,
	"collected_on" date,
	"collected_by" uuid,
	"change_due_amount" integer DEFAULT 0 NOT NULL,
	"change_returned_at" timestamp with time zone,
	"change_returned_on" date,
	"change_returned_by" uuid,
	"change_return_method" text,
	"change_return_staff_id" uuid,
	"change_return_advance_tx_id" uuid,
	"change_return_credit_id" uuid,
	"recorded_by" uuid NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "short_term_cash_transactions_amount_check" CHECK ("short_term_cash_transactions"."amount" > 0),
	CONSTRAINT "short_term_cash_transactions_kind_check" CHECK ("short_term_cash_transactions"."kind" in ('cash_in','cash_out','staff_advance','fund_topup','fund_withdraw')),
	CONSTRAINT "short_term_cash_transactions_reimburse_method_check" CHECK ("short_term_cash_transactions"."reimbursement_method" is null or "short_term_cash_transactions"."reimbursement_method" in ('external','cash_fund')),
	CONSTRAINT "short_term_cash_tx_fund_status_check" CHECK ("short_term_cash_transactions"."fund_status" in ('in_fund','in_box')),
	CONSTRAINT "short_term_cash_tx_change_due_check" CHECK ("short_term_cash_transactions"."change_due_amount" >= 0 and "short_term_cash_transactions"."change_due_amount" < "short_term_cash_transactions"."amount"),
	CONSTRAINT "short_term_cash_tx_change_method_check" CHECK ("short_term_cash_transactions"."change_return_method" is null or "short_term_cash_transactions"."change_return_method" in ('cash_fund','staff_advance','from_box','guest_credit'))
);
--> statement-breakpoint
CREATE TABLE "short_term_guest_credit_usages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"credit_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" integer NOT NULL,
	"used_on" date NOT NULL,
	"stay_id" uuid,
	"cash_transaction_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"recorded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "short_term_guest_credit_usages_amount_check" CHECK ("short_term_guest_credit_usages"."amount" > 0),
	CONSTRAINT "short_term_guest_credit_usages_kind_check" CHECK ("short_term_guest_credit_usages"."kind" in ('apply','refund_transfer','refund_cash'))
);
--> statement-breakpoint
CREATE TABLE "short_term_guest_credits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"facility_id" uuid NOT NULL,
	"stay_id" uuid,
	"guest_name" text NOT NULL,
	"guest_contact" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'bank_transfer' NOT NULL,
	"source_transaction_id" uuid,
	"original_amount" integer NOT NULL,
	"occurred_on" date NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"recorded_by" uuid NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "short_term_guest_credits_amount_check" CHECK ("short_term_guest_credits"."original_amount" > 0),
	CONSTRAINT "short_term_guest_credits_source_check" CHECK ("short_term_guest_credits"."source" in ('bank_transfer','cash_change'))
);
--> statement-breakpoint
CREATE TABLE "short_term_guests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stay_id" uuid NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"full_name" text NOT NULL,
	"nationality" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"id_type" text DEFAULT 'passport' NOT NULL,
	"id_number" text DEFAULT '' NOT NULL,
	"is_visa_free" boolean DEFAULT false NOT NULL,
	"visa_expiry" date,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "short_term_stays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"facility_id" uuid,
	"room_id" uuid,
	"check_in_date" date,
	"check_out_date" date,
	"status" text DEFAULT 'checked_in' NOT NULL,
	"contact_channel" text DEFAULT 'zalo' NOT NULL,
	"contact_handle" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"checked_out_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "short_term_stays_dates" CHECK ("short_term_stays"."check_in_date" is null or "short_term_stays"."check_out_date" is null or "short_term_stays"."check_out_date" > "short_term_stays"."check_in_date")
);
--> statement-breakpoint
ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_permission_check";--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_assigned_to_user_profiles_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_category_id_short_term_cash_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."short_term_cash_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_advanced_by_user_id_user_profiles_id_fk" FOREIGN KEY ("advanced_by_user_id") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_reimbursed_by_user_profiles_id_fk" FOREIGN KEY ("reimbursed_by") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_collected_by_user_profiles_id_fk" FOREIGN KEY ("collected_by") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_change_returned_by_user_profiles_id_fk" FOREIGN KEY ("change_returned_by") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_change_return_staff_id_user_profiles_id_fk" FOREIGN KEY ("change_return_staff_id") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_recorded_by_user_profiles_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credit_usages" ADD CONSTRAINT "short_term_guest_credit_usages_credit_id_short_term_guest_credits_id_fk" FOREIGN KEY ("credit_id") REFERENCES "public"."short_term_guest_credits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credit_usages" ADD CONSTRAINT "short_term_guest_credit_usages_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credit_usages" ADD CONSTRAINT "short_term_guest_credit_usages_cash_transaction_id_short_term_cash_transactions_id_fk" FOREIGN KEY ("cash_transaction_id") REFERENCES "public"."short_term_cash_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credit_usages" ADD CONSTRAINT "short_term_guest_credit_usages_recorded_by_user_profiles_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD CONSTRAINT "short_term_guest_credits_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD CONSTRAINT "short_term_guest_credits_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD CONSTRAINT "short_term_guest_credits_source_transaction_id_short_term_cash_transactions_id_fk" FOREIGN KEY ("source_transaction_id") REFERENCES "public"."short_term_cash_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD CONSTRAINT "short_term_guest_credits_recorded_by_user_profiles_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD CONSTRAINT "short_term_guests_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_stays" ADD CONSTRAINT "short_term_stays_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_stays" ADD CONSTRAINT "short_term_stays_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "housekeeping_tasks_facility_date_idx" ON "housekeeping_tasks" USING btree ("facility_id","scheduled_date");--> statement-breakpoint
CREATE INDEX "housekeeping_tasks_stay_date_idx" ON "housekeeping_tasks" USING btree ("stay_id","scheduled_date");--> statement-breakpoint
CREATE INDEX "short_term_cash_categories_dir_sort_idx" ON "short_term_cash_categories" USING btree ("direction","sort_order");--> statement-breakpoint
CREATE INDEX "short_term_cash_tx_occurred_idx" ON "short_term_cash_transactions" USING btree ("occurred_on");--> statement-breakpoint
CREATE INDEX "short_term_cash_tx_facility_occurred_idx" ON "short_term_cash_transactions" USING btree ("facility_id","occurred_on");--> statement-breakpoint
CREATE INDEX "short_term_cash_tx_kind_reimbursed_idx" ON "short_term_cash_transactions" USING btree ("kind","reimbursed_at");--> statement-breakpoint
CREATE INDEX "short_term_guest_credit_usages_credit_idx" ON "short_term_guest_credit_usages" USING btree ("credit_id");--> statement-breakpoint
CREATE INDEX "short_term_guest_credits_facility_occurred_idx" ON "short_term_guest_credits" USING btree ("facility_id","occurred_on");--> statement-breakpoint
CREATE INDEX "short_term_guests_stay_idx" ON "short_term_guests" USING btree ("stay_id");--> statement-breakpoint
CREATE INDEX "short_term_stays_facility_status_idx" ON "short_term_stays" USING btree ("facility_id","status");--> statement-breakpoint
CREATE INDEX "short_term_stays_room_status_idx" ON "short_term_stays" USING btree ("room_id","status");--> statement-breakpoint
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
