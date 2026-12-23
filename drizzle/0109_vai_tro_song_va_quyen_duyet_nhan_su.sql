CREATE TABLE "permission_migration_snapshots" (
	"label" text PRIMARY KEY NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "permission_migration_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	CONSTRAINT "user_roles_user_id_role_id_pk" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
ALTER TABLE "user_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "roles" DROP CONSTRAINT "roles_permissions_check";--> statement-breakpoint
ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_permission_check";--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN "all_facilities" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_roles_role_id_idx" ON "user_roles" USING btree ("role_id");--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_permissions_check" CHECK ("roles"."permissions" <@ array[
  'facilities','facilities_view','rooms','rooms_view','rooms_delete',
  'hr','hr_view','hr_schedule','hr_schedule_view','hr_attendance','hr_attendance_view','hr_payroll','hr_payroll_view','payments','payments_view','payments_approve','payments_pay','finance_internal','hr_attendance_approve','hr_advance_approve','tenants','contracts','meters','invoices','cashbook','assets','catalog','purchasing','incidents','contacts','maintenance','tasks',
  'short_term_guests','housekeeping','short_term_cash','users','templates','import','settings',
  'audit','tenants_delete','contracts_delete','meters_delete','invoices_delete','cashbook_delete',
  'assets_delete','catalog_delete','purchasing_delete','contacts_delete','maintenance_delete',
  'short_term_guests_delete','housekeeping_delete','short_term_cash_delete',
  'tenants_view','contracts_view','meters_view','invoices_view','cashbook_view','assets_view','catalog_view','purchasing_view',
  'incidents_view','contacts_view','maintenance_view','short_term_guests_view','housekeeping_view',
  'short_term_cash_view','users_view','templates_view','settings_view'
]::text[]);--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_check" CHECK ("user_permissions"."permission" = any (array[
  'facilities','facilities_view','rooms','rooms_view','rooms_delete',
  'hr','hr_view','hr_schedule','hr_schedule_view','hr_attendance','hr_attendance_view','hr_payroll','hr_payroll_view','payments','payments_view','payments_approve','payments_pay','finance_internal','hr_attendance_approve','hr_advance_approve','tenants','contracts','meters','invoices','cashbook','assets','catalog','purchasing','incidents','contacts','maintenance','tasks',
  'short_term_guests','housekeeping','short_term_cash','users','templates','import','settings',
  'audit','tenants_delete','contracts_delete','meters_delete','invoices_delete','cashbook_delete',
  'assets_delete','catalog_delete','purchasing_delete','contacts_delete','maintenance_delete',
  'short_term_guests_delete','housekeeping_delete','short_term_cash_delete',
  'tenants_view','contracts_view','meters_view','invoices_view','cashbook_view','assets_view','catalog_view','purchasing_view',
  'incidents_view','contacts_view','maintenance_view','short_term_guests_view','housekeeping_view',
  'short_term_cash_view','users_view','templates_view','settings_view'
]::text[]));