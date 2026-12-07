import { and, desc, eq, ne, notInArray, sql } from 'drizzle-orm'
import { incidentComments, incidents, incidentThreadReads, userProfiles } from '@/db'
import { can } from '@/domain/access'
import { registerReminderProvider } from '@/modules/platform'

const PREVIEW_LENGTH = 60

/**
 * Sự cố có tin mới của người khác kể từ lần mở thread gần nhất của chính mình, với sự cố mình báo,
 * đang xử lý hoặc được nhắc tên. Được nhắc tên thì báo đỏ nhạt (vàng), còn lại là thông tin.
 */
registerReminderProvider('incident-threads', async (db, ctx) => {
  if (!can(ctx, 'incidents')) return []
  const rows = await db
    .select({
      incidentId: incidents.id,
      title: incidents.title,
      facilityId: incidents.facilityId,
      roomId: incidents.roomId,
      commentId: incidentComments.id,
      body: incidentComments.body,
      authorName: userProfiles.fullName,
      createdAt: incidentComments.createdAt,
      mentioned: sql<boolean>`${ctx.userId}::uuid = any(${incidentComments.mentionIds})`,
    })
    .from(incidentComments)
    .innerJoin(incidents, eq(incidents.id, incidentComments.incidentId))
    .innerJoin(userProfiles, eq(userProfiles.id, incidentComments.authorId))
    .leftJoin(
      incidentThreadReads,
      and(eq(incidentThreadReads.incidentId, incidents.id), eq(incidentThreadReads.userId, ctx.userId)),
    )
    .where(
      and(
        eq(incidentComments.kind, 'message'),
        ne(incidentComments.authorId, ctx.userId),
        notInArray(incidents.status, ['done', 'cancelled']),
        sql`(${incidentThreadReads.readAt} is null or ${incidentComments.createdAt} > ${incidentThreadReads.readAt})`,
        sql`(${incidents.assigneeId} = ${ctx.userId} or ${incidents.reportedBy} = ${ctx.userId} or ${ctx.userId}::uuid = any(${incidentComments.mentionIds}))`,
      ),
    )
    .orderBy(desc(incidentComments.createdAt))
  const byIncident = new Map<string, typeof rows>()
  for (const r of rows) {
    if (!can(ctx, 'incidents', r.facilityId)) continue
    byIncident.set(r.incidentId, [...(byIncident.get(r.incidentId) ?? []), r])
  }
  const items = [...byIncident.values()].map((list) => {
    const latest = list[0]
    const mentioned = list.some((r) => r.mentioned)
    const preview = latest.body.length > PREVIEW_LENGTH ? `${latest.body.slice(0, PREVIEW_LENGTH)}…` : latest.body
    return {
      label: latest.title,
      sub: `${list.length} tin mới · ${latest.authorName}: ${preview || 'đã gửi ảnh'}${mentioned ? ' · nhắc đến bạn' : ''}`,
      href: `/incidents/${latest.incidentId}`,
      severity: mentioned ? ('warning' as const) : ('info' as const),
      facilityId: latest.facilityId,
      roomId: latest.roomId,
    }
  })
  items.sort((a, b) => Number(b.severity === 'warning') - Number(a.severity === 'warning'))
  return [{ kind: 'incident_new_messages', title: 'Sự cố có tin mới', href: '/incidents', items }]
})
