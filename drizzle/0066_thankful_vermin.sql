CREATE TABLE "hr_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	"description" text NOT NULL,
	"rule_id" uuid,
	"attendance_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_adjustments_kind_check" CHECK ("hr_adjustments"."kind" in ('allowance','violation')),
	CONSTRAINT "hr_adjustments_amount_check" CHECK ("hr_adjustments"."amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "hr_adjustments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_advance_recoveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid NOT NULL,
	"advance_id" uuid NOT NULL,
	"amount" numeric(16, 2) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_advance_recoveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"shift_id" uuid,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"planned_start" timestamp with time zone,
	"planned_end" timestamp with time zone,
	"actual_start" timestamp with time zone,
	"actual_end" timestamp with time zone,
	"unpaid_breaks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_attendance_kind_check" CHECK ("hr_attendance"."kind" in ('shift','unpaid_leave','paid_leave','overtime','holiday_work','variance')),
	CONSTRAINT "hr_attendance_actual_check" CHECK ("hr_attendance"."actual_start" is null or "hr_attendance"."actual_end" is null or "hr_attendance"."actual_end" > "hr_attendance"."actual_start")
);
--> statement-breakpoint
ALTER TABLE "hr_attendance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_employment_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"effective_date" date NOT NULL,
	"hourly_rate" numeric(16, 2),
	"monthly_salary" numeric(16, 2),
	"overtime_rate" numeric(16, 2),
	"fixed_allowance" numeric(16, 2),
	"weekly_schedule" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_employment_terms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_holidays" (
	"day" date PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"multiplier" numeric(10, 4) NOT NULL,
	CONSTRAINT "hr_holidays_multiplier_check" CHECK ("hr_holidays"."multiplier" > 0)
);
--> statement-breakpoint
ALTER TABLE "hr_holidays" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_payroll_coordinator" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	CONSTRAINT "hr_payroll_coordinator_singleton_check" CHECK ("hr_payroll_coordinator"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "hr_payroll_coordinator" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_payroll_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" text NOT NULL,
	"version" integer NOT NULL,
	"status" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"finalized_by" uuid NOT NULL,
	"finalized_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reopened_by" uuid,
	"reopened_at" timestamp with time zone,
	"reopen_reason" text,
	CONSTRAINT "hr_payroll_status_check" CHECK ("hr_payroll_versions"."status" in ('finalized','reopened'))
);
--> statement-breakpoint
ALTER TABLE "hr_payroll_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_salary_advances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"paid_on" date NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	"start_month" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_salary_advance_amount_check" CHECK ("hr_salary_advances"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_violation_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "hr_violation_rules_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "hr_violation_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "hr_adjustments" ADD CONSTRAINT "hr_adjustments_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_adjustments" ADD CONSTRAINT "hr_adjustments_rule_id_hr_violation_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."hr_violation_rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_adjustments" ADD CONSTRAINT "hr_adjustments_attendance_id_hr_attendance_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."hr_attendance"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_adjustments" ADD CONSTRAINT "hr_adjustments_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_advance_recoveries" ADD CONSTRAINT "hr_advance_recoveries_version_id_hr_payroll_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."hr_payroll_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_advance_recoveries" ADD CONSTRAINT "hr_advance_recoveries_advance_id_hr_salary_advances_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."hr_salary_advances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_attendance" ADD CONSTRAINT "hr_attendance_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_attendance" ADD CONSTRAINT "hr_attendance_shift_id_hr_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."hr_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_attendance" ADD CONSTRAINT "hr_attendance_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_employment_terms" ADD CONSTRAINT "hr_employment_terms_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_payroll_versions" ADD CONSTRAINT "hr_payroll_versions_finalized_by_user_profiles_id_fk" FOREIGN KEY ("finalized_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_payroll_versions" ADD CONSTRAINT "hr_payroll_versions_reopened_by_user_profiles_id_fk" FOREIGN KEY ("reopened_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD CONSTRAINT "hr_salary_advances_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD CONSTRAINT "hr_salary_advances_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hr_adjustments_employee_day_idx" ON "hr_adjustments" USING btree ("employee_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_adjustments_attendance_unique" ON "hr_adjustments" USING btree ("attendance_id") WHERE "hr_adjustments"."attendance_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "hr_recovery_version_advance_unique" ON "hr_advance_recoveries" USING btree ("version_id","advance_id");--> statement-breakpoint
CREATE INDEX "hr_recovery_advance_idx" ON "hr_advance_recoveries" USING btree ("advance_id");--> statement-breakpoint
CREATE INDEX "hr_attendance_employee_day_idx" ON "hr_attendance" USING btree ("employee_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_attendance_shift_unique" ON "hr_attendance" USING btree ("shift_id") WHERE "hr_attendance"."shift_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "hr_terms_employee_effective_unique" ON "hr_employment_terms" USING btree ("employee_id","effective_date");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_payroll_month_version_unique" ON "hr_payroll_versions" USING btree ("month","version");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_payroll_active_month_unique" ON "hr_payroll_versions" USING btree ("month") WHERE "hr_payroll_versions"."status" = 'finalized';