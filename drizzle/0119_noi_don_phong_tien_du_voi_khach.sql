-- P09C.3: nối lượt dọn và tiền dư cũ thẳng vào hồ sơ khách, suy từ khách chính của lượt ở.
UPDATE "housekeeping_tasks" t SET "tenant_id" = (
  SELECT g."tenant_id" FROM "short_term_guests" g
  WHERE g."stay_id" = t."stay_id" AND g."tenant_id" IS NOT NULL
  ORDER BY g."is_primary" DESC, g."created_at" LIMIT 1
)
WHERE t."tenant_id" IS NULL AND t."stay_id" IS NOT NULL;--> statement-breakpoint
UPDATE "short_term_guest_credits" c SET "tenant_id" = (
  SELECT g."tenant_id" FROM "short_term_guests" g
  WHERE g."stay_id" = c."stay_id" AND g."tenant_id" IS NOT NULL
  ORDER BY g."is_primary" DESC, g."created_at" LIMIT 1
)
WHERE c."tenant_id" IS NULL AND c."stay_id" IS NOT NULL;
