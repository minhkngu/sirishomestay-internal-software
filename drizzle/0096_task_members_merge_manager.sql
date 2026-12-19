-- Gộp vai trò "phụ trách" vào "thực hiện": người phụ trách cũ trở thành người thực hiện (cùng được sửa như admin).
UPDATE "task_members" SET "role" = 'assignee' WHERE "role" = 'manager';
