import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { roles, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { loadAccessContext } from '@/modules/platform/server/load-context'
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

  const effective = async (userId: string) => [...((await loadAccessContext(db, userId))?.permissions ?? [])].sort()

  it('sửa vai trò đổi quyền hiệu lực của người mang ngay, quyền cấp riêng giữ nguyên', async () => {
    const ctx = admin(adminId)
    const { id } = await createRole(db, ctx, { name: 'Kế toán', permissions: ['invoices', 'cashbook'] })
    await saveUserAccess(db, ctx, staffId, {
      fullName: 'Staff',
      facilityIds: [],
      permissions: ['tenants'],
      roleIds: [id],
      isActive: true,
    })
    expect(await staffPerms()).toEqual(['tenants'])
    expect(await effective(staffId)).toEqual(['cashbook', 'invoices', 'tenants'])
    expect((await listUsers(db, ctx)).find((u) => u.id === staffId)).toMatchObject({
      roleName: 'Kế toán',
      ownPermissions: ['tenants'],
    })
    expect((await listRoles(db, ctx)).find((r) => r.id === id)?.userCount).toBe(1)

    await updateRole(db, ctx, id, { name: 'Kế toán', permissions: ['invoices'] })
    expect(await staffPerms()).toEqual(['tenants'])
    expect(await effective(staffId)).toEqual(['invoices', 'tenants'])
  })

  it('người có hai vai trò cùng cấp một quyền: gỡ một vai trò vẫn còn nguồn từ vai trò kia', async () => {
    const ctx = admin(adminId)
    const a = await createRole(db, ctx, { name: 'A', permissions: ['invoices', 'cashbook'] })
    const b = await createRole(db, ctx, { name: 'B', permissions: ['invoices'] })
    const input = { fullName: 'Staff', facilityIds: [], permissions: [], isActive: true }
    await saveUserAccess(db, ctx, staffId, { ...input, roleIds: [a.id, b.id] })
    const both = await loadAccessContext(db, staffId)
    expect(both?.permissionSources?.get('invoices')).toEqual(['Vai trò A', 'Vai trò B'])
    await saveUserAccess(db, ctx, staffId, { ...input, roleIds: [b.id] })
    const onlyB = await loadAccessContext(db, staffId)
    expect([...(onlyB?.permissions ?? [])]).toEqual(['invoices'])
    expect(onlyB?.permissionSources?.get('invoices')).toEqual(['Vai trò B'])
  })

  it('chỉ có vai trò, không có quyền riêng, vẫn là hợp lệ; không vai trò lẫn quyền thì báo lỗi', async () => {
    const ctx = admin(adminId)
    const { id } = await createRole(db, ctx, { name: 'Kế toán', permissions: ['invoices'] })
    const input = { fullName: 'Staff', facilityIds: [], permissions: [], isActive: true }
    await expect(saveUserAccess(db, ctx, staffId, { ...input, roleIds: [id] })).resolves.toBeUndefined()
    await expect(saveUserAccess(db, ctx, staffId, { ...input, roleIds: [] })).rejects.toThrow(ValidationError)
  })

  it('xoá vai trò: người mang giữ nguyên quyền hiệu lực (chép sang quyền riêng)', async () => {
    const ctx = admin(adminId)
    const { id } = await createRole(db, ctx, { name: 'Kế toán', permissions: ['invoices'] })
    await saveUserAccess(db, ctx, staffId, {
      fullName: 'Staff',
      facilityIds: [],
      permissions: ['invoices', 'tenants'],
      roleIds: [id],
      isActive: true,
    })
    await deleteRole(db, ctx, id)
    expect(await staffPerms()).toEqual(['invoices', 'tenants'])
    expect(await effective(staffId)).toEqual(['invoices', 'tenants'])
    expect((await listUsers(db, ctx)).find((u) => u.id === staffId)?.roleIds).toEqual([])
  })

  it('xoá vai trò: người chỉ có vai trò không mất quyền', async () => {
    const ctx = admin(adminId)
    const { id } = await createRole(db, ctx, { name: 'Kế toán', permissions: ['invoices', 'cashbook'] })
    await saveUserAccess(db, ctx, staffId, {
      fullName: 'Staff',
      facilityIds: [],
      permissions: [],
      roleIds: [id],
      isActive: true,
    })
    await deleteRole(db, ctx, id)
    expect(await effective(staffId)).toEqual(['cashbook', 'invoices'])
  })

  it('tất cả cơ sở được lưu thành cờ, không lưu danh sách cơ sở lẻ', async () => {
    const ctx = admin(adminId)
    await saveUserAccess(db, ctx, staffId, {
      fullName: 'Staff',
      facilityIds: [],
      allFacilities: true,
      permissions: ['invoices'],
      roleIds: [],
      isActive: true,
    })
    const [p] = await db.select().from(userProfiles).where(eq(userProfiles.id, staffId))
    expect(p.allFacilities).toBe(true)
    expect((await listUsers(db, ctx)).find((u) => u.id === staffId)).toMatchObject({
      allFacilities: true,
      facilityNames: ['Tất cả cơ sở'],
    })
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
        roleIds: [adminRole.id],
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
