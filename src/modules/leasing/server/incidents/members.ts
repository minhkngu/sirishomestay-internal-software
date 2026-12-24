import { and, eq, inArray, notInArray, sql } from 'drizzle-orm'
import { incidentMembers, incidents, roles, userFacilities, userPermissions, userProfiles, userRoles } from '@/db'
import type { DB } from '@/db/client'
import { ValidationError } from '@/domain/errors'
import { MEMBER_ROLES, noMembers, type Members } from '@/domain/members'

type Reader = Pick<DB, 'select'>

/** Điều kiện SQL: người này có tên trong sự cố (thực hiện hoặc theo dõi) — chỉ khi đó mới mở được. */
export const incidentMemberCondition = (userId: string) =>
  sql`exists (select 1 from ${incidentMembers} where ${incidentMembers.incidentId} = ${incidents.id} and ${incidentMembers.userId} = ${userId})`

export async function loadIncidentMembers(db: Reader, ids: string[]): Promise<Map<string, Members>> {
  const map = new Map<string, Members>()
  if (ids.length === 0) return map
  const rows = await db
    .select()
    .from(incidentMembers)
    .where(inArray(incidentMembers.incidentId, ids))
    .orderBy(incidentMembers.createdAt)
  for (const r of rows) {
    const m = map.get(r.incidentId) ?? noMembers()
    m[r.role].push(r.userId)
    map.set(r.incidentId, m)
  }
  return map
}

export const membersOf = async (db: Reader, id: string): Promise<Members> =>
  (await loadIncidentMembers(db, [id])).get(id) ?? noMembers()

/** Ghi người tham gia, giữ nguyên thời điểm được thêm của người không đổi (dùng khi chuyển người theo dõi sớm nhất). */
export async function writeIncidentMembers(db: Pick<DB, 'insert' | 'delete'>, incidentId: string, members: Members) {
  const rows = MEMBER_ROLES.flatMap((role) => members[role].map((userId) => ({ incidentId, userId, role })))
  await db.delete(incidentMembers).where(
    and(
      eq(incidentMembers.incidentId, incidentId),
      rows.length
        ? notInArray(
            incidentMembers.userId,
            rows.map((r) => r.userId),
          )
        : undefined,
    ),
  )
  for (const row of rows)
    await db
      .insert(incidentMembers)
      .values(row)
      .onConflictDoUpdate({
        target: [incidentMembers.incidentId, incidentMembers.userId],
        set: { role: row.role },
      })
}

/**
 * Người chọn được làm thực hiện hoặc theo dõi sự cố của một cơ sở: quản trị viên, và người có quyền Sự cố
 * (cấp riêng hoặc qua vai trò) ở cơ sở đó. Chỉ tài khoản đang hoạt động.
 */
export async function incidentCandidates(db: Reader, facilityId: string): Promise<{ id: string; name: string }[]> {
  const [people, facs, own, viaRole] = await Promise.all([
    db
      .select({
        id: userProfiles.id,
        name: userProfiles.fullName,
        isAdmin: userProfiles.isAdmin,
        allFacilities: userProfiles.allFacilities,
      })
      .from(userProfiles)
      .where(eq(userProfiles.isActive, true)),
    db.select({ id: userFacilities.userId }).from(userFacilities).where(eq(userFacilities.facilityId, facilityId)),
    db.select({ id: userPermissions.userId }).from(userPermissions).where(eq(userPermissions.permission, 'incidents')),
    db
      .select({ id: userRoles.userId, permissions: roles.permissions })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId)),
  ])
  const here = new Set(facs.map((r) => r.id))
  const allowed = new Set([
    ...own.map((r) => r.id),
    ...viaRole.filter((r) => r.permissions.includes('incidents')).map((r) => r.id),
  ])
  return people
    .filter((p) => p.isAdmin || (allowed.has(p.id) && (p.allFacilities || here.has(p.id))))
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

/** Người mới thêm phải nằm trong danh sách chọn được; người đã có sẵn thì giữ dù nay đã mất quyền. */
export async function assertCandidates(db: Reader, facilityId: string, members: Members, before = noMembers()) {
  const kept = new Set(MEMBER_ROLES.flatMap((r) => before[r]))
  const added = MEMBER_ROLES.flatMap((role) => members[role].filter((id) => !kept.has(id)).map((id) => ({ id, role })))
  if (added.length === 0) return
  const ok = new Set((await incidentCandidates(db, facilityId)).map((p) => p.id))
  const bad = added.find((a) => !ok.has(a.id))
  if (!bad) return
  const field = bad.role === 'assignee' ? 'assigneeIds' : 'followerIds'
  const message = 'Người được chọn chưa có quyền Sự cố ở cơ sở này'
  throw new ValidationError(message, { [field]: message })
}

/** Tên của người tham gia, theo id (cả tài khoản đã khoá). */
export async function memberNames(db: Reader, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const rows = await db
    .select({ id: userProfiles.id, name: userProfiles.fullName })
    .from(userProfiles)
    .where(inArray(userProfiles.id, [...new Set(ids)]))
  return new Map(rows.map((r) => [r.id, r.name]))
}

/** Tên những người thực hiện của từng sự cố, để hiện trên danh sách. Chỉ gọi với sự cố người dùng đã xem được. */
export async function incidentAssigneeNames(db: Reader, ids: string[]): Promise<Map<string, string>> {
  const members = await loadIncidentMembers(db, ids)
  const names = await memberNames(
    db,
    [...members.values()].flatMap((m) => m.assignee),
  )
  return new Map(
    [...members]
      .filter(([, m]) => m.assignee.length > 0)
      .map(([id, m]) => [id, m.assignee.map((u) => names.get(u) ?? 'Người dùng đã xoá').join(', ')]),
  )
}
