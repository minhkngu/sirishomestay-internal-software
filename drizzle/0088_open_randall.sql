ALTER TABLE "hr_salary_advances" ADD COLUMN "status" text DEFAULT 'paid' NOT NULL;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD COLUMN "disbursed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD CONSTRAINT "hr_salary_advance_status_check" CHECK ("hr_salary_advances"."status" in ('pending','paid'));