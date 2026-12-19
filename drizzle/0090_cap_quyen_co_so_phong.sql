-- Tách quản lý cơ sở và phòng khỏi quyền Cài đặt, giữ nguyên việc mỗi người đang làm được:
-- mọi vai trò và người dùng được xem Cơ sở, Phòng (trước đây trang nào cũng mở);
-- ai đang có Cài đặt thì được cấp Sửa cơ sở, Sửa phòng và Xoá phòng.
UPDATE "roles"
SET "permissions" = ARRAY(SELECT DISTINCT unnest("permissions" || ARRAY['facilities_view', 'rooms_view']::text[]))
WHERE NOT ("permissions" @> ARRAY['facilities_view', 'rooms_view']::text[]);--> statement-breakpoint
UPDATE "roles"
SET "permissions" = ARRAY(SELECT DISTINCT unnest("permissions" || ARRAY['facilities', 'rooms', 'rooms_delete']::text[]))
WHERE "permissions" @> ARRAY['settings']::text[]
  AND NOT ("permissions" @> ARRAY['facilities', 'rooms', 'rooms_delete']::text[]);--> statement-breakpoint
INSERT INTO "user_permissions" ("user_id", "permission")
SELECT p."id", v."permission"
FROM "user_profiles" p
CROSS JOIN (VALUES ('facilities_view'), ('rooms_view')) AS v("permission")
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "user_permissions" ("user_id", "permission")
SELECT up."user_id", v."permission"
FROM "user_permissions" up
CROSS JOIN (VALUES ('facilities'), ('rooms'), ('rooms_delete')) AS v("permission")
WHERE up."permission" = 'settings'
ON CONFLICT DO NOTHING;
