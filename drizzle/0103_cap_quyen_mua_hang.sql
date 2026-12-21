-- Tách Mua hàng khỏi quyền Tài sản, giữ nguyên việc mỗi người đang làm được:
-- ai (hoặc vai trò nào) đang có Sửa, Xem, Xoá tài sản thì được cấp Sửa, Xem, Xoá mua hàng.
UPDATE "roles"
SET "permissions" = ARRAY(
  SELECT DISTINCT unnest(
    "permissions"
    || CASE WHEN "permissions" @> ARRAY['assets']::text[] THEN ARRAY['purchasing']::text[] ELSE ARRAY[]::text[] END
    || CASE WHEN "permissions" @> ARRAY['assets_view']::text[] THEN ARRAY['purchasing_view']::text[] ELSE ARRAY[]::text[] END
    || CASE WHEN "permissions" @> ARRAY['assets_delete']::text[] THEN ARRAY['purchasing_delete']::text[] ELSE ARRAY[]::text[] END
  )
)
WHERE "permissions" && ARRAY['assets', 'assets_view', 'assets_delete']::text[];--> statement-breakpoint
INSERT INTO "user_permissions" ("user_id", "permission")
SELECT "user_id",
  CASE "permission"
    WHEN 'assets' THEN 'purchasing'
    WHEN 'assets_view' THEN 'purchasing_view'
    ELSE 'purchasing_delete'
  END
FROM "user_permissions"
WHERE "permission" IN ('assets', 'assets_view', 'assets_delete')
ON CONFLICT DO NOTHING;
