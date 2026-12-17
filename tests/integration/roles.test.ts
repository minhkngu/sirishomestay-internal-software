import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { roles, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { createRole, deleteRole, listRoles, updateRole } from '@/modules/users/server/roles/service'
import { listUsers } from '@/modules/users/server/users/queries'
import { saveUserAccess } from '@/modules/users/server/users/service'
import { createTestDb } from '../helpers/db'

const admin = (userId: string): AccessContext => ({
  userId,
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set<Permission>(),
  facilityIds: new Set(),
  isAdmin: true,
})

describe('vai trò', () => {
  let db: DB
  let adminId: string
  let staffId: string

  beforeEach(async () => {
    db = await createTestDb()
    adminId = crypto.randomUUID()
    staffId = crypto.randomUUID()
    await db.insert(userProfiles).values([
      { id: adminId, email: 'admin@x.com', fullName: 'Admin', isAdmin: true },
      { id: staffId, email: 'staff@x.com', fullName: 'Staff' },
    ])
  })

  const staffPerms = async () =>
    (await db.select().from(userPermissions).where(eq(userPermissions.userId, staffId))).map((p) => p.permission).sort()

  it('sửa vai trò không đổi quyền người đã gán, và đánh dấu roleModified', async () => {
    const ctx = admin(adminId)
    const { id } = await createRole(db, ctx, { name: 'Kế toán', permissions: ['invoices', 'cashbook'] })
    await saveUserAccess(db, ctx, staffId, {
      fullName: 'Staff',
      facilityIds: [],
      permissions: ['invoices', 'cashbook'],
      roleId: id,
      isActive: true,
    })
    expect((await listUsers(db, ctx)).find((u) => u.id === staffId)).toMatchObject({
      roleName: 'Kế toán',
      roleModified: false,
    })
    await updateRole(db, ctx, id, { name: 'Kế toán', permissions: ['invoices'] })
    expect(await staffPerms()).toEqual(['cashbook', 'invoices'])
    expect((await listUsers(db, ctx)).find((u) => u.id === staffId)?.roleModified).toBe(true)
  })

  it('xoá vai trò: người mang giữ quyền, roleId về null', async () => {
    const ctx = admin(adminId)
    const { id } = await createRole(db, ctx, { name: 'Kế toán', permissions: ['invoices'] })
    await saveUserAccess(db, ctx, staffId, {
      fullName: 'Staff',
      facilityIds: [],
      permissions: ['invoices'],
      roleId: id,
      isActive: true,
    })
    await deleteRole(db, ctx, id)
    const [p] = await db.select().from(userProfiles).where(eq(userProfiles.id, staffId))
    expect(p.roleId).toBeNull()
    expect(await staffPerms()).toEqual(['invoices'])
  })

  it('vai trò Admin không sửa, không xoá; chọn nó thì phải bật admin', async () => {
    const ctx = admin(adminId)
    const adminRole = (await listRoles(db, ctx)).find((r) => r.isSystem)!
    await expect(deleteRole(db, ctx, adminRole.id)).rejects.toThrow(ValidationError)
    await expect(updateRole(db, ctx, adminRole.id, { name: 'X', permissions: [] })).rejects.toThrow(ValidationError)
    await expect(
      saveUserAccess(db, ctx, staffId, {
        fullName: 'Staff',
        facilityIds: [],
        permissions: ['invoices'],
        roleId: adminRole.id,
        isActive: true,
      }),
    ).rejects.toThrow(ValidationError)
  })

  it('tên vai trò trùng báo lỗi ở ô name', async () => {
    const ctx = admin(adminId)
    await createRole(db, ctx, { name: 'Kế toán', permissions: ['invoices'] })
    await expect(createRole(db, ctx, { name: 'kế toán', permissions: [] })).rejects.toMatchObject({
      fieldErrors: { name: expect.any(String) },
    })
    expect((await db.select().from(roles)).length).toBe(2)
  })
})
