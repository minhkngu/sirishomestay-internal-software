ALTER TABLE "facilities" ADD COLUMN "latitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "facilities" ADD COLUMN "longitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "facilities" ADD COLUMN "checkin_radius_m" integer;--> statement-breakpoint
ALTER TABLE "hr_attendance" ADD COLUMN "checkin_place" jsonb;--> statement-breakpoint
ALTER TABLE "hr_attendance" ADD COLUMN "checkout_place" jsonb;--> statement-breakpoint
ALTER TABLE "facilities" ADD CONSTRAINT "facilities_geo_pair_check" CHECK (("facilities"."latitude" is null) = ("facilities"."longitude" is null));--> statement-breakpoint
ALTER TABLE "facilities" ADD CONSTRAINT "facilities_geo_range_check" CHECK ("facilities"."latitude" between -90 and 90 and "facilities"."longitude" between -180 and 180 or "facilities"."latitude" is null);--> statement-breakpoint
ALTER TABLE "facilities" ADD CONSTRAINT "facilities_checkin_radius_check" CHECK ("facilities"."checkin_radius_m" is null or "facilities"."checkin_radius_m" between 20 and 2000);