ALTER TABLE "short_term_stays" DROP CONSTRAINT "short_term_stays_dates";--> statement-breakpoint
ALTER TABLE "short_term_stays" ALTER COLUMN "facility_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "short_term_stays" ALTER COLUMN "room_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "short_term_stays" ALTER COLUMN "check_in_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "short_term_stays" ALTER COLUMN "check_out_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "short_term_stays" ADD CONSTRAINT "short_term_stays_dates" CHECK ("short_term_stays"."check_in_date" is null or "short_term_stays"."check_out_date" is null or "short_term_stays"."check_out_date" > "short_term_stays"."check_in_date");