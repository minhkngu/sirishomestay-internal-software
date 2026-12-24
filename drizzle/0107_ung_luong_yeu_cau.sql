CREATE TABLE "hr_salary_advance_prompts" (
	"chat_id" text NOT NULL,
	"message_id" integer NOT NULL,
	"advance_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hr_salary_advance_prompts_chat_id_message_id_pk" PRIMARY KEY("chat_id","message_id")
);
--> statement-breakpoint
ALTER TABLE "hr_salary_advance_prompts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" DROP CONSTRAINT "hr_salary_advance_status_check";--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD COLUMN "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD COLUMN "decided_by" uuid;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD COLUMN "reject_reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD COLUMN "telegram_messages" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "hr_salary_advance_prompts" ADD CONSTRAINT "hr_salary_advance_prompts_advance_id_hr_salary_advances_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."hr_salary_advances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD CONSTRAINT "hr_salary_advances_decided_by_user_profiles_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."user_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "hr_salary_advance_one_requested_unique" ON "hr_salary_advances" USING btree ("employee_id") WHERE "hr_salary_advances"."status" = 'requested';--> statement-breakpoint
ALTER TABLE "hr_salary_advances" ADD CONSTRAINT "hr_salary_advance_status_check" CHECK ("hr_salary_advances"."status" in ('requested','pending','paid','rejected','cancelled'));