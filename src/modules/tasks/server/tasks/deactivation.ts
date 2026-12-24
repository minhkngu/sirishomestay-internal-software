import { and, asc, eq, inArray } from 'drizzle-orm'
import { taskMembers, tasks, userProfiles } from '@/db'
import { successorOf } from '@/domain/members'
import { recordAudit, registerDeactivationHandler } from '@/modules/platform'
import { notifyTaskAdded } from './notify'

/** Người thực hiện cuối cùng nghỉ thì chuyển việc cho người theo dõi được thêm sớm nhất; chỉ báo tin việc chưa xong. */
registerDeactivationHandler('tasks', async (tx, ctx, userId) => {
  const mine = await tx
    .select({ id: taskMembers.taskId })
    .from(taskMembers)
    .where(and(eq(taskMembers.userId, userId), eq(taskMembers.role, 'assignee')))
  if (mine.length === 0) return
  const ids = mine.map((r) => r.id)
  const rows = await tx
    .select({
      taskId: taskMembers.taskId,
      userId: taskMembers.userId,
      role: taskMembers.role,
      active: userProfiles.isActive,
      title: tasks.title,
      status: tasks.status,
      facilityId: tasks.facilityId,
    })
    .from(taskMembers)
    .innerJoin(userProfiles, eq(userProfiles.id, taskMembers.userId))
    .innerJoin(tasks, eq(tasks.id, taskMembers.taskId))
    .where(inArray(taskMembers.taskId, ids))
    .orderBy(asc(taskMembers.createdAt), asc(userProfiles.fullName))
  const [leaving] = await tx
    .select({ name: userProfiles.fullName })
    .from(userProfiles)
    .where(eq(userProfiles.id, userId))
  const moved: { taskId: string; userId: string }[] = []
  for (const taskId of ids) {
    const members = rows.filter((r) => r.taskId === taskId)
    const next = successorOf(members, userId)
    if (!next) continue
    await tx
      .update(taskMembers)
      .set({ role: 'assignee' })
      .where(and(eq(taskMembers.taskId, taskId), eq(taskMembers.userId, next)))
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'task',
      entityId: taskId,
      facilityId: members[0].facilityId ?? undefined,
      summary: `Chuyển người thực hiện vì khoá tài khoản: ${members[0].title}`,
    })
    if (members[0].status !== 'done' && next !== ctx.userId) moved.push({ taskId, userId: next })
  }
  if (moved.length === 0) return
  return async (db) => {
    for (const m of moved)
      await notifyTaskAdded(
        db,
        ctx,
        m.taskId,
        [{ userId: m.userId, role: 'assignee' }],
        `Chuyển từ ${leaving?.name ?? 'người đã nghỉ'} (tài khoản đã khoá)`,
      )
  }
})
