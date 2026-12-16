CREATE TABLE "housekeeping_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"facility_id" uuid NOT NULL,
	"room_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"weekdays" integer[] DEFAULT '{}' NOT NULL,
	"start_date" date NOT NULL,
	"generated_until" date,
	"assigned_to" uuid,
	"note" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "housekeeping_schedules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD COLUMN "schedule_id" uuid;--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD COLUMN "planned_date" date;--> statement-breakpoint
ALTER TABLE "housekeeping_schedules" ADD CONSTRAINT "housekeeping_schedules_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "housekeeping_schedules" ADD CONSTRAINT "housekeeping_schedules_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "housekeeping_schedules" ADD CONSTRAINT "housekeeping_schedules_assigned_to_user_profiles_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "housekeeping_schedules_facility_idx" ON "housekeeping_schedules" USING btree ("facility_id","is_active");--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_schedule_id_housekeeping_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."housekeeping_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "housekeeping_tasks_schedule_planned_idx" ON "housekeeping_tasks" USING btree ("schedule_id","planned_date");