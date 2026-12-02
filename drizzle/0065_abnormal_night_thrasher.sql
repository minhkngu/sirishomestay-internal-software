CREATE TABLE "hr_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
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
ALTER TABLE "hr_shifts" ADD CONSTRAINT "hr_shifts_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hr_shifts_employee_start_active_idx" ON "hr_shifts" USING btree ("employee_id","starts_at") WHERE "hr_shifts"."deleted_at" is null;