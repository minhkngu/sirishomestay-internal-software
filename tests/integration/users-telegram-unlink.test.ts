import { describe, expect, it } from 'vitest'
import { userProfiles } from '@/db'
import type { AccessContext } from '@/domain/access'
import { unlinkTelegramAccount } from '@/modules/platform'
import { listUsers } from '@/modules/users'
import { createTestDb } from '../helpers/db'

const adminCtx: AccessContext = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'admin@siris.vn',
  fullName: 'Admin',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('users telegram status and unlink', () => {
  it('listUsers trả về thông tin Telegram và phản ánh sau khi Admin gỡ liên kết', async () => {
    const db = await createTestDb()
    const linkedAt = new Date('2026-11-27T01:00:00Z')
    const staffId = '22222222-2222-4222-8222-222222222222'
    await db.insert(userProfiles).values([
      { id: adminCtx.userId, email: adminCtx.email, fullName: adminCtx.fullName },
      {
        id: staffId,
        email: 'staff@siris.vn',
        fullName: 'Nhân viên B',
        telegramUserId: '555666',
        telegramUsername: 'nv_b',
        telegramLinkedAt: linkedAt,
      },
    ])

    const before = await listUsers(db, adminCtx)
    const staffBefore = before.find((u) => u.id === staffId)
    expect(staffBefore).toMatchObject({
      telegramUserId: '555666',
      telegramUsername: 'nv_b',
    })
    expect(staffBefore?.telegramLinkedAt).toBeInstanceOf(Date)

    await unlinkTelegramAccount(db, adminCtx, staffId)

    const after = await listUsers(db, adminCtx)
    const staffAfter = after.find((u) => u.id === staffId)
    expect(staffAfter).toMatchObject({
      telegramUserId: null,
      telegramUsername: null,
      telegramLinkedAt: null,
    })
  })
})
