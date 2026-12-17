ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_permission_check";
--> statement-breakpoint
INSERT INTO "user_permissions" ("user_id", "permission")
SELECT current_permission."user_id", mapping.new_permission
FROM "user_permissions" AS current_permission
JOIN (VALUES
  ('tenants_contracts', 'tenants'),
  ('tenants_contracts', 'contracts'),
  ('delete_contracts', 'contracts'),
  ('delete_contracts', 'contracts_delete'),
  ('billing', 'invoices'),
  ('billing', 'cashbook'),
  ('settings', 'users'),
  ('settings', 'templates'),
  ('settings', 'import'),
  ('settings', 'audit')
) AS mapping(old_permission, new_permission)
  ON current_permission."permission" = mapping.old_permission
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE "user_profiles" AS profile
SET "is_admin" = true
WHERE EXISTS (
  SELECT 1 FROM "user_permissions" AS permission
  WHERE permission."user_id" = profile."id" AND permission."permission" = 'settings'
);
--> statement-breakpoint
DELETE FROM "user_permissions"
WHERE "permission" IN ('tenants_contracts', 'delete_contracts', 'billing');
--> statement-breakpoint
-- Chặn ghi quyền cũ ngay. Migration sinh kế tiếp áp dụng ràng buộc và kiểm tra toàn bộ dữ liệu.
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_check"
CHECK ("permission" = ANY (array[
  'tenants','contracts','meters','invoices','cashbook','assets','incidents',
  'short_term_guests','housekeeping','short_term_cash','users','templates','import','settings',
  'audit','tenants_delete','contracts_delete','meters_delete','invoices_delete','cashbook_delete',
  'short_term_guests_delete','housekeeping_delete','short_term_cash_delete'
]::text[])) NOT VALID;
--> statement-breakpoint
INSERT INTO "roles" ("name", "permissions", "is_system")
VALUES ('Admin', array[
  'tenants','contracts','meters','invoices','cashbook','assets','incidents',
  'short_term_guests','housekeeping','short_term_cash','users','templates','import','settings',
  'audit','tenants_delete','contracts_delete','meters_delete','invoices_delete','cashbook_delete',
  'short_term_guests_delete','housekeeping_delete','short_term_cash_delete'
]::text[], true);
