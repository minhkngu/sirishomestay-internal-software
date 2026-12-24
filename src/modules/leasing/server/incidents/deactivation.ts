import { and, asc, eq, inArray } from 'drizzle-orm'
import { incidentMembers, incidents, userProfiles } from '@/db'
import { successorOf } from '@/domain/members'
import { recordAudit, registerDeactivationHandler } from '@/modules/platform'
import { notifyIncidentAdded } from './notify'

/** Người thực hiện cuối cùng nghỉ thì chuyển sự cố cho người theo dõi được thêm sớm nhất; chỉ báo tin sự cố đang mở. */
registerDeactivationHandler('incidents', async (tx, ctx, userId) => {
  const mine = await tx
    .select({ id: incidentMembers.incidentId })
    .from(incidentMembers)
    .where(and(eq(incidentMembers.userId, userId), eq(incidentMembers.role, 'assignee')))
  if (mine.length === 0) return
  const ids = mine.map((r) => r.id)
  const rows = await tx
    .select({
      incidentId: incidentMembers.incidentId,
      userId: incidentMembers.userId,
      role: incidentMembers.role,
      active: userProfiles.isActive,
      title: incidents.title,
      status: incidents.status,
      facilityId: incidents.facilityId,
    })
    .from(incidentMembers)
    .innerJoin(userProfiles, eq(userProfiles.id, incidentMembers.userId))
    .innerJoin(incidents, eq(incidents.id, incidentMembers.incidentId))
    .where(inArray(incidentMembers.incidentId, ids))
    .orderBy(asc(incidentMembers.createdAt), asc(userProfiles.fullName))
  const [leaving] = await tx
    .select({ name: userProfiles.fullName })
    .from(userProfiles)
    .where(eq(userProfiles.id, userId))
  const moved: { incidentId: string; userId: string }[] = []
  for (const incidentId of ids) {
    const members = rows.filter((r) => r.incidentId === incidentId)
    const next = successorOf(members, userId)
    if (!next) continue
    await tx
      .update(incidentMembers)
      .set({ role: 'assignee' })
      .where(and(eq(incidentMembers.incidentId, incidentId), eq(incidentMembers.userId, next)))
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'incident',
      entityId: incidentId,
      facilityId: members[0].facilityId,
      summary: `Chuyển người thực hiện vì khoá tài khoản: ${members[0].title}`,
    })
    const open = members[0].status === 'new' || members[0].status === 'in_progress'
    if (open && next !== ctx.userId) moved.push({ incidentId, userId: next })
  }
  if (moved.length === 0) return
  return async (db) => {
    for (const m of moved)
      await notifyIncidentAdded(
        db,
        ctx,
        m.incidentId,
        [{ userId: m.userId, role: 'assignee' }],
        `Chuyển từ ${leaving?.name ?? 'người đã nghỉ'} (tài khoản đã khoá)`,
      )
  }
})
