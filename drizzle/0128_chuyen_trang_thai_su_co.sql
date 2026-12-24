-- Sự cố chỉ còn "Đang xử lý" và "Xong": "Mới" chuyển sang "Đang xử lý".
UPDATE "incidents" SET "status" = 'in_progress' WHERE "status" = 'new';--> statement-breakpoint
-- "Đã huỷ" không còn: xoá hẳn như nút Xoá (liên hệ gắn kèm trước, các bảng con xoá theo khoá ngoại).
DELETE FROM "contact_links" WHERE "entity_type" = 'incident'
  AND "entity_id" IN (SELECT "id" FROM "incidents" WHERE "status" = 'cancelled');--> statement-breakpoint
DELETE FROM "incidents" WHERE "status" = 'cancelled';
