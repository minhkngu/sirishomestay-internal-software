import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'

/** Việc làm sau khi việc khoá tài khoản đã ghi xong, ví dụ gửi tin. */
export type AfterDeactivate = (db: DB) => Promise<unknown>

export type DeactivationHandler = (
  tx: Pick<DB, 'select' | 'insert' | 'update' | 'delete'>,
  ctx: AccessContext,
  userId: string,
) => Promise<AfterDeactivate | void>

const handlers = new Map<string, DeactivationHandler>()

/** Module nào giữ phần việc gắn với một người thì đăng ký ở đây để chuyển giao khi tài khoản người đó bị khoá. */
export function registerDeactivationHandler(key: string, handler: DeactivationHandler) {
  handlers.set(key, handler)
}

/** Chạy trong cùng giao dịch với việc khoá tài khoản. */
export async function runDeactivationHandlers(
  tx: Parameters<DeactivationHandler>[0],
  ctx: AccessContext,
  userId: string,
): Promise<AfterDeactivate[]> {
  const after: AfterDeactivate[] = []
  for (const handler of handlers.values()) {
    const next = await handler(tx, ctx, userId)
    if (next) after.push(next)
  }
  return after
}
