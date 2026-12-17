import { and, desc, eq, or, sql } from 'drizzle-orm'
import { tasks, userProfiles } from '@/db'
import { formatDateVN } from '@/domain/dates'
import { registerReminderProvider } from '@/modules/platform'

/** Việc vừa xong được báo cho người giao trong ngần này ngày. */
const DONE_NOTICE_DAYS = 3

/**
 * Nhắc việc cho công việc được giao: người thực hiện thấy việc đang làm và việc quá hạn;
 * người giao thấy việc quá hạn của người khác và việc vừa hoàn thành.
 */
registerReminderProvider('tasks', async (db, ctx, today) => {
  const mine = or(eq(tasks.assigneeId, ctx.userId), eq(tasks.assignerId, ctx.userId))
  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      status: tasks.status,
      dueOn: tasks.dueOn,
      priority: tasks.priority,
      assigneeId: tasks.assigneeId,
      assignerId: tasks.assignerId,
      completedAt: tasks.completedAt,
      assigneeName: userProfiles.fullName,
    })
    .from(tasks)
    .innerJoin(userProfiles, eq(userProfiles.id, tasks.assigneeId))
    .where(
      and(
        mine,
        sql`(${tasks.status} <> 'done' or ${tasks.completedAt} >= now() - interval '${sql.raw(String(DONE_NOTICE_DAYS))} days')`,
      ),
    )
    .orderBy(desc(tasks.createdAt))
  const open = rows.filter((r) => r.status !== 'done')
  const overdue = open.filter((r) => r.dueOn && r.dueOn < today)
  const overdueIds = new Set(overdue.map((r) => r.id))
  const assigned = open.filter((r) => r.assigneeId === ctx.userId && !overdueIds.has(r.id))
  const finished = rows.filter((r) => r.status === 'done' && r.assignerId === ctx.userId && r.assigneeId !== ctx.userId)
  const dueText = (d: string | null) => (d ? `hạn ${formatDateVN(d)}` : 'không có hạn')
  return [
    {
      kind: 'task_overdue',
      title: 'Việc quá hạn',
      href: '/tasks',
      items: overdue.map((r) => ({
        label: r.title,
        sub: `${r.assigneeId === ctx.userId ? 'Bạn làm' : `${r.assigneeName} làm`} · ${dueText(r.dueOn)}`,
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
        sub: `${r.assigneeName} đã hoàn thành`,
        href: '/tasks',
        severity: 'info' as const,
      })),
    },
  ]
})
