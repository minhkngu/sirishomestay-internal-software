import { describe, it, expect, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { facilities, userProfiles, auditLogs } from '@/db'
import { saveUserAccess, listDemoAccounts, deleteUserProfile } from '@/modules/users/server/users/service'
import { loadAccessContext } from '@/modules/platform'
import { ForbiddenError, type AccessContext, type Permission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

function ctxOf(userId: string, perms: Permission[], isAdmin = false): AccessContext {
  return {
    userId,
    email: 'a@x.com',
    fullName: 'A',
    permissions: new Set(perms),
    facilityIds: new Set(),
    isAdmin,
  }
}

describe('saveUserAccess', () => {
  let db: DB
  let fa: string
  let fb: string
  let adminId: string
  let staffId: string
  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
    adminId = crypto.randomUUID()
    staffId = crypto.randomUUID()
    await db.insert(userProfiles).values([
      { id: adminId, email: 'admin@x.com', fullName: 'Admin' },
      { id: staffId, email: 'staff@x.com', fullName: 'Staff' },
    ])
  })

  it('lưu cơ sở và quyền, rồi thay toàn bộ tập cũ', async () => {
    const admin = ctxOf(adminId, [], true)
    await saveUserAccess(db, admin, staffId, {
      fullName: 'Staff',
      facilityIds: [fa, fb],
      permissions: ['invoices', 'meters'],
      isActive: true,
    })
    let c = await loadAccessContext(db, staffId)
    expect(c!.facilityIds).toEqual(new Set([fa, fb]))
    expect(c!.permissions).toEqual(new Set(['invoices', 'meters']))

    await saveUserAccess(db, admin, staffId, {
      fullName: 'Staff',
      facilityIds: [fa],
      permissions: ['meters'],
      isActive: true,
    })
    c = await loadAccessContext(db, staffId)
    expect(c!.facilityIds).toEqual(new Set([fa]))
    expect(c!.permissions).toEqual(new Set(['meters']))
  })

  it('người không phải admin → ForbiddenError', async () => {
    await expect(
      saveUserAccess(db, ctxOf(staffId, ['invoices']), staffId, {
        fullName: 'S',
        facilityIds: [],
        permissions: ['invoices'],
        isActive: true,
      }),
    ).rejects.toThrow(ForbiddenError)
  })

  it('admin không tự bỏ quyền admin hoặc tự khoá mình', async () => {
    const admin = ctxOf(adminId, [], true)
    await expect(
      saveUserAccess(db, admin, adminId, {
        fullName: 'Admin',
        facilityIds: [],
        permissions: ['invoices'],
        isActive: true,
      }),
    ).rejects.toThrow('Không thể tự gỡ quyền quản trị của chính bạn')
    await expect(
      saveUserAccess(db, admin, adminId, {
        fullName: 'Admin',
        facilityIds: [],
        permissions: [],
        isAdmin: true,
        isActive: false,
      }),
    ).rejects.toThrow('Không thể tự gỡ quyền quản trị của chính bạn')
  })

  it('cập nhật tên, trạng thái và ghi nhật ký', async () => {
    await saveUserAccess(db, ctxOf(adminId, [], true), staffId, {
      fullName: 'Tên Mới',
      facilityIds: [fa],
      permissions: ['meters'],
      isActive: false,
    })
    const [p] = await db.select().from(userProfiles).where(eq(userProfiles.id, staffId))
    expect(p).toMatchObject({ fullName: 'Tên Mới', isActive: false })
    const logs = await db.select().from(auditLogs)
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({ action: 'update', entity: 'user', userId: adminId })
  })

  it('có quyền Xoá mà thiếu quyền Dùng thì bị từ chối', async () => {
    await expect(
      saveUserAccess(db, ctxOf(adminId, [], true), staffId, {
        fullName: 'S',
        facilityIds: [],
        permissions: ['cashbook_delete'],
        isActive: true,
      }),
    ).rejects.toThrow(ValidationError)
  })

  it('người có quyền users không cấp được quyền mình không có, không đặt được admin', async () => {
    const manager = ctxOf(adminId, ['users', 'invoices'])
    const base = { fullName: 'S', facilityIds: [], isActive: true }
    await expect(
      saveUserAccess(db, manager, staffId, { ...base, permissions: ['invoices', 'invoices_delete'] }),
    ).rejects.toThrow(ForbiddenError)
    await expect(saveUserAccess(db, manager, staffId, { ...base, permissions: ['invoices'] })).resolves.toBeUndefined()
    await expect(
      saveUserAccess(db, manager, staffId, { ...base, permissions: ['invoices'], isAdmin: true }),
    ).rejects.toThrow(ForbiddenError)
  })

  it('người không phải admin không sửa được admin', async () => {
    await db.update(userProfiles).set({ isAdmin: true }).where(eq(userProfiles.id, staffId))
    await expect(
      saveUserAccess(db, ctxOf(adminId, ['users', 'invoices']), staffId, {
        fullName: 'S',
        facilityIds: [],
        permissions: ['invoices'],
        isActive: true,
      }),
    ).rejects.toThrow(ForbiddenError)
  })

  it('đặt isAdmin thì xoá hết dòng quyền và cơ sở', async () => {
    const admin = ctxOf(adminId, [], true)
    await saveUserAccess(db, admin, staffId, {
      fullName: 'S',
      facilityIds: [fa],
      permissions: ['invoices'],
      isActive: true,
    })
    await saveUserAccess(db, admin, staffId, {
      fullName: 'S',
      facilityIds: [fa],
      permissions: ['invoices'],
      isAdmin: true,
      isActive: true,
    })
    const c = await loadAccessContext(db, staffId)
    expect(c!.isAdmin).toBe(true)
    expect(c!.permissions.size).toBe(0)
    expect(c!.facilityIds.size).toBe(0)
  })

  it('xoá người dùng: không tự xoá, người không phải admin không xoá được admin', async () => {
    const admin = ctxOf(adminId, [], true)
    await expect(deleteUserProfile(db, admin, adminId)).rejects.toThrow(ValidationError)
    await db.update(userProfiles).set({ isAdmin: true }).where(eq(userProfiles.id, staffId))
    await expect(deleteUserProfile(db, ctxOf(adminId, ['users']), staffId)).rejects.toThrow(ForbiddenError)
    await deleteUserProfile(db, admin, staffId)
    expect(await db.select().from(userProfiles).where(eq(userProfiles.id, staffId))).toHaveLength(0)
  })

  it('listDemoAccounts chỉ trả tài khoản mẫu đang hoạt động', async () => {
    const demoId = crypto.randomUUID()
    await db.insert(userProfiles).values({ id: demoId, email: 'demo@x.com', fullName: 'Demo', isDemo: true })
    await db
      .insert(userProfiles)
      .values({ id: crypto.randomUUID(), email: 'locked@x.com', fullName: 'Khoá', isDemo: true, isActive: false })
    const list = await listDemoAccounts(db)
    expect(list.map((u) => u.email)).toEqual(['demo@x.com'])
  })
})
