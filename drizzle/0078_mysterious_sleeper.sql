ALTER TABLE "maintenance_jobs" ADD COLUMN "room_ids" uuid[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "maintenance_logs" ADD COLUMN "room_ids" uuid[] DEFAULT '{}' NOT NULL;