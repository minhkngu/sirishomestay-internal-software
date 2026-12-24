ALTER TABLE "housekeeping_tasks" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD COLUMN "tenant_id" uuid;--> statement-breakpoint
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_term_guest_credits" ADD CONSTRAINT "short_term_guest_credits_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "housekeeping_tasks_tenant_idx" ON "housekeeping_tasks" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "short_term_guest_credits_tenant_idx" ON "short_term_guest_credits" USING btree ("tenant_id");