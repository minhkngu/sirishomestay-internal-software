-- Đầu việc 02 của kế hoạch đề án: chuyển quyền sang vai trò sống và hai quyền duyệt nhân sự.
-- Chỉ thêm dữ liệu, không xoá cột hay dòng cũ: quyền hiệu lực của mọi tài khoản không đổi ở thời điểm chuyển.

-- 1. Chụp trạng thái trước chuyển để đối chiếu và phục hồi.
INSERT INTO "permission_migration_snapshots" ("label", "data")
SELECT '0110_truoc_chuyen_quyen', jsonb_build_object(
  'profiles', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'role_id', role_id, 'is_admin', is_admin, 'is_active', is_active)) FROM "user_profiles"), '[]'::jsonb),
  'permissions', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', user_id, 'permission', permission)) FROM "user_permissions"), '[]'::jsonb),
  'facilities', coalesce((SELECT jsonb_agg(jsonb_build_object('user_id', user_id, 'facility_id', facility_id)) FROM "user_facilities"), '[]'::jsonb),
  'roles', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name, 'permissions', permissions)) FROM "roles"), '[]'::jsonb)
)
ON CONFLICT ("label") DO NOTHING;--> statement-breakpoint

-- 2. Gắn vai trò sống chỉ khi tài khoản đang giữ đủ mọi quyền của vai trò.
-- Người từng bị rút bớt quyền không gắn (giữ nguyên quyền lẻ), nên không lấy lại quyền đã bị rút.
INSERT INTO "user_roles" ("user_id", "role_id")
SELECT p.id, p.role_id
FROM "user_profiles" p
JOIN "roles" r ON r.id = p.role_id
WHERE NOT EXISTS (
  SELECT 1 FROM unnest(r.permissions) AS rp(permission)
  WHERE NOT EXISTS (
    SELECT 1 FROM "user_permissions" up WHERE up.user_id = p.id AND up.permission = rp.permission
  )
)
ON CONFLICT DO NOTHING;--> statement-breakpoint

-- 3. Quyền Duyệt sửa chấm công: trước đây là quyền Chấm công và (nếu đã chọn người duyệt) được chọn trong danh sách.
INSERT INTO "user_permissions" ("user_id", "permission")
SELECT up.user_id, 'hr_attendance_approve'
FROM "user_permissions" up
WHERE up.permission = 'hr_attendance'
  AND (
    coalesce(jsonb_array_length((SELECT s.value -> 'userIds' FROM "app_settings" s WHERE s.key = 'attendanceCorrectionApprovers')), 0) = 0
    OR EXISTS (
      SELECT 1 FROM "app_settings" s, jsonb_array_elements_text(s.value -> 'userIds') AS e(id)
      WHERE s.key = 'attendanceCorrectionApprovers' AND e.id = up.user_id::text
    )
  )
ON CONFLICT DO NOTHING;--> statement-breakpoint

-- 4. Quyền Duyệt ứng lương: trước đây là quyền Duyệt chi và (nếu đã chọn người duyệt) được chọn trong danh sách.
INSERT INTO "user_permissions" ("user_id", "permission")
SELECT up.user_id, 'hr_advance_approve'
FROM "user_permissions" up
WHERE up.permission = 'payments_approve'
  AND (
    coalesce(jsonb_array_length((SELECT s.value -> 'userIds' FROM "app_settings" s WHERE s.key = 'salaryAdvanceApprovers')), 0) = 0
    OR EXISTS (
      SELECT 1 FROM "app_settings" s, jsonb_array_elements_text(s.value -> 'userIds') AS e(id)
      WHERE s.key = 'salaryAdvanceApprovers' AND e.id = up.user_id::text
    )
  )
ON CONFLICT DO NOTHING;--> statement-breakpoint

-- 5. Khi chưa chọn người duyệt nào, mọi vai trò có quyền nền đều duyệt được như trước: thêm quyền mới vào các vai trò đó.
-- Khi đã chọn người, chỉ những người được chọn có quyền mới (bước 3, 4), vai trò giữ nguyên.
UPDATE "roles"
SET permissions = array_append(permissions, 'hr_attendance_approve')
WHERE 'hr_attendance' = ANY (permissions)
  AND NOT ('hr_attendance_approve' = ANY (permissions))
  AND coalesce(jsonb_array_length((SELECT s.value -> 'userIds' FROM "app_settings" s WHERE s.key = 'attendanceCorrectionApprovers')), 0) = 0;--> statement-breakpoint

UPDATE "roles"
SET permissions = array_append(permissions, 'hr_advance_approve')
WHERE 'payments_approve' = ANY (permissions)
  AND NOT ('hr_advance_approve' = ANY (permissions))
  AND coalesce(jsonb_array_length((SELECT s.value -> 'userIds' FROM "app_settings" s WHERE s.key = 'salaryAdvanceApprovers')), 0) = 0;
