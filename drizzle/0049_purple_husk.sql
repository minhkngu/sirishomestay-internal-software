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
ALTER TABLE "short_term_cash_transactions" DROP CONSTRAINT "short_term_cash_tx_change_method_check";--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "change_return_credit_id" uuid;--> statement-breakpoint
ALTER TABLE "short_term_guest_credit_usages" ADD CONSTRAINT "short_term_guest_credit_usages_credit_id_short_term_guest_credits_id_fk" FOREIGN KEY ("credit_id") REFERENCES "public"."short_term_guest_credits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credit_usages" ADD CONSTRAINT "short_term_guest_credit_usages_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credit_usages" ADD CONSTRAINT "short_term_guest_credit_usages_cash_transaction_id_short_term_cash_transactions_id_fk" FOREIGN KEY ("cash_transaction_id") REFERENCES "public"."short_term_cash_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credit_usages" ADD CONSTRAINT "short_term_guest_credit_usages_recorded_by_user_profiles_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD CONSTRAINT "short_term_guest_credits_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD CONSTRAINT "short_term_guest_credits_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD CONSTRAINT "short_term_guest_credits_source_transaction_id_short_term_cash_transactions_id_fk" FOREIGN KEY ("source_transaction_id") REFERENCES "public"."short_term_cash_transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD CONSTRAINT "short_term_guest_credits_recorded_by_user_profiles_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "short_term_guest_credit_usages_credit_idx" ON "short_term_guest_credit_usages" USING btree ("credit_id");--> statement-breakpoint
CREATE INDEX "short_term_guest_credits_facility_occurred_idx" ON "short_term_guest_credits" USING btree ("facility_id","occurred_on");--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_tx_change_method_check" CHECK ("short_term_cash_transactions"."change_return_method" is null or "short_term_cash_transactions"."change_return_method" in ('cash_fund','staff_advance','from_box','guest_credit'));