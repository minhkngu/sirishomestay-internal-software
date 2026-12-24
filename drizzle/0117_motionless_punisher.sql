ALTER TABLE "tenants" ADD COLUMN "contact_channel" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "contact_handle" text DEFAULT '' NOT NULL;