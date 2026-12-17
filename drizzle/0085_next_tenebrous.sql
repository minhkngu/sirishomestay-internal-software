ALTER TABLE "telegram_notification_rules" ADD COLUMN "schedule_date" text;--> statement-breakpoint
ALTER TABLE "telegram_notification_rules" ADD COLUMN "schedule_days" jsonb;