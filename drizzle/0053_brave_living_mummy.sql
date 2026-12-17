ALTER TABLE "user_permissions" DROP CONSTRAINT "user_permissions_permission_check";--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_check" CHECK ("user_permissions"."permission" = any (array[
  'tenants','contracts','meters','invoices','cashbook','assets','incidents',
  'short_term_guests','housekeeping','short_term_cash','users','templates','import','settings',
  'audit','tenants_delete','contracts_delete','meters_delete','invoices_delete','cashbook_delete',
  'short_term_guests_delete','housekeeping_delete','short_term_cash_delete'
]::text[]));