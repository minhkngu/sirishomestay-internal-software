import { asc, inArray } from 'drizzle-orm'
import { roles, userProfiles, userFacilities, userPermissions, userRoles, facilities } from '@/db'
import type { DB } from '@/db/client'
import {
  type AccessContext,
  type Permission,
  assertCanView,
  OWN_PERMISSION_SOURCE,
  roleSourceLabel,
} from '@/domain/access'

export type UserRow = {
  id: string
  email: string
  fullName: string
  isActive: boolean
  telegramUserId: string | null
  telegramUsername: string | null
  telegramLinkedAt: Date | null
  /** Cơ sở gán riêng; rỗng khi `allFacilities`. */
  facilityIds: string[]
  facilityNames: string[]
  /** Tất cả cơ sở, gồm cả cơ sở mở sau này. */
  allFacilities: boolean
  /** Quyền hiệu lực: hợp quyền cấp riêng và quyền của các vai trò đang gắn. */
  permissions: Permission[]
  /** Chỉ phần cấp riêng, ngoài các vai trò. */
  ownPermissions: Permission[]
  /** Nơi cấp từng quyền hiệu lực: "Cấp riêng" hoặc "Vai trò X". */
  permissionSources: Record<string, string[]>
  isAdmin: boolean
  roleIds: string[]
  /** Tên các vai trò đang gắn, nối bằng dấu phẩy; null khi không có. */
  roleName: string | null
  roleNames: string[]
}

export async function listUsers(db: DB, ctx: AccessContext): Promise<UserRow[]> {
  assertCanView(ctx, 'users')
  const [users, uf, up, ur, facs, roleRows] = await Promise.all([
    db.select().from(userProfiles).orderBy(asc(userProfiles.fullName)),
    db.select().from(userFacilities),
    db.select().from(userPermissions),
    db.select().from(userRoles),
    db.select().from(facilities),
    db.select().from(roles),
  ])
  const roleById = new Map(roleRows.map((r) => [r.id, r]))
  const facName = new Map(facs.map((f) => [f.id, f.name]))
  return users.map((u) => {
    const facilityIds = uf.filter((x) => x.userId === u.id).map((x) => x.facilityId)
    const ownPermissions = up.filter((x) => x.userId === u.id).map((x) => x.permission as Permission)
    const mine = ur
      .filter((x) => x.userId === u.id)
      .map((x) => roleById.get(x.roleId))
      .filter((r): r is NonNullable<typeof r> => !!r)
    const sources: Record<string, string[]> = {}
    const grant = (perm: string, source: string) => {
      const list = (sources[perm] ??= [])
      if (!list.includes(source)) list.push(source)
    }
    for (const p of ownPermissions) grant(p, OWN_PERMISSION_SOURCE)
    for (const r of mine) for (const p of r.permissions) grant(p, roleSourceLabel(r.name))
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      isActive: u.isActive,
      telegramUserId: u.telegramUserId,
      telegramUsername: u.telegramUsername,
      telegramLinkedAt: u.telegramLinkedAt,
      facilityIds,
      facilityNames: u.allFacilities ? ['Tất cả cơ sở'] : facilityIds.map((id) => facName.get(id) ?? '?'),
      allFacilities: u.allFacilities,
      permissions: Object.keys(sources) as Permission[],
      ownPermissions,
      permissionSources: sources,
      isAdmin: u.isAdmin,
      roleIds: mine.map((r) => r.id),
      roleName: mine.length ? mine.map((r) => r.name).join(', ') : null,
      roleNames: mine.map((r) => r.name),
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
