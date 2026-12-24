ALTER TABLE "finance_cash_entries" DROP CONSTRAINT "finance_cash_entries_kind_check";--> statement-breakpoint
ALTER TABLE "finance_cash_entries" ADD COLUMN "advance_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "finance_cash_entries_advance_unique" ON "finance_cash_entries" USING btree ("advance_id");--> statement-breakpoint
ALTER TABLE "finance_cash_entries" ADD CONSTRAINT "finance_cash_entries_advance_check" CHECK (("finance_cash_entries"."kind" = 'advance') = ("finance_cash_entries"."advance_id" is not null));--> statement-breakpoint
ALTER TABLE "finance_cash_entries" ADD CONSTRAINT "finance_cash_entries_kind_check" CHECK ("finance_cash_entries"."kind" in ('topup','withdraw','payment','advance'));