import { ForbiddenError } from '@/domain/errors'
import type { AccessContext } from '@/domain/access'

/** Chặn thao tác có tác dụng ngoài DB (tài khoản đăng nhập) khi quản trị viên đang xem thử. */
export function assertNotSandbox(ctx: AccessContext): void {
  if (ctx.sandbox) throw new ForbiddenError('Không dùng được khi đang xem thử')
}
