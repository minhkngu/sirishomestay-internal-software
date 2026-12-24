import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { taskMembers, tasks, userProfiles } from '@/db'
import { formatDateVN } from '@/domain/dates'
import { registerReminderProvider } from '@/modules/platform'

/** Việc vừa xong được báo cho người giao trong ngần này ngày. */
const DONE_NOTICE_DAYS = 3

/**
 * Nhắc việc cho công việc được giao: người thực hiện thấy việc đang làm và việc quá hạn;
 * người giao thấy việc quá hạn của người khác và việc vừa hoàn thành. Người theo dõi không bị nhắc.
 */
registerReminderProvider('tasks', async (db, ctx, today) => {
  // Người giao chỉ được nhắc khi còn tên trong việc; không có tên thì không mở được.
  const mine = sql`exists (select 1 from ${taskMembers} where ${taskMembers.taskId} = ${tasks.id} and ${taskMembers.userId} = ${ctx.userId} and (${taskMembers.role} = 'assignee' or ${tasks.assignerId} = ${ctx.userId}))`
  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      status: tasks.status,
      dueOn: tasks.dueOn,
      priority: tasks.priority,
      assignerId: tasks.assignerId,
      completedAt: tasks.completedAt,
    })
    .from(tasks)
    .where(
      and(
        mine,
        sql`(${tasks.status} <> 'done' or ${tasks.completedAt} >= now() - interval '${sql.raw(String(DONE_NOTICE_DAYS))} days')`,
      ),
    )
    .orderBy(desc(tasks.createdAt))
  const members =
    rows.length === 0
      ? []
      : await db
          .select({
            taskId: taskMembers.taskId,
            userId: taskMembers.userId,
            role: taskMembers.role,
            name: userProfiles.fullName,
          })
          .from(taskMembers)
          .innerJoin(userProfiles, eq(userProfiles.id, taskMembers.userId))
          .where(
            and(
              inArray(
                taskMembers.taskId,
                rows.map((r) => r.id),
              ),
              eq(taskMembers.role, 'assignee'),
            ),
          )
  const doers = (taskId: string) => members.filter((m) => m.taskId === taskId)
  const iDo = (taskId: string) => doers(taskId).some((m) => m.userId === ctx.userId)
  const whoDoes = (taskId: string) => {
    const others = doers(taskId).filter((m) => m.userId !== ctx.userId)
    return others.length === 0 ? '' : others.map((m) => m.name).join(', ')
  }
  const open = rows.filter((r) => r.status !== 'done')
  const overdue = open.filter((r) => r.dueOn && r.dueOn < today)
  const overdueIds = new Set(overdue.map((r) => r.id))
  const assigned = open.filter((r) => iDo(r.id) && !overdueIds.has(r.id))
  const finished = rows.filter((r) => r.status === 'done' && r.assignerId === ctx.userId && !iDo(r.id))
  const dueText = (d: string | null) => (d ? `hạn ${formatDateVN(d)}` : 'không có hạn')
  return [
    {
      kind: 'task_overdue',
      title: 'Việc quá hạn',
      href: '/tasks',
      items: overdue.map((r) => ({
        label: r.title,
        sub: `${iDo(r.id) ? 'Bạn làm' : `${whoDoes(r.id) || 'Chưa có người'} làm`} · ${dueText(r.dueOn)}`,
        href: '/tasks',
        severity: 'danger' as const,
      })),
    },
    {
      kind: 'task_assigned',
      title: 'Việc được giao',
      href: '/tasks',
      items: assigned.map((r) => ({
        label: r.title,
        sub: `${dueText(r.dueOn)}${r.priority === 'high' ? ' · ưu tiên cao' : ''}`,
        href: '/tasks',
        severity: r.priority === 'high' || r.dueOn === today ? ('warning' as const) : ('info' as const),
      })),
    },
    {
      kind: 'task_done',
      title: 'Việc bạn giao đã xong',
      href: '/tasks',
      items: finished.map((r) => ({
        label: r.title,
        sub: whoDoes(r.id) ? `${whoDoes(r.id)} đã hoàn thành` : 'Đã hoàn thành',
        href: '/tasks',
        severity: 'info' as const,
      })),
    },
  ]
})
