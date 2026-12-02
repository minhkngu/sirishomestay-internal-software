ALTER TABLE "short_term_cash_categories" ADD COLUMN "link_type" text;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "incident_id" uuid;