import { asc, inArray } from 'drizzle-orm'
import { roles, userProfiles, userFacilities, userPermissions, facilities } from '@/db'
import type { DB } from '@/db/client'
import { type AccessContext, type Permission, assertCanView } from '@/domain/access'

export type UserRow = {
  id: string
  email: string
  fullName: string
  isActive: boolean
  telegramUserId: string | null
  telegramUsername: string | null
  telegramLinkedAt: Date | null
  facilityIds: string[]
  facilityNames: string[]
  permissions: Permission[]
  isAdmin: boolean
  roleId: string | null
  roleName: string | null
  /** Đã gán vai trò thường nhưng quyền hiện tại khác mẫu của vai trò. */
  roleModified: boolean
}

export async function listUsers(db: DB, ctx: AccessContext): Promise<UserRow[]> {
  assertCanView(ctx, 'users')
  const [users, uf, up, facs, roleRows] = await Promise.all([
    db.select().from(userProfiles).orderBy(asc(userProfiles.fullName)),
    db.select().from(userFacilities),
    db.select().from(userPermissions),
    db.select().from(facilities),
    db.select().from(roles),
  ])
  const roleById = new Map(roleRows.map((r) => [r.id, r]))
  const facName = new Map(facs.map((f) => [f.id, f.name]))
  return users.map((u) => {
    const facilityIds = uf.filter((x) => x.userId === u.id).map((x) => x.facilityId)
    const permissions = up.filter((x) => x.userId === u.id).map((x) => x.permission as Permission)
    const role = u.roleId ? roleById.get(u.roleId) : undefined
    const sameSet =
      role &&
      role.permissions.length === permissions.length &&
      role.permissions.every((p) => permissions.includes(p as Permission))
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      isActive: u.isActive,
      telegramUserId: u.telegramUserId,
      telegramUsername: u.telegramUsername,
      telegramLinkedAt: u.telegramLinkedAt,
      facilityIds,
      facilityNames: facilityIds.map((id) => facName.get(id) ?? '?'),
      permissions,
      isAdmin: u.isAdmin,
      roleId: u.roleId,
      roleName: role?.name ?? null,
      roleModified: !!role && !role.isSystem && !sameSet,
    }
  })
}

/** Tên người dùng theo id (id không tồn tại thì bỏ qua). Phạm vi quyền do trang gọi kiểm trước. */
export async function userNamesByIds(db: DB, ctx: AccessContext, ids: string[]): Promise<Map<string, string>> {
  // Cố ý không lọc theo phạm vi cơ sở: trang gọi đã kiểm quyền trước.
  void ctx
  if (!ids.length) return new Map()
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(inArray(userProfiles.id, ids))
  return new Map(rows.map((r) => [r.id, r.name]))
}
