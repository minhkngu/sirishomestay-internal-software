CREATE TABLE "hr_payroll_disbursement_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"disbursement_id" uuid NOT NULL,
	"paid_amount" numeric(16, 2) NOT NULL,
	"retained_amount" numeric(16, 2) NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_payroll_disbursement_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_payroll_disbursements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"month" text NOT NULL,
	"payroll_amount" numeric(16, 2) NOT NULL,
	"paid_amount" numeric(16, 2) DEFAULT '0' NOT NULL,
	"retained_amount" numeric(16, 2) DEFAULT '0' NOT NULL,
	"recoveries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_disbursement_month_check" CHECK ("hr_payroll_disbursements"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "hr_disbursement_amount_check" CHECK ("hr_payroll_disbursements"."payroll_amount" >= 0 and "hr_payroll_disbursements"."paid_amount" >= 0 and "hr_payroll_disbursements"."retained_amount" >= 0 and "hr_payroll_disbursements"."paid_amount" + "hr_payroll_disbursements"."retained_amount" <= "hr_payroll_disbursements"."payroll_amount")
);
--> statement-breakpoint
ALTER TABLE "hr_payroll_disbursements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "hr_payroll_disbursement_events" ADD CONSTRAINT "hr_payroll_disbursement_events_disbursement_id_hr_payroll_disbursements_id_fk" FOREIGN KEY ("disbursement_id") REFERENCES "public"."hr_payroll_disbursements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_payroll_disbursement_events" ADD CONSTRAINT "hr_payroll_disbursement_events_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_payroll_disbursements" ADD CONSTRAINT "hr_payroll_disbursements_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hr_disbursement_events_idx" ON "hr_payroll_disbursement_events" USING btree ("disbursement_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_disbursement_employee_month_unique" ON "hr_payroll_disbursements" USING btree ("employee_id","month");