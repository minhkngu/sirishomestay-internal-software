ALTER TABLE "user_profiles" ADD COLUMN "telegram_user_id" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "telegram_username" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "telegram_linked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_telegram_user_id_unique" UNIQUE("telegram_user_id");