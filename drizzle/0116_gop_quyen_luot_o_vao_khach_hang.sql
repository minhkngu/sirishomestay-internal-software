-- Đầu việc 02: gộp quyền Lượt ở ngắn hạn (`short_term_guests*`) vào Khách hàng (`tenants*`), quy đổi 1–1 để không ai mất quyền.
-- Chạy trước khi siết ràng buộc: chuyển quyền riêng của người dùng và mẫu quyền của vai trò, bỏ trùng, rồi mới thu hẹp danh sách cho phép.
INSERT INTO "user_permissions" ("user_id", "permission")
SELECT "user_id",
  CASE "permission"
    WHEN 'short_term_guests' THEN 'tenants'
    WHEN 'short_term_guests_view' THEN 'tenants_view'
    WHEN 'short_term_guests_delete' THEN 'tenants_delete'
  END
FROM "user_permissions"
WHERE "permission" IN ('short_term_guests', 'short_term_guests_view', 'short_term_guests_delete')
ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "user_permissions" WHERE "permission" IN ('short_term_guests', 'short_term_guests_view', 'short_term_guests_delete');--> statement-breakpoint
UPDATE "roles" SET "permissions" = ARRAY(
  SELECT DISTINCT CASE p
    WHEN 'short_term_guests' THEN 'tenants'
    WHEN 'short_term_guests_view' THEN 'tenants_view'
    WHEN 'short_term_guests_delete' THEN 'tenants_delete'
    ELSE p
  END
  FROM unnest("permissions") AS p
)
WHERE "permissions" && ARRAY['short_term_guests', 'short_term_guests_view', 'short_term_guests_delete']::text[];--> statement-breakpoint
ALTER TABLE "roles" DROP CONSTRAINT "roles_permissions_check";--> statement-breakpoint
ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_permission_check";--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_permissions_check" CHECK ("roles"."permissions" <@ array[
  'facilities','facilities_view','rooms','rooms_view','rooms_delete',
  'hr','hr_view','hr_schedule','hr_schedule_view','hr_attendance','hr_attendance_view','hr_payroll','hr_payroll_view','payments','payments_view','payments_approve','payments_pay','finance_internal','hr_attendance_approve','hr_advance_approve','tenants','contracts','meters','invoices','cashbook','assets','catalog','purchasing','incidents','contacts','maintenance','tasks',
  'housekeeping','short_term_cash','users','templates','import','settings',
  'audit','tenants_delete','contracts_delete','meters_delete','invoices_delete','cashbook_delete',
  'assets_delete','catalog_delete','purchasing_delete','contacts_delete','maintenance_delete',
  'housekeeping_delete','short_term_cash_delete',
  'tenants_view','contracts_view','meters_view','invoices_view','cashbook_view','assets_view','catalog_view','purchasing_view',
  'incidents_view','contacts_view','maintenance_view','housekeeping_view',
  'short_term_cash_view','users_view','templates_view','settings_view'
]::text[]);--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_check" CHECK ("user_permissions"."permission" = any (array[
  'facilities','facilities_view','rooms','rooms_view','rooms_delete',
  'hr','hr_view','hr_schedule','hr_schedule_view','hr_attendance','hr_attendance_view','hr_payroll','hr_payroll_view','payments','payments_view','payments_approve','payments_pay','finance_internal','hr_attendance_approve','hr_advance_approve','tenants','contracts','meters','invoices','cashbook','assets','catalog','purchasing','incidents','contacts','maintenance','tasks',
  'housekeeping','short_term_cash','users','templates','import','settings',
  'audit','tenants_delete','contracts_delete','meters_delete','invoices_delete','cashbook_delete',
  'assets_delete','catalog_delete','purchasing_delete','contacts_delete','maintenance_delete',
  'housekeeping_delete','short_term_cash_delete',
  'tenants_view','contracts_view','meters_view','invoices_view','cashbook_view','assets_view','catalog_view','purchasing_view',
  'incidents_view','contacts_view','maintenance_view','housekeeping_view',
  'short_term_cash_view','users_view','templates_view','settings_view'
]::text[]));