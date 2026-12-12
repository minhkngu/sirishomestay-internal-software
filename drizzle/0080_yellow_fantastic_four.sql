ALTER TABLE "payment_requests" DROP CONSTRAINT "payment_requests_kind_check";--> statement-breakpoint
ALTER TABLE "payment_requests" DROP CONSTRAINT "payment_requests_employee_id_hr_employees_id_fk";
--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "bank_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "bank_account" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "bank_account_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_requests" DROP COLUMN "kind";--> statement-breakpoint
ALTER TABLE "payment_requests" DROP COLUMN "employee_id";