import { z } from 'zod'
import { PERMISSIONS } from '@/domain/access'

const accessFields = {
  fullName: z.string().trim().min(1, 'Nhập họ tên'),
  facilityIds: z.array(z.string().uuid()),
  permissions: z.array(z.enum(PERMISSIONS)),
  isAdmin: z.boolean().default(false),
  /** Vai trò đang gắn (vai trò sống: sửa vai trò là đổi quyền của người mang). `permissions` chỉ là quyền cấp riêng. */
  roleIds: z.array(z.string().uuid()).default([]),
  /** Phạm vi tất cả cơ sở, gồm cả cơ sở mở sau này; không dùng danh sách `facilityIds`. */
  allFacilities: z.boolean().default(false),
}

/** Người không phải admin phải có ít nhất một quyền riêng hoặc một vai trò. */
const needsPermission = (v: { isAdmin: boolean; permissions: unknown[]; roleIds: unknown[] }) =>
  v.isAdmin || v.permissions.length > 0 || v.roleIds.length > 0
const needsPermissionMessage = { message: 'Chọn ít nhất một quyền hoặc một vai trò', path: ['permissions'] }

const passwordField = z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự')

export const passwordInput = z
  .object({ password: passwordField, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: 'Hai mật khẩu không khớp', path: ['confirm'] })

export const userInput = z
  .object({
    email: z.string().trim().toLowerCase().email('Email không hợp lệ'),
    password: passwordField,
    ...accessFields,
  })
  .refine(needsPermission, needsPermissionMessage)

/** Hồ sơ người dùng mới (không có mật khẩu: mật khẩu chỉ đi vào tài khoản đăng nhập, không vào hồ sơ hay nhật ký). */
export const userProfileInput = z
  .object({
    email: z.string().trim().toLowerCase().email('Email không hợp lệ'),
    ...accessFields,
  })
  .refine(needsPermission, needsPermissionMessage)

/** Dữ liệu lưu quyền truy cập của người dùng đã có. */
export const userAccessInput = z
  .object({ ...accessFields, isActive: z.boolean() })
  .refine(needsPermission, needsPermissionMessage)

export const userUpdateInput = userAccessInput

export type UserInput = z.infer<typeof userInput>
export type UserProfileInput = z.infer<typeof userProfileInput>
export type UserAccessInput = z.infer<typeof userAccessInput>
