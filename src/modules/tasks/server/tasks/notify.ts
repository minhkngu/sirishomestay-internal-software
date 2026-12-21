import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import { taskComments, taskMembers, tasks, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { buildTelegramDeepLink } from '@/lib/telegram/inline'
import { getTelegramBotUsername, sendTelegramGroupMessage } from '@/modules/platform'

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Tin chỉ trích chừng này ký tự của lời trao đổi; phần còn lại xem trong công việc. */
const PREVIEW_LENGTH = 500

/**
 * Báo qua bot Telegram cho những người đang theo dõi công việc khi có người trao đổi thêm.
 * Chỉ gửi riêng từng người (đang hoạt động, đã liên kết Telegram), bỏ qua người viết lời trao đổi.
 * Trả số tin gửi được.
 */
export async function notifyTaskComment(db: DB, commentId: string): Promise<number> {
  const [comment] = await db.select().from(taskComments).where(eq(taskComments.id, commentId))
  if (!comment || comment.kind !== 'message') return 0
  const [task] = await db.select().from(tasks).where(eq(tasks.id, comment.taskId))
  if (!task) return 0
  const followers = await db
    .select({ id: taskMembers.userId })
    .from(taskMembers)
    .where(and(eq(taskMembers.taskId, task.id), eq(taskMembers.role, 'follower')))
  const ids = followers.map((f) => f.id).filter((id) => id !== comment.authorId)
  if (!ids.length) return 0
  const people = await db
    .select({ telegramId: userProfiles.telegramUserId })
    .from(userProfiles)
    .where(and(inArray(userProfiles.id, ids), eq(userProfiles.isActive, true), isNotNull(userProfiles.telegramUserId)))
  const [author] = await db
    .select({ name: userProfiles.fullName })
    .from(userProfiles)
    .where(eq(userProfiles.id, comment.authorId))

  const body = comment.body.length > PREVIEW_LENGTH ? `${comment.body.slice(0, PREVIEW_LENGTH)}…` : comment.body
  const text = [
    `💬 <b>Trao đổi mới</b> · ${escape(task.title)}`,
    `<b>${escape(author?.name ?? 'Một nhân viên')}</b>: ${escape(body)}`,
  ].join('\n')
  const url = buildTelegramDeepLink(getTelegramBotUsername(), 'tasks')
  const replyMarkup = url ? { inline_keyboard: [[{ text: 'Mở công việc', url }]] } : undefined

  let sent = 0
  for (const { telegramId } of people) {
    if (!telegramId) continue
    // Một người lỗi (chặn bot, đổi tài khoản) không làm mất tin của người khác.
    const r = await sendTelegramGroupMessage(db, telegramId, text, { replyMarkup, protectContent: true })
    if (r.ok) sent += 1
  }
  return sent
}
