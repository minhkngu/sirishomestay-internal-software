-- Đầu việc 02 (bước cuối của dữ liệu): người đã gắn vai trò sống chỉ giữ quyền riêng ngoài vai trò.
-- Chạy sau khi mã đọc quyền theo vai trò sống đã chạy ổn: quyền hiệu lực là hợp của vai trò và quyền riêng nên không đổi,
-- còn sửa vai trò từ đây tác động đúng người đang mang vai trò. Ảnh chụp trước chuyển nằm ở permission_migration_snapshots.
DELETE FROM "user_permissions" up
USING "user_roles" ur, "roles" r
WHERE up.user_id = ur.user_id
  AND r.id = ur.role_id
  AND up.permission = ANY (r.permissions);
