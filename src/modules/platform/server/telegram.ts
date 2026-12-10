import { eq } from 'drizzle-orm'
import { userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { type AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { recordAudit } from './audit'

export type TelegramProfileMatch = {
  id: string
  email: string
  fullName: string
  isActive: boolean
  telegramUsername: string | null
}

export type LinkTelegramResult = {
  status: 'linked' | 'conflict_telegram_taken' | 'conflict_user_already_linked'
}

export async function findUserByTelegramId(
  db: Pick<DB, 'select'>,
  telegramUserId: string,
): Promise<TelegramProfileMatch | null> {
  const [row] = await db
    .select({
      id: userProfiles.id,
      email: userProfiles.email,
      fullName: userProfiles.fullName,
      isActive: userProfiles.isActive,
      telegramUsername: userProfiles.telegramUsername,
    })
    .from(userProfiles)
    .where(eq(userProfiles.telegramUserId, telegramUserId))
  return row ?? null
}

export async function getUserTelegramId(db: Pick<DB, 'select'>, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ telegramUserId: userProfiles.telegramUserId })
    .from(userProfiles)
    .where(eq(userProfiles.id, userId))
  return row?.telegramUserId ?? null
}

export async function syncTelegramUsername(
  db: Pick<DB, 'update'>,
  userId: string,
  telegramUsername: string | null,
): Promise<void> {
  await db.update(userProfiles).set({ telegramUsername, updatedAt: new Date() }).where(eq(userProfiles.id, userId))
}

/**
 * Liên kết tài khoản Siris của `ctx.userId` với `telegramUserId`.
 * Không tự ghi đè nếu `telegramUserId` đã gắn tài khoản khác hoặc user đã gắn Telegram khác.
 */
export async function linkTelegramAccount(
  db: DB,
  ctx: AccessContext,
  input: { telegramUserId: string; telegramUsername: string | null },
): Promise<LinkTelegramResult> {
  return db.transaction(async (tx) => {
    const [[self], [owner]] = await Promise.all([
      tx.select().from(userProfiles).where(eq(userProfiles.id, ctx.userId)),
      tx.select().from(userProfiles).where(eq(userProfiles.telegramUserId, input.telegramUserId)),
    ])
    if (!self) throw new ValidationError('Không tìm thấy người dùng')
    if (owner && owner.id !== ctx.userId) return { status: 'conflict_telegram_taken' }
    if (self.telegramUserId && self.telegramUserId !== input.telegramUserId) {
      return { status: 'conflict_user_already_linked' }
    }

    const now = new Date()
    await tx
      .update(userProfiles)
      .set({
        telegramUserId: input.telegramUserId,
        telegramUsername: input.telegramUsername,
        telegramLinkedAt: self.telegramLinkedAt ?? now,
        updatedAt: now,
      })
      .where(eq(userProfiles.id, ctx.userId))

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'user_telegram',
      entityId: ctx.userId,
      summary: 'Liên kết tài khoản Telegram',
      after: { telegramUserId: input.telegramUserId, telegramUsername: input.telegramUsername },
    })
    return { status: 'linked' }
  })
}

/** Gỡ liên kết Telegram của một nhân viên (chỉ quản trị viên). */
export async function unlinkTelegramAccount(db: DB, ctx: AccessContext, targetUserId: string): Promise<void> {
  if (!ctx.isAdmin) {
    throw new ForbiddenError('Chỉ quản trị viên mới gỡ được liên kết Telegram')
  }
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(userProfiles).where(eq(userProfiles.id, targetUserId))
    if (!before) throw new ValidationError('Không tìm thấy người dùng')

    await tx
      .update(userProfiles)
      .set({
        telegramUserId: null,
        telegramUsername: null,
        telegramLinkedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.id, targetUserId))

    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'user_telegram',
      entityId: targetUserId,
      summary: 'Gỡ liên kết Telegram',
      before: { telegramUserId: before.telegramUserId, telegramUsername: before.telegramUsername },
    })
  })
}
