-- Nội dung chi gắn việc: Sửa chữa (chọn sự cố), Mua sắm (chọn món hàng), Khác.
UPDATE "short_term_cash_categories" SET "name" = 'Mua sắm'
WHERE "direction" = 'out' AND lower("name") = lower('Mua hàng')
  AND NOT EXISTS (SELECT 1 FROM "short_term_cash_categories" WHERE "direction" = 'out' AND lower("name") = lower('Mua sắm'));--> statement-breakpoint
UPDATE "short_term_cash_categories" SET "name" = 'Mua sắm'
WHERE "direction" = 'out' AND lower("name") = lower('Mua đồ / hỗ trợ khách')
  AND NOT EXISTS (SELECT 1 FROM "short_term_cash_categories" WHERE "direction" = 'out' AND lower("name") = lower('Mua sắm'));--> statement-breakpoint
UPDATE "short_term_cash_categories" SET "name" = 'Khác'
WHERE "direction" = 'out' AND lower("name") = lower('Chi phí phát sinh khác')
  AND NOT EXISTS (SELECT 1 FROM "short_term_cash_categories" WHERE "direction" = 'out' AND lower("name") = lower('Khác'));--> statement-breakpoint
INSERT INTO "short_term_cash_categories" ("direction", "name", "sort_order", "is_active")
SELECT 'out', v."name", v."sort_order", true
FROM (VALUES ('Sửa chữa', 20), ('Mua sắm', 21), ('Khác', 29)) AS v("name", "sort_order")
WHERE NOT EXISTS (
  SELECT 1 FROM "short_term_cash_categories" c WHERE c."direction" = 'out' AND lower(c."name") = lower(v."name")
);--> statement-breakpoint
UPDATE "short_term_cash_categories" SET "link_type" = 'incident' WHERE "direction" = 'out' AND "name" = 'Sửa chữa';--> statement-breakpoint
UPDATE "short_term_cash_categories" SET "link_type" = 'purchase' WHERE "direction" = 'out' AND "name" = 'Mua sắm';
