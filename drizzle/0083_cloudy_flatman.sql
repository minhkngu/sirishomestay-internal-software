CREATE TABLE "finance_cash_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"occurred_on" date NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"request_id" uuid,
	"request_code" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finance_cash_entries_kind_check" CHECK ("finance_cash_entries"."kind" in ('topup','withdraw','payment')),
	CONSTRAINT "finance_cash_entries_amount_check" CHECK ("finance_cash_entries"."amount" > 0),
	CONSTRAINT "finance_cash_entries_request_check" CHECK (("finance_cash_entries"."kind" = 'payment') = ("finance_cash_entries"."request_id" is not null))
);
--> statement-breakpoint
CREATE INDEX "finance_cash_entries_occurred_idx" ON "finance_cash_entries" USING btree ("occurred_on","created_at");--> statement-breakpoint
CREATE INDEX "finance_cash_entries_request_idx" ON "finance_cash_entries" USING btree ("request_id");