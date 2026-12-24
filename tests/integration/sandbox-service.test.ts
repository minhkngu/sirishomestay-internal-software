import { beforeEach, describe, expect, it } from 'vitest'
import { auditLogs, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { parseSandboxCookie } from '@/modules/platform'
import { beginSandbox } from '@/modules/users/server/sandbox/service'
import { createTestDb } from '../helpers/db'

describe('beginSandbox', () => {
  let db: DB
  const adminId = crypto.randomUUID()
  const lanId = crypto.randomUUID()
  const lockedId = crypto.randomUUID()
  let admin: AccessContext

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values([
      { id: adminId, email: 'admin@x.com', fullName: 'Admin', isAdmin: true },
      { id: lanId, email: 'lan@x.com', fullName: 'Lan' },
      { id: lockedId, email: 'locked@x.com', fullName: 'Bị khoá', isActive: false },
    ])
    admin = {
      userId: adminId,
      email: 'admin@x.com',
      fullName: 'Admin',
      permissions: new Set(),
      facilityIds: new Set(),
      isAdmin: true,
    }
  })

  it('admin bắt đầu xem thử: nhận cookie parse được và có một dòng nhật ký entity sandbox', async () => {
    const { cookie } = await beginSandbox(db, admin, { targetUserId: lanId })
    expect(parseSandboxCookie(cookie)).toMatchObject({ v: 1, targetUserId: lanId })
    const logs = await db.select().from(auditLogs)
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({ entity: 'sandbox', entityId: lanId, userId: adminId })
  })

  it('không phải admin: ForbiddenError và không có dòng nhật ký', async () => {
    await expect(beginSandbox(db, { ...admin, isAdmin: false }, { targetUserId: lanId })).rejects.toThrow(
      ForbiddenError,
    )
    expect(await db.select().from(auditLogs)).toHaveLength(0)
  })

  it('đích bị khoá: NotFoundError', async () => {
    await expect(beginSandbox(db, admin, { targetUserId: lockedId })).rejects.toThrow(NotFoundError)
  })

  it('đích là chính mình: ValidationError', async () => {
    await expect(beginSandbox(db, admin, { targetUserId: adminId })).rejects.toThrow(ValidationError)
  })

  it('quyền không tồn tại trong input: ValidationError', async () => {
    await expect(beginSandbox(db, admin, { targetUserId: lanId, permissions: ['khong_co'] })).rejects.toThrow(
      ValidationError,
    )
  })

  it('chỉnh tạm đi vào cookie', async () => {
    const { cookie } = await beginSandbox(db, admin, { targetUserId: lanId, permissions: ['payments'] })
    expect(parseSandboxCookie(cookie)?.permissions).toEqual(['payments'])
  })
})
