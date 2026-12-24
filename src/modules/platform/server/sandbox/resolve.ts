import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { loadAccessContext } from '../load-context'
import { buildSandboxContext, parseSandboxCookie } from './state'

/**
 * Ngữ cảnh xem thử từ cookie, hoặc null (dùng quyền thật): người thật không phải quản trị viên, cookie hỏng,
 * tài khoản đích không tồn tại hoặc bị khoá, hoặc đích chính là người thật.
 */
export async function resolveSandbox(
  db: DB,
  real: AccessContext,
  raw: string | undefined,
): Promise<AccessContext | null> {
  if (!real.isAdmin) return null
  const cookie = parseSandboxCookie(raw)
  if (!cookie || cookie.targetUserId === real.userId) return null
  const target = await loadAccessContext(db, cookie.targetUserId)
  return target ? buildSandboxContext(real, target, cookie) : null
}
