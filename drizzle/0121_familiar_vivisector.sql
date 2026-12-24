CREATE TABLE "telegram_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operation_id" uuid,
	"event_type" text NOT NULL,
	"rule_id" uuid,
	"facility_id" uuid,
	"attempted" integer NOT NULL,
	"sent" integer NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "telegram_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD COLUMN "operation_id" uuid;--> statement-breakpoint
CREATE INDEX "telegram_deliveries_operation_idx" ON "telegram_deliveries" USING btree ("operation_id");--> statement-breakpoint
CREATE INDEX "telegram_deliveries_created_idx" ON "telegram_deliveries" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_operation_idx" ON "audit_logs" USING btree ("operation_id");