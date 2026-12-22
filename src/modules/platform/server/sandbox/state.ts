import { z } from 'zod'
import { PERMISSIONS, type AccessContext, type Permission } from '@/domain/access'

/** Cookie giữ trạng thái xem thử của quản trị viên (không lưu DB). */
export const SANDBOX_COOKIE = 'siris_sandbox'
export const SANDBOX_MAX_AGE_SEC = 28800

const cookieSchema = z.object({
  v: z.literal(1),
  targetUserId: z.uuid(),
  /** Quyền chỉnh tạm; không có thì dùng quyền thật của tài khoản đích. */
  permissions: z.array(z.enum(PERMISSIONS)).optional(),
  /** Cơ sở chỉnh tạm; không có thì dùng cơ sở thật của tài khoản đích. */
  facilityIds: z.array(z.uuid()).optional(),
})
export type SandboxCookie = z.infer<typeof cookieSchema>

export function encodeSandboxCookie(c: SandboxCookie): string {
  return encodeURIComponent(JSON.stringify(c))
}

/** Giá trị cookie hợp lệ, hoặc null (thiếu, hỏng, sai phiên bản, sai kiểu). */
export function parseSandboxCookie(raw: string | undefined): SandboxCookie | null {
  if (!raw) return null
  try {
    const parsed = cookieSchema.safeParse(JSON.parse(decodeURIComponent(raw)))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/**
 * Ngữ cảnh khi xem thử: danh tính, vai trò quản trị của tài khoản đích; quyền và cơ sở của đích hoặc bản chỉnh tạm
 * (đích là quản trị viên thì bỏ qua chỉnh tạm). Không sửa `real` hay `target`.
 */
export function buildSandboxContext(real: AccessContext, target: AccessContext, cookie: SandboxCookie): AccessContext {
  const useOverride = !target.isAdmin
  return {
    userId: target.userId,
    email: target.email,
    fullName: target.fullName,
    isAdmin: target.isAdmin,
    permissions:
      useOverride && cookie.permissions ? new Set<Permission>(cookie.permissions) : new Set(target.permissions),
    facilityIds: useOverride && cookie.facilityIds ? new Set(cookie.facilityIds) : new Set(target.facilityIds),
    facilityCount: target.facilityCount,
    sandbox: { realUserId: real.userId, realName: real.fullName },
  }
}
