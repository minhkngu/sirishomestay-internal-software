-- Việc cũ: lúc nhập chính là ngày giao đang lưu.
UPDATE "tasks" SET "recorded_at" = "created_at";--> statement-breakpoint
-- Phòng hoặc khu chung đã chọn của việc cũ thành vị trí đầu tiên.
INSERT INTO "task_places" ("task_id", "room_id", "location_area", "sort_order")
SELECT t."id", t."room_id", CASE WHEN t."room_id" IS NULL THEN t."location_area" ELSE '' END, 0 FROM "tasks" t
WHERE t."room_id" IS NOT NULL OR t."location_area" <> '';
