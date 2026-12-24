import { eq } from 'drizzle-orm'
import { taskComments, taskMembers, tasks, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { formatMemberNotice, memberTemplateOf, type MemberNotice } from '@/lib/telegram/member-messages'
import {
  getMemberTemplate,
  getTelegramBotUsername,
  readTelegramPhotos,
  sendPrivateTelegram,
  telegramPhotoCaption,
} from '@/modules/platform'
import { TASK_STATUS_LABELS, type TaskStatus } from '../../domain/constants'
import type { AddedMember } from './service'

type Task = typeof tasks.$inferSelect

async function taskWithMembers(db: DB, taskId: string) {
  const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId))
  if (!task) return null
  const members = await db.select({ id: taskMembers.userId }).from(taskMembers).where(eq(taskMembers.taskId, taskId))
  return { task, memberIds: members.map((m) => m.id) }
}

const send = async (
  db: DB,
  task: Task,
  userIds: string[],
  notice: MemberNotice,
  media?: Pick<Parameters<typeof sendPrivateTelegram>[2], 'photos' | 'photoCaption'>,
) =>
  sendPrivateTelegram(db, userIds, {
    ...formatMemberNotice({
      subject: 'công việc',
      title: task.title,
      description: task.description,
      template: await getMemberTemplate(db, memberTemplateOf('công việc', notice.kind).code),
      notice,
      botUsername: getTelegramBotUsername(),
      startParam: 'tasks',
    }),
    ...media,
  })

const actorName = (ctx: AccessContext) => ctx.fullName || ctx.email

/** Báo người vừa được giao hoặc thêm theo dõi. Trả số tin gửi được. */
export async function notifyTaskAdded(db: DB, ctx: AccessContext, taskId: string, added: AddedMember[], note?: string) {
  if (added.length === 0) return 0
  const found = await taskWithMembers(db, taskId)
  if (!found) return 0
  let sent = 0
  for (const role of ['assignee', 'follower'] as const)
    sent += await send(
      db,
      found.task,
      added.filter((a) => a.role === role).map((a) => a.userId),
      { kind: 'added', role, actor: actorName(ctx), dueOn: found.task.dueOn, note },
    )
  return sent
}

/** Báo mọi người có tên trong việc khi trạng thái đổi, trừ người đổi. */
export async function notifyTaskStatus(
  db: DB,
  ctx: AccessContext,
  taskId: string,
  change: { from: TaskStatus; to: TaskStatus },
) {
  const found = await taskWithMembers(db, taskId)
  if (!found) return 0
  return send(
    db,
    found.task,
    found.memberIds.filter((id) => id !== ctx.userId),
    { kind: 'status', from: TASK_STATUS_LABELS[change.from], to: TASK_STATUS_LABELS[change.to], actor: actorName(ctx) },
  )
}

/**
 * Báo người thực hiện và người theo dõi khi có người trao đổi thêm, trừ người viết, kèm ảnh của chính tin đó.
 * Người được @ nhận một tin mở đầu bằng "<tên> nhắc bạn".
 */
export async function notifyTaskComment(db: DB, ctx: AccessContext, commentId: string): Promise<number> {
  const [comment] = await db.select().from(taskComments).where(eq(taskComments.id, commentId))
  if (!comment || comment.kind !== 'message') return 0
  const found = await taskWithMembers(db, comment.taskId)
  if (!found) return 0
  const [author] = await db
    .select({ name: userProfiles.fullName })
    .from(userProfiles)
    .where(eq(userProfiles.id, comment.authorId))
  const ids = found.memberIds.filter((id) => id !== comment.authorId)
  if (ids.length === 0) return 0
  // Tin không có chữ vẫn phải nói được người viết vừa gửi gì.
  const body = comment.body.trim() || `Đã gửi ${comment.photoIds.length} ảnh`
  const attached = new Set(comment.photoIds)
  const { photos, extra } = attached.size
    ? await readTelegramPhotos(db, ctx, 'task_photo', comment.taskId, (f) => attached.has(f.id))
    : { photos: [], extra: 0 }
  let sent = 0
  for (const mentioned of [true, false])
    sent += await send(
      db,
      found.task,
      ids.filter((id) => comment.mentionIds.includes(id) === mentioned),
      { kind: 'comment', author: author?.name ?? 'Một nhân viên', body, mentioned },
      { photos, photoCaption: telegramPhotoCaption(`Ảnh trao đổi: ${found.task.title}`, extra) },
    )
  return sent
}
