ALTER TABLE "short_term_cash_transactions" ADD COLUMN "fund_status" text DEFAULT 'in_fund' NOT NULL;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "collected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "collected_on" date;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "collected_by" uuid;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "change_due_amount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "change_returned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "change_returned_on" date;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "change_returned_by" uuid;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "change_return_method" text;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "change_return_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "change_return_advance_tx_id" uuid;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_collected_by_user_profiles_id_fk" FOREIGN KEY ("collected_by") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_change_returned_by_user_profiles_id_fk" FOREIGN KEY ("change_returned_by") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_change_return_staff_id_user_profiles_id_fk" FOREIGN KEY ("change_return_staff_id") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_tx_fund_status_check" CHECK ("short_term_cash_transactions"."fund_status" in ('in_fund','in_box'));--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_tx_change_due_check" CHECK ("short_term_cash_transactions"."change_due_amount" >= 0 and "short_term_cash_transactions"."change_due_amount" < "short_term_cash_transactions"."amount");--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_tx_change_method_check" CHECK ("short_term_cash_transactions"."change_return_method" is null or "short_term_cash_transactions"."change_return_method" in ('cash_fund','staff_advance','from_box'));