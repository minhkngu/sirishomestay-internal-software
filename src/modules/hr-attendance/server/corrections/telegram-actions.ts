import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { hrAttendanceRequestPrompts, hrAttendanceRequests } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { canDecideCorrection } from '../../domain/correction'
import { notifyCorrectionDecided } from './notify'
import { approveCorrection, loadCorrectionApproverIds, rejectCorrection } from './service'

export const CORRECTION_CALLBACK_PREFIX = 'ac:'

const GONE = 'Yêu cầu không còn (đã rút).'

function messageOf(error: unknown): string {
  if (error instanceof NotFoundError) return GONE
  if (error instanceof ValidationError || error instanceof ForbiddenError) return error.message
  throw error
}

/**
 * Nút Duyệt / Từ chối trên Telegram (`ac:a|r:<id>`). Quyền kiểm như trong app.
 * Từ chối cần lý do: `sendPrompt` gửi tin hỏi và trả về id tin đó để chờ trả lời.
 */
export async function handleCorrectionCallback(
  db: DB,
  ctx: AccessContext,
  data: string,
  chatId: string,
  sendPrompt: (subject: string) => Promise<number | null>,
): Promise<{ text: string; alert: boolean }> {
  const [, action, id] = data.split(':')
  if ((action !== 'a' && action !== 'r') || !z.uuid().safeParse(id).success) return { text: GONE, alert: true }
  try {
    if (action === 'a') {
      const row = await approveCorrection(db, ctx, id)
      await notifyCorrectionDecided(db, row, ctx)
      return { text: 'Đã duyệt', alert: false }
    }
    const [row] = await db.select().from(hrAttendanceRequests).where(eq(hrAttendanceRequests.id, id))
    if (!row) return { text: GONE, alert: true }
    if (row.status !== 'pending') return { text: 'Yêu cầu đã được xử lý.', alert: true }
    if (!canDecideCorrection(ctx, row, await loadCorrectionApproverIds(db)))
      return { text: 'Bạn không được duyệt yêu cầu này.', alert: true }
    const messageId = await sendPrompt('yêu cầu sửa chấm công')
    if (!messageId) return { text: 'Không gửi được tin hỏi lý do, hãy từ chối trong ứng dụng.', alert: true }
    await db
      .insert(hrAttendanceRequestPrompts)
      .values({ chatId, messageId, requestId: row.id, userId: ctx.userId })
      .onConflictDoNothing()
    return { text: 'Trả lời tin vừa gửi để ghi lý do', alert: false }
  } catch (error) {
    return { text: messageOf(error), alert: true }
  }
}

/** Tin trả lời lý do từ chối. null khi không phải câu trả lời của người đã bấm Từ chối. */
export async function handleCorrectionReply(
  db: DB,
  ctx: AccessContext,
  chatId: string,
  replyToMessageId: number,
  reason: string,
): Promise<string | null> {
  const where = and(
    eq(hrAttendanceRequestPrompts.chatId, chatId),
    eq(hrAttendanceRequestPrompts.messageId, replyToMessageId),
  )
  const [prompt] = await db.select().from(hrAttendanceRequestPrompts).where(where)
  if (!prompt || prompt.userId !== ctx.userId) return null
  try {
    const row = await rejectCorrection(db, ctx, { id: prompt.requestId, reason })
    await db.delete(hrAttendanceRequestPrompts).where(where)
    await notifyCorrectionDecided(db, row, ctx)
  } catch (error) {
    return messageOf(error)
  }
  return '❌ Đã từ chối yêu cầu.'
}
