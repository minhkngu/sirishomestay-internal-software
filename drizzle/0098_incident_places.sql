CREATE TABLE "incident_places" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"room_id" uuid,
	"location_area" text DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "incident_places_target_check" CHECK ("incident_places"."room_id" is not null or "incident_places"."location_area" <> '')
);
--> statement-breakpoint
ALTER TABLE "incident_places" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "incident_places" ADD CONSTRAINT "incident_places_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_places" ADD CONSTRAINT "incident_places_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incident_places_incident_idx" ON "incident_places" USING btree ("incident_id");--> statement-breakpoint
CREATE INDEX "incident_places_room_idx" ON "incident_places" USING btree ("room_id");