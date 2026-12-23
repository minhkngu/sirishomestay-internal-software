import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { encodeSandboxCookie, loadAccessContext, recordAudit } from '@/modules/platform'
import { sandboxInput } from './schemas'

/**
 * Bắt đầu hoặc đổi chế độ xem thử: kiểm đây là quản trị viên thật, ghi một dòng nhật ký thật, trả giá trị cookie.
 * `realCtx` phải là người đăng nhập thật (không phải ngữ cảnh đang xem thử).
 */
export async function beginSandbox(db: DB, realCtx: AccessContext, input: unknown): Promise<{ cookie: string }> {
  if (!realCtx.isAdmin || realCtx.sandbox) throw new ForbiddenError()
  const parsed = sandboxInput.safeParse(input)
  if (!parsed.success) throw new ValidationError('Thông tin chưa hợp lệ')
  const { targetUserId, permissions, facilityIds, allFacilities } = parsed.data
  if (targetUserId === realCtx.userId) throw new ValidationError('Không cần xem thử như chính mình')
  const target = await loadAccessContext(db, targetUserId)
  if (!target) throw new NotFoundError('Không tìm thấy tài khoản đang hoạt động')
  await recordAudit(db, realCtx, {
    action: 'update',
    entity: 'sandbox',
    entityId: targetUserId,
    summary: `${realCtx.fullName} xem thử như ${target.fullName}`,
  })
  return { cookie: encodeSandboxCookie({ v: 1, targetUserId, permissions, facilityIds, allFacilities }) }
}
