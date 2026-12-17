import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { auditLogs, userProfiles } from '@/db'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError } from '@/domain/errors'
import { findUserByTelegramId, linkTelegramAccount, unlinkTelegramAccount } from '@/modules/platform'
import { createTestDb } from '../helpers/db'

function makeCtx(userId: string, permissions: AccessContext['permissions'] = new Set()): AccessContext {
  return {
    userId,
    email: `${userId}@siris.vn`,
    fullName: 'Nhân viên test',
    permissions,
    facilityIds: new Set(),
    isAdmin: permissions.has('settings'),
  }
}

describe('platform telegram service', () => {
  it('liên kết lần đầu thành công, cập nhật lại khi cùng cặp và ghi audit', async () => {
    const db = await createTestDb()
    const u1 = '11111111-1111-4111-8111-111111111111'
    await db.insert(userProfiles).values({ id: u1, email: 'a@siris.vn', fullName: 'A' })

    const res1 = await linkTelegramAccount(db, makeCtx(u1), {
      telegramUserId: '10001',
      telegramUsername: 'nv_a',
    })
    expect(res1).toEqual({ status: 'linked' })

    const found = await findUserByTelegramId(db, '10001')
    expect(found).toMatchObject({ id: u1, email: 'a@siris.vn', telegramUsername: 'nv_a', isActive: true })

    const res2 = await linkTelegramAccount(db, makeCtx(u1), {
      telegramUserId: '10001',
      telegramUsername: 'nv_a_new',
    })
    expect(res2).toEqual({ status: 'linked' })

    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, u1))
    expect(logs.some((l) => l.entity === 'user_telegram' && l.action === 'update')).toBe(true)
  })

  it('trả về xung đột và không ghi đè DB khi Telegram ID hoặc user đã gắn liên kết khác', async () => {
    const db = await createTestDb()
    const u1 = '11111111-1111-4111-8111-111111111111'
    const u2 = '22222222-2222-4222-8222-222222222222'
    await db.insert(userProfiles).values([
      { id: u1, email: 'a@siris.vn', fullName: 'A', telegramUserId: '10001', telegramUsername: 'nv_a' },
      { id: u2, email: 'b@siris.vn', fullName: 'B' },
    ])

    const taken = await linkTelegramAccount(db, makeCtx(u2), {
      telegramUserId: '10001',
      telegramUsername: 'nv_a',
    })
    expect(taken).toEqual({ status: 'conflict_telegram_taken' })

    const alreadyLinked = await linkTelegramAccount(db, makeCtx(u1), {
      telegramUserId: '20002',
      telegramUsername: 'nv_other',
    })
    expect(alreadyLinked).toEqual({ status: 'conflict_user_already_linked' })

    const [row1] = await db.select().from(userProfiles).where(eq(userProfiles.id, u1))
    const [row2] = await db.select().from(userProfiles).where(eq(userProfiles.id, u2))
    expect(row1.telegramUserId).toBe('10001')
    expect(row2.telegramUserId).toBeNull()
  })

  it('chỉ Admin (settings) được gỡ liên kết Telegram và ghi audit', async () => {
    const db = await createTestDb()
    const adminId = '11111111-1111-4111-8111-111111111111'
    const staffId = '22222222-2222-4222-8222-222222222222'
    await db.insert(userProfiles).values([
      { id: adminId, email: 'admin@siris.vn', fullName: 'Admin' },
      {
        id: staffId,
        email: 'staff@siris.vn',
        fullName: 'Staff',
        telegramUserId: '30003',
        telegramUsername: 'nv_staff',
        telegramLinkedAt: new Date(),
      },
    ])

    await expect(unlinkTelegramAccount(db, makeCtx(staffId, new Set(['incidents'])), staffId)).rejects.toThrow(
      ForbiddenError,
    )

    await unlinkTelegramAccount(db, makeCtx(adminId, new Set(['settings'])), staffId)
    const [after] = await db.select().from(userProfiles).where(eq(userProfiles.id, staffId))
    expect(after.telegramUserId).toBeNull()
    expect(after.telegramUsername).toBeNull()
    expect(after.telegramLinkedAt).toBeNull()

    const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, staffId))
    expect(logs.some((l) => l.entity === 'user_telegram' && l.action === 'delete')).toBe(true)
  })
})
