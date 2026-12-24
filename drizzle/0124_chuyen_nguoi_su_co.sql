-- Sự cố cũ: lúc nhập chính là ngày báo đang lưu.
UPDATE "incidents" SET "recorded_at" = "created_at";--> statement-breakpoint
-- Người xử lý cũ của sự cố thành người thực hiện.
INSERT INTO "incident_members" ("incident_id", "user_id", "role")
SELECT i."id", i."assignee_id", 'assignee' FROM "incidents" i
WHERE i."assignee_id" IS NOT NULL
ON CONFLICT ("incident_id", "user_id") DO NOTHING;--> statement-breakpoint
-- Chỉ người có tên mới mở được sự cố: sự cố cũ chưa có người thực hiện đang làm thì giao cho các quản trị viên đang hoạt động.
INSERT INTO "incident_members" ("incident_id", "user_id", "role")
SELECT i."id", u."id", 'assignee' FROM "incidents" i
CROSS JOIN "user_profiles" u
WHERE u."is_admin" AND u."is_active"
  AND NOT EXISTS (
    SELECT 1 FROM "incident_members" m
    JOIN "user_profiles" a ON a."id" = m."user_id" AND a."is_active"
    WHERE m."incident_id" = i."id" AND m."role" = 'assignee'
  )
ON CONFLICT ("incident_id", "user_id") DO UPDATE SET "role" = 'assignee';
