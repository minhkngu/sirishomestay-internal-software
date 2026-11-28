CREATE TABLE "housekeeping_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"facility_id" uuid NOT NULL,
	"room_id" uuid NOT NULL,
	"stay_id" uuid,
	"scheduled_date" date NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'auto' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"assigned_to" uuid,
	"completed_by" uuid,
	"completed_at" timestamp with time zone,
	"guest_notified_at" timestamp with time zone,
	"guest_notified_by" uuid,
	"note" text DEFAULT '' NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "short_term_guests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stay_id" uuid NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"full_name" text NOT NULL,
	"nationality" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"id_type" text DEFAULT 'passport' NOT NULL,
	"id_number" text DEFAULT '' NOT NULL,
	"is_visa_free" boolean DEFAULT false NOT NULL,
	"visa_expiry" date,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "short_term_stays" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"facility_id" uuid NOT NULL,
	"room_id" uuid NOT NULL,
	"check_in_date" date NOT NULL,
	"check_out_date" date NOT NULL,
	"status" text DEFAULT 'checked_in' NOT NULL,
	"contact_channel" text DEFAULT 'zalo' NOT NULL,
	"contact_handle" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"checked_out_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "short_term_stays_dates" CHECK ("short_term_stays"."check_out_date" > "short_term_stays"."check_in_date")
);
--> statement-breakpoint
ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_permission_check";--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_assigned_to_user_profiles_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."user_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guests" ADD CONSTRAINT "short_term_guests_stay_id_short_term_stays_id_fk" FOREIGN KEY ("stay_id") REFERENCES "public"."short_term_stays"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_stays" ADD CONSTRAINT "short_term_stays_facility_id_facilities_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facilities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_stays" ADD CONSTRAINT "short_term_stays_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "housekeeping_tasks_facility_date_idx" ON "housekeeping_tasks" USING btree ("facility_id","scheduled_date");--> statement-breakpoint
CREATE INDEX "housekeeping_tasks_stay_date_idx" ON "housekeeping_tasks" USING btree ("stay_id","scheduled_date");--> statement-breakpoint
CREATE INDEX "short_term_guests_stay_idx" ON "short_term_guests" USING btree ("stay_id");--> statement-breakpoint
CREATE INDEX "short_term_stays_facility_status_idx" ON "short_term_stays" USING btree ("facility_id","status");--> statement-breakpoint
CREATE INDEX "short_term_stays_room_status_idx" ON "short_term_stays" USING btree ("room_id","status");--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_check" CHECK ("user_permissions"."permission" in ('tenants_contracts','delete_contracts','billing','meters','assets','incidents','short_term_guests','housekeeping','settings'));