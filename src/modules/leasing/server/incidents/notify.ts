import { eq } from 'drizzle-orm'
import { incidentComments, incidents } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { INCIDENT_PRIORITY_LABELS, INCIDENT_STATUS_LABELS, type IncidentPriority } from '@/domain/incident-labels'
import type { IncidentStatus } from '@/domain/statuses'
import { formatMemberNotice, memberTemplateOf, type MemberNotice } from '@/lib/telegram/member-messages'
import { listFacilities, roomCodesByIds } from '@/modules/facilities'
import {
  getMemberTemplate,
  getTelegramBotUsername,
  readTelegramPhotos,
  sendPrivateTelegram,
  telegramPhotoCaption,
} from '@/modules/platform'
import { userNamesByIds } from '@/modules/users'
import { membersOf } from './members'
import type { AddedMember } from './service'

type Incident = typeof incidents.$inferSelect

// Đọc thẳng bảng: người thao tác có thể không có tên trong sự cố (người báo) nên không mở được qua service.
async function loadIncident(db: DB, id: string) {
  const [row] = await db.select().from(incidents).where(eq(incidents.id, id))
  return row ?? null
}

async function send(
  db: DB,
  ctx: AccessContext,
  inc: Incident,
  userIds: string[],
  notice: MemberNotice,
  extra: { photos?: Awaited<ReturnType<typeof readTelegramPhotos>>['photos']; photoCaption?: string } = {},
) {
  if (userIds.length === 0) return 0
  const [facilities, roomCodes] = await Promise.all([
    listFacilities(db, ctx),
    inc.roomId ? roomCodesByIds(db, ctx, [inc.roomId]) : Promise.resolve(new Map<string, string>()),
  ])
  const roomCode = inc.roomId ? roomCodes.get(inc.roomId) : undefined
  const place = [facilities.find((f) => f.id === inc.facilityId)?.name, roomCode ? `P.${roomCode}` : inc.locationArea]
    .filter(Boolean)
    .join(' · ')
  return sendPrivateTelegram(db, userIds, {
    ...formatMemberNotice({
      subject: 'sự cố',
      title: inc.title,
      place,
      description: inc.description,
      priority: INCIDENT_PRIORITY_LABELS[inc.priority as IncidentPriority],
      template: await getMemberTemplate(db, memberTemplateOf('sự cố', notice.kind).code),
      notice,
      botUsername: getTelegramBotUsername(),
      startParam: `inc_${inc.id}`,
    }),
    ...extra,
  })
}

const actorName = (ctx: AccessContext) => ctx.fullName || ctx.email

const membersExcept = async (db: DB, incidentId: string, userId: string) => {
  const m = await membersOf(db, incidentId)
  return [...m.assignee, ...m.follower].filter((id) => id !== userId)
}

/** Báo người vừa được giao hoặc thêm theo dõi. Trả số tin gửi được. */
export async function notifyIncidentAdded(
  db: DB,
  ctx: AccessContext,
  incidentId: string,
  added: AddedMember[],
  note?: string,
) {
  if (added.length === 0) return 0
  const inc = await loadIncident(db, incidentId)
  if (!inc) return 0
  let sent = 0
  for (const role of ['assignee', 'follower'] as const)
    sent += await send(
      db,
      ctx,
      inc,
      added.filter((a) => a.role === role).map((a) => a.userId),
      { kind: 'added', role, actor: actorName(ctx), dueOn: inc.dueOn, note },
    )
  return sent
}

/** Báo mọi người có tên trong sự cố khi trạng thái đổi, trừ người đổi. */
export async function notifyIncidentStatus(
  db: DB,
  ctx: AccessContext,
  incidentId: string,
  change: { from: IncidentStatus; to: IncidentStatus },
) {
  if (change.from === change.to) return 0
  const inc = await loadIncident(db, incidentId)
  if (!inc) return 0
  return send(db, ctx, inc, await membersExcept(db, incidentId, ctx.userId), {
    kind: 'status',
    from: INCIDENT_STATUS_LABELS[change.from],
    to: INCIDENT_STATUS_LABELS[change.to],
    actor: actorName(ctx),
  })
}

/**
 * Báo người thực hiện và người theo dõi một tin vừa gửi trong sự cố, trừ người viết, kèm ảnh của chính tin đó.
 * Người được @ nhận tin mở đầu bằng "<tên> nhắc bạn".
 */
export async function notifyIncidentComment(db: DB, ctx: AccessContext, commentId: string): Promise<number> {
  const [comment] = await db.select().from(incidentComments).where(eq(incidentComments.id, commentId))
  // Người viết có thể đã xoá tin trước khi bot kịp gửi.
  if (!comment || comment.kind !== 'message') return 0
  const inc = await loadIncident(db, comment.incidentId)
  if (!inc) return 0
  const ids = await membersExcept(db, inc.id, comment.authorId)
  if (ids.length === 0) return 0
  const names = await userNamesByIds(db, ctx, [comment.authorId])
  // Tin không có chữ vẫn phải nói được người viết vừa gửi gì.
  const body =
    comment.body.trim() ||
    (comment.photoIds.length
      ? `Đã gửi ${comment.photoIds.length} ảnh`
      : `Đã gắn ${comment.incidentRefIds.length} sự cố cũ`)
  const attached = new Set(comment.photoIds)
  const { photos, extra } = attached.size
    ? await readTelegramPhotos(db, ctx, 'incident_photo', inc.id, (f) => attached.has(f.id))
    : { photos: [], extra: 0 }
  let sent = 0
  for (const mentioned of [true, false])
    sent += await send(
      db,
      ctx,
      inc,
      ids.filter((id) => comment.mentionIds.includes(id) === mentioned),
      { kind: 'comment', author: names.get(comment.authorId) ?? 'Một nhân viên', body, mentioned },
      { photos, photoCaption: telegramPhotoCaption(`Ảnh trao đổi: ${inc.title}`, extra) },
    )
  return sent
}
