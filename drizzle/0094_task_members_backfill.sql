-- Chuyển người thực hiện cũ (tasks.assignee_id) sang bảng thành viên với vai trò "thực hiện".
INSERT INTO "task_members" ("task_id", "user_id", "role")
SELECT "id", "assignee_id", 'assignee' FROM "tasks" WHERE "assignee_id" IS NOT NULL
ON CONFLICT ("task_id", "user_id") DO NOTHING;
