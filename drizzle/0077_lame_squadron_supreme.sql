CREATE TABLE "telegram_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bot_username" text DEFAULT 'sirispms_bot' NOT NULL,
	"chat_id" text NOT NULL,
	"message_thread_id" integer,
	"title" text NOT NULL,
	"chat_type" text DEFAULT 'supergroup' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_notification_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"event_type" text NOT NULL,
	"group_id" uuid NOT NULL,
	"facility_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"schedule_time" text,
	"message_template" text,
	"last_sent_date" text,
	"last_sent_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "telegram_user_id" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "telegram_username" text;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "telegram_linked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "telegram_notification_rules" ADD CONSTRAINT "telegram_notification_rules_group_id_telegram_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."telegram_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_groups_chat_thread_uidx" ON "telegram_groups" USING btree ("bot_username","chat_id",coalesce("message_thread_id", 0));--> statement-breakpoint
CREATE INDEX "telegram_notification_rules_event_enabled_idx" ON "telegram_notification_rules" USING btree ("event_type","enabled");--> statement-breakpoint
CREATE INDEX "telegram_notification_rules_group_idx" ON "telegram_notification_rules" USING btree ("group_id");--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_telegram_user_id_unique" UNIQUE("telegram_user_id");