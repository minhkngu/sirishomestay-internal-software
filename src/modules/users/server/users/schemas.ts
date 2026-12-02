import { z } from 'zod'
import { PERMISSIONS } from '@/domain/access'

const accessFields = {
  fullName: z.string().trim().min(1, 'Nhập họ tên'),
  facilityIds: z.array(z.string().uuid()),
  permissions: z.array(z.enum(PERMISSIONS)),
  isAdmin: z.boolean().default(false),
  roleId: z.string().uuid().nullable().default(null),
}

/** Người không phải admin phải có ít nhất một quyền. */
const needsPermission = (v: { isAdmin: boolean; permissions: unknown[] }) => v.isAdmin || v.permissions.length > 0
const needsPermissionMessage = { message: 'Chọn ít nhất một quyền', path: ['permissions'] }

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
