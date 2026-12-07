DROP INDEX "telegram_groups_chat_thread_uidx";--> statement-breakpoint
ALTER TABLE "telegram_groups" ADD COLUMN "bot_username" text DEFAULT 'sirispms_bot' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_groups_chat_thread_uidx" ON "telegram_groups" USING btree ("bot_username","chat_id",coalesce("message_thread_id", 0));