CREATE TABLE "hr_attendance_request_prompts" (
	"chat_id" text NOT NULL,
	"message_id" integer NOT NULL,
	"request_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_attendance_request_prompts_chat_id_message_id_pk" PRIMARY KEY("chat_id","message_id")
);
--> statement-breakpoint
ALTER TABLE "hr_attendance_request_prompts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_attendance_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"kind" text NOT NULL,
	"wrong_day" date NOT NULL,
	"attendance_id" uuid,
	"old_start" timestamp with time zone,
	"old_end" timestamp with time zone,
	"day" date NOT NULL,
	"shift_id" uuid,
	"template_id" uuid,
	"shift_label" text DEFAULT '' NOT NULL,
	"actual_start" timestamp with time zone NOT NULL,
	"actual_end" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"reject_reason" text DEFAULT '' NOT NULL,
	"telegram_messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_attendance_requests_kind_check" CHECK ("hr_attendance_requests"."kind" in ('wrong','missing')),
	CONSTRAINT "hr_attendance_requests_status_check" CHECK ("hr_attendance_requests"."status" in ('draft','pending','approved','rejected')),
	CONSTRAINT "hr_attendance_requests_time_check" CHECK ("hr_attendance_requests"."actual_end" > "hr_attendance_requests"."actual_start")
);
--> statement-breakpoint
ALTER TABLE "hr_attendance_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "hr_attendance_request_prompts" ADD CONSTRAINT "hr_attendance_request_prompts_request_id_hr_attendance_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."hr_attendance_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_attendance_requests" ADD CONSTRAINT "hr_attendance_requests_employee_id_hr_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."hr_employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_attendance_requests" ADD CONSTRAINT "hr_attendance_requests_created_by_user_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hr_attendance_requests_status_idx" ON "hr_attendance_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "hr_attendance_requests_employee_idx" ON "hr_attendance_requests" USING btree ("employee_id","day");