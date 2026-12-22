import { describe, it, expect, beforeEach } from 'vitest'
import { userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { resolveSandbox } from '@/modules/platform'
import { encodeSandboxCookie } from '@/modules/platform/server/sandbox/state'
import { createTestDb } from '../helpers/db'

describe('resolveSandbox', () => {
  let db: DB
  const adminId = crypto.randomUUID()
  const lanId = crypto.randomUUID()
  const lockedId = crypto.randomUUID()
  let admin: AccessContext
  const cookieOf = (targetUserId: string, extra: object = {}) => encodeSandboxCookie({ v: 1, targetUserId, ...extra })

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values([
      { id: adminId, email: 'admin@x.com', fullName: 'Admin', isAdmin: true },
      { id: lanId, email: 'lan@x.com', fullName: 'Lan' },
      { id: lockedId, email: 'locked@x.com', fullName: 'Bị khoá', isActive: false },
    ])
    await db.insert(userPermissions).values([
      { userId: lanId, permission: 'payments' },
      { userId: lanId, permission: 'payments_approve' },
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

  it('admin thật với cookie hợp lệ ra ngữ cảnh của tài khoản đích', async () => {
    const ctx = await resolveSandbox(db, admin, cookieOf(lanId))
    expect(ctx?.userId).toBe(lanId)
    expect(ctx?.isAdmin).toBe(false)
    expect([...(ctx?.permissions ?? [])].sort()).toEqual(['payments', 'payments_approve'])
    expect(ctx?.sandbox).toEqual({ realUserId: adminId, realName: 'Admin' })
  })

  it('chỉnh tạm trong cookie được áp dụng', async () => {
    const ctx = await resolveSandbox(db, admin, cookieOf(lanId, { permissions: ['tenants'] }))
    expect([...(ctx?.permissions ?? [])]).toEqual(['tenants'])
  })

  it('người thật không phải admin thì trả null dù cookie hợp lệ', async () => {
    expect(await resolveSandbox(db, { ...admin, isAdmin: false }, cookieOf(lanId))).toBeNull()
  })

  it('đích bị khoá trả null', async () => {
    expect(await resolveSandbox(db, admin, cookieOf(lockedId))).toBeNull()
  })

  it('đích không tồn tại trả null', async () => {
    expect(await resolveSandbox(db, admin, cookieOf(crypto.randomUUID()))).toBeNull()
  })

  it('đích là chính admin trả null', async () => {
    expect(await resolveSandbox(db, admin, cookieOf(adminId))).toBeNull()
  })

  it('cookie hỏng hoặc không có cookie trả null', async () => {
    expect(await resolveSandbox(db, admin, 'khong-phai-json')).toBeNull()
    expect(await resolveSandbox(db, admin, undefined)).toBeNull()
  })
})
