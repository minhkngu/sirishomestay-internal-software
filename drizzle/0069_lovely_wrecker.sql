CREATE TABLE "hr_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	"description" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"rule_id" uuid,
	"rule_amount_snapshot" numeric(16, 2),
	"attendance_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_adjustments_kind_check" CHECK ("hr_adjustments"."kind" in ('allowance','violation','bonus')),
	CONSTRAINT "hr_adjustments_amount_check" CHECK ("hr_adjustments"."amount" >= 0 or "hr_adjustments"."kind" = 'allowance')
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
	"no_notice" boolean DEFAULT false NOT NULL,
	"paid_minutes" integer,
	"planned_start" timestamp with time zone,
	"planned_end" timestamp with time zone,
	"actual_start" timestamp with time zone,
	"actual_end" timestamp with time zone,
	"planned_breaks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"unpaid_breaks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_attendance_kind_check" CHECK ("hr_attendance"."kind" in ('shift','unpaid_leave','paid_leave','overtime','holiday_work','variance')),
	CONSTRAINT "hr_attendance_notice_check" CHECK (not "hr_attendance"."no_notice" or "hr_attendance"."kind" = 'unpaid_leave'),
	CONSTRAINT "hr_attendance_actual_check" CHECK ("hr_attendance"."actual_start" is null or "hr_attendance"."actual_end" is null or "hr_attendance"."actual_end" > "hr_attendance"."actual_start")
);
--> statement-breakpoint
ALTER TABLE "hr_attendance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"group" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"bank_name" text DEFAULT '' NOT NULL,
	"bank_account" text DEFAULT '' NOT NULL,
	"bank_account_name" text DEFAULT '' NOT NULL,
	"user_profile_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_employees_user_profile_id_unique" UNIQUE("user_profile_id"),
	CONSTRAINT "hr_employees_group_check" CHECK ("hr_employees"."group" in ('housekeeping','customer_service')),
	CONSTRAINT "hr_employees_dates_check" CHECK ("hr_employees"."end_date" is null or "hr_employees"."end_date" >= "hr_employees"."start_date")
);
--> statement-breakpoint
ALTER TABLE "hr_employees" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_employment_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"effective_date" date NOT NULL,
	"hourly_rate" numeric(16, 2),
	"shift_hourly_rates" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"monthly_salary" numeric(16, 2),
	"overtime_rate" numeric(16, 2),
	"fixed_allowance" numeric(16, 2),
	"fixed_allowances" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"social_insurance" numeric(16, 2),
	"insurance_salary" numeric(16, 2),
	"allowance_note" text DEFAULT '' NOT NULL,
	"weekly_schedule" jsonb,
	"monthly_days_off" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_terms_days_off_check" CHECK ("hr_employment_terms"."monthly_days_off" is null or "hr_employment_terms"."monthly_days_off" between 0 and 27)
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
	"payroll_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"paid_amount" numeric(16, 2) DEFAULT '0' NOT NULL,
	"retained_amount" numeric(16, 2) DEFAULT '0' NOT NULL,
	"recoveries" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_disbursement_month_check" CHECK ("hr_payroll_disbursements"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "hr_disbursement_amount_check" CHECK ("hr_payroll_disbursements"."paid_amount" >= 0 and "hr_payroll_disbursements"."retained_amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "hr_payroll_disbursements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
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
	"method" text DEFAULT 'cash' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_salary_advance_amount_check" CHECK ("hr_salary_advances"."amount" > 0),
	CONSTRAINT "hr_salary_advance_method_check" CHECK ("hr_salary_advances"."method" in ('cash','transfer'))
);
--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_shift_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"start_time" text NOT NULL,
	"end_time" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_shift_template_start_check" CHECK ("hr_shift_templates"."start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "hr_shift_template_end_check" CHECK ("hr_shift_templates"."end_time" ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$')
);
--> statement-breakpoint
ALTER TABLE "hr_shift_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"template_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_shifts_time_check" CHECK ("hr_shifts"."ends_at" > "hr_shifts"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "hr_shifts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_violation_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"penalty_type" text DEFAULT 'level' NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	"unit" text DEFAULT 'lần' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "hr_violation_rules_penalty_type_check" CHECK ("hr_violation_rules"."penalty_type" in ('level','actual'))
);
--> statement-breakpoint
ALTER TABLE "hr_violation_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "asset_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "asset_models" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchase_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "roles" DROP CONSTRAINT "roles_permissions_check";--> statement-breakpoint
ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_permission_check";--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD COLUMN "payroll_disbursement_id" uuid;--> statement-breakpoint
ALTER TABLE "hr_adjustments" ADD CONSTRAINT "hr_adjustments_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_adjustments" ADD CONSTRAINT "hr_adjustments_rule_id_hr_violation_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."hr_violation_rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_adjustments" ADD CONSTRAINT "hr_adjustments_attendance_id_hr_attendance_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."hr_attendance"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_adjustments" ADD CONSTRAINT "hr_adjustments_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_advance_recoveries" ADD CONSTRAINT "hr_advance_recoveries_version_id_hr_payroll_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."hr_payroll_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_advance_recoveries" ADD CONSTRAINT "hr_advance_recoveries_advance_id_hr_salary_advances_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."hr_salary_advances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_attendance" ADD CONSTRAINT "hr_attendance_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_attendance" ADD CONSTRAINT "hr_attendance_shift_id_hr_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."hr_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_attendance" ADD CONSTRAINT "hr_attendance_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_user_profile_id_user_profiles_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_employment_terms" ADD CONSTRAINT "hr_employment_terms_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_payroll_disbursement_events" ADD CONSTRAINT "hr_payroll_disbursement_events_disbursement_id_hr_payroll_disbursements_id_fk" FOREIGN KEY ("disbursement_id") REFERENCES "public"."hr_payroll_disbursements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_payroll_disbursement_events" ADD CONSTRAINT "hr_payroll_disbursement_events_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_payroll_disbursements" ADD CONSTRAINT "hr_payroll_disbursements_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_payroll_versions" ADD CONSTRAINT "hr_payroll_versions_finalized_by_user_profiles_id_fk" FOREIGN KEY ("finalized_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_payroll_versions" ADD CONSTRAINT "hr_payroll_versions_reopened_by_user_profiles_id_fk" FOREIGN KEY ("reopened_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD CONSTRAINT "hr_salary_advances_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD CONSTRAINT "hr_salary_advances_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_shifts" ADD CONSTRAINT "hr_shifts_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_shifts" ADD CONSTRAINT "hr_shifts_template_id_hr_shift_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."hr_shift_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hr_adjustments_employee_day_idx" ON "hr_adjustments" USING btree ("employee_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_adjustments_attendance_unique" ON "hr_adjustments" USING btree ("attendance_id") WHERE "hr_adjustments"."attendance_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "hr_recovery_version_advance_unique" ON "hr_advance_recoveries" USING btree ("version_id","advance_id");--> statement-breakpoint
CREATE INDEX "hr_recovery_advance_idx" ON "hr_advance_recoveries" USING btree ("advance_id");--> statement-breakpoint
CREATE INDEX "hr_attendance_employee_day_idx" ON "hr_attendance" USING btree ("employee_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_attendance_shift_unique" ON "hr_attendance" USING btree ("shift_id") WHERE "hr_attendance"."shift_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "hr_terms_employee_effective_unique" ON "hr_employment_terms" USING btree ("employee_id","effective_date");--> statement-breakpoint
CREATE INDEX "hr_disbursement_events_idx" ON "hr_payroll_disbursement_events" USING btree ("disbursement_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_disbursement_employee_month_unique" ON "hr_payroll_disbursements" USING btree ("employee_id","month");--> statement-breakpoint
CREATE INDEX "hr_disbursement_month_employee_idx" ON "hr_payroll_disbursements" USING btree ("month","employee_id");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_payroll_month_version_unique" ON "hr_payroll_versions" USING btree ("month","version");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_payroll_active_month_unique" ON "hr_payroll_versions" USING btree ("month") WHERE "hr_payroll_versions"."status" = 'finalized';--> statement-breakpoint
CREATE INDEX "hr_shifts_employee_start_active_idx" ON "hr_shifts" USING btree ("employee_id","starts_at") WHERE "hr_shifts"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "short_term_cash_transactions" ADD CONSTRAINT "short_term_cash_transactions_payroll_disbursement_id_hr_payroll_disbursements_id_fk" FOREIGN KEY ("payroll_disbursement_id") REFERENCES "public"."hr_payroll_disbursements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "short_term_cash_tx_payroll_disbursement_idx" ON "short_term_cash_transactions" USING btree ("payroll_disbursement_id");--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_permissions_check" CHECK ("roles"."permissions" <@ array[
  'hr','hr_view','hr_schedule','hr_schedule_view','hr_attendance','hr_attendance_view','hr_payroll','hr_payroll_view','tenants','contracts','meters','invoices','cashbook','assets','incidents','contacts','maintenance',
  'short_term_guests','housekeeping','short_term_cash','users','templates','import','settings',
  'audit','tenants_delete','contracts_delete','meters_delete','invoices_delete','cashbook_delete',
  'assets_delete','contacts_delete','maintenance_delete',
  'short_term_guests_delete','housekeeping_delete','short_term_cash_delete',
  'tenants_view','contracts_view','meters_view','invoices_view','cashbook_view','assets_view',
  'incidents_view','contacts_view','maintenance_view','short_term_guests_view','housekeeping_view',
  'short_term_cash_view','users_view','templates_view','settings_view'
]::text[]);--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_check" CHECK ("user_permissions"."permission" = any (array[
  'hr','hr_view','hr_schedule','hr_schedule_view','hr_attendance','hr_attendance_view','hr_payroll','hr_payroll_view','tenants','contracts','meters','invoices','cashbook','assets','incidents','contacts','maintenance',
  'short_term_guests','housekeeping','short_term_cash','users','templates','import','settings',
  'audit','tenants_delete','contracts_delete','meters_delete','invoices_delete','cashbook_delete',
  'assets_delete','contacts_delete','maintenance_delete',
  'short_term_guests_delete','housekeeping_delete','short_term_cash_delete',
  'tenants_view','contracts_view','meters_view','invoices_view','cashbook_view','assets_view',
  'incidents_view','contacts_view','maintenance_view','short_term_guests_view','housekeeping_view',
  'short_term_cash_view','users_view','templates_view','settings_view'
]::text[]));