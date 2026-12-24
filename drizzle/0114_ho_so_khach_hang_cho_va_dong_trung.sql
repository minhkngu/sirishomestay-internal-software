DROP INDEX "customer_review_items_open_pair_unique";--> statement-breakpoint
ALTER TABLE "customer_review_items" ALTER COLUMN "tenant_a_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD COLUMN "link_state" text DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD COLUMN "duplicate_of_guest_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_review_items" ADD COLUMN "source_table" text;--> statement-breakpoint
ALTER TABLE "customer_review_items" ADD COLUMN "source_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_review_items" ADD COLUMN "stay_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "short_term_guests_stay_id_unique" ON "short_term_guests" USING btree ("stay_id","id");--> statement-breakpoint
CREATE INDEX "short_term_guests_duplicate_of_idx" ON "short_term_guests" USING btree ("duplicate_of_guest_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_review_items_open_source_unique" ON "customer_review_items" USING btree ("kind","source_table","source_id") WHERE "customer_review_items"."status" = 'open' and "customer_review_items"."source_id" is not null;--> statement-breakpoint
CREATE INDEX "customer_review_items_source_idx" ON "customer_review_items" USING btree ("source_table","source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_review_items_open_pair_unique" ON "customer_review_items" USING btree ("kind","tenant_a_id",coalesce("tenant_b_id", "tenant_a_id")) WHERE "customer_review_items"."status" = 'open' and "customer_review_items"."source_id" is null;--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD CONSTRAINT "short_term_guests_link_state_check" CHECK ("short_term_guests"."link_state" in ('normal','pending','duplicate_confirmed'));--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD CONSTRAINT "short_term_guests_duplicate_not_self" CHECK ("short_term_guests"."duplicate_of_guest_id" is distinct from "short_term_guests"."id");--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD CONSTRAINT "short_term_guests_duplicate_state_check" CHECK (("short_term_guests"."link_state" = 'duplicate_confirmed') = ("short_term_guests"."duplicate_of_guest_id" is not null));--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD CONSTRAINT "short_term_guests_unlinked_states_check" CHECK ("short_term_guests"."link_state" = 'normal' or "short_term_guests"."tenant_id" is null);--> statement-breakpoint
ALTER TABLE "customer_review_items" ADD CONSTRAINT "customer_review_items_subject_check" CHECK ("customer_review_items"."tenant_a_id" is not null or "customer_review_items"."source_id" is not null);