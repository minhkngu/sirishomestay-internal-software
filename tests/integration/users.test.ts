import { describe, it, expect, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { facilities, userProfiles, auditLogs } from '@/db'
import {
  assertCanSetPassword,
  createUserProfile,
  deleteUserProfile,
  listDemoAccounts,
  saveUserAccess,
} from '@/modules/users/server/users/service'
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

  it('có quyền Xoá mà thiếu quyền Sửa thì bị từ chối', async () => {
    await expect(
      saveUserAccess(db, ctxOf(adminId, [], true), staffId, {
        fullName: 'S',
        facilityIds: [],
        permissions: ['cashbook_delete'],
        isActive: true,
      }),
    ).rejects.toThrow(ValidationError)
  })

  it('người có quyền Người dùng nhưng không phải admin thì không cấp được quyền nào, không đặt được admin', async () => {
    const manager = ctxOf(adminId, ['users', 'invoices'])
    const base = { fullName: 'S', facilityIds: [], isActive: true }
    for (const extra of [
      { permissions: ['invoices'] as Permission[] },
      { permissions: ['invoices', 'invoices_delete'] as Permission[] },
      { permissions: ['invoices'] as Permission[], isAdmin: true },
    ])
      await expect(saveUserAccess(db, manager, staffId, { ...base, ...extra })).rejects.toThrow(ForbiddenError)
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

describe('chỉ admin được chỉnh sửa người khác', () => {
  let db: DB
  let fa: string
  let managerId: string
  let adminId: string
  let staffId: string
  // Người có nhóm quyền Người dùng nhưng không phải admin
  const manager = () => ({ ...ctxOf(managerId, ['users', 'meters']), facilityIds: new Set([fa]) })
  const admin = () => ctxOf(adminId, [], true)
  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    managerId = crypto.randomUUID()
    adminId = crypto.randomUUID()
    staffId = crypto.randomUUID()
    await db.insert(userProfiles).values([
      { id: managerId, email: 'm@x.com', fullName: 'M' },
      { id: adminId, email: 'admin@x.com', fullName: 'Admin', isAdmin: true },
      { id: staffId, email: 'staff@x.com', fullName: 'Staff' },
    ])
  })

  it('không phải admin thì không sửa, thêm, xoá người dùng, kể cả sửa chính mình', async () => {
    const input = { fullName: 'X', facilityIds: [fa], permissions: ['meters'] as Permission[], isActive: true }
    await expect(saveUserAccess(db, manager(), staffId, input)).rejects.toThrow(ForbiddenError)
    await expect(saveUserAccess(db, manager(), managerId, input)).rejects.toThrow(ForbiddenError)
    await expect(deleteUserProfile(db, manager(), staffId)).rejects.toThrow(ForbiddenError)
    await expect(
      createUserProfile(db, manager(), crypto.randomUUID(), {
        email: 'n@x.com',
        fullName: 'N',
        facilityIds: [fa],
        permissions: ['meters'],
      }),
    ).rejects.toThrow(ForbiddenError)
  })

  it('đặt mật khẩu: admin cho bất kỳ ai, người khác chỉ đổi của chính mình', async () => {
    await expect(assertCanSetPassword(db, manager(), staffId)).rejects.toThrow(ForbiddenError)
    await expect(assertCanSetPassword(db, manager(), adminId)).rejects.toThrow(ForbiddenError)
    await expect(assertCanSetPassword(db, manager(), managerId)).resolves.toBeUndefined()
    await expect(assertCanSetPassword(db, admin(), staffId)).resolves.toBeUndefined()
    await expect(assertCanSetPassword(db, admin(), crypto.randomUUID())).rejects.toThrow(ValidationError)
  })

  it('admin tạo hồ sơ không cần mật khẩu và nhật ký không có mật khẩu', async () => {
    const id = crypto.randomUUID()
    await createUserProfile(db, admin(), id, {
      email: 'new@x.com',
      fullName: 'Mới',
      facilityIds: [fa],
      permissions: ['meters'],
    })
    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, id))
    expect(JSON.stringify(log.after)).not.toContain('password')
    expect((await loadAccessContext(db, id))!.facilityIds).toEqual(new Set([fa]))
  })
})
