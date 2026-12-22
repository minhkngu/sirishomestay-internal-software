import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { hrSalaryAdvancePrompts, hrSalaryAdvances } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { ADVANCE_CALLBACK_PREFIX, canDecideAdvance } from '../../domain/advance-approvers'
import { notifyAdvanceDecided } from './notify'
import { approveSalaryAdvance, loadAdvanceApproverIds, rejectSalaryAdvance } from './requests'

export { ADVANCE_CALLBACK_PREFIX }

const GONE = 'Yêu cầu không còn (đã rút).'

function messageOf(error: unknown): string {
  if (error instanceof NotFoundError) return GONE
  if (error instanceof ValidationError || error instanceof ForbiddenError) return error.message
  throw error
}

/**
 * Nút Duyệt / Từ chối trên Telegram (`ad:a|r:<id>`). Quyền kiểm như trong app.
 * Từ chối cần lý do: `sendPrompt` gửi tin hỏi và trả về id tin đó để chờ trả lời.
 */
export async function handleAdvanceCallback(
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
      const row = await approveSalaryAdvance(db, ctx, id)
      await notifyAdvanceDecided(db, row, ctx)
      return { text: 'Đã duyệt', alert: false }
    }
    const [row] = await db.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, id))
    if (!row) return { text: GONE, alert: true }
    if (row.status !== 'requested') return { text: 'Yêu cầu đã được xử lý.', alert: true }
    if (!canDecideAdvance(ctx, row, await loadAdvanceApproverIds(db)))
      return { text: 'Bạn không được duyệt yêu cầu này.', alert: true }
    const messageId = await sendPrompt('yêu cầu ứng lương')
    if (!messageId) return { text: 'Không gửi được tin hỏi lý do, hãy từ chối trong ứng dụng.', alert: true }
    await db
      .insert(hrSalaryAdvancePrompts)
      .values({ chatId, messageId, advanceId: row.id, userId: ctx.userId })
      .onConflictDoNothing()
    return { text: 'Trả lời tin vừa gửi để ghi lý do', alert: false }
  } catch (error) {
    return { text: messageOf(error), alert: true }
  }
}

/** Tin trả lời lý do từ chối. null khi không phải câu trả lời của người đã bấm Từ chối. */
export async function handleAdvanceReply(
  db: DB,
  ctx: AccessContext,
  chatId: string,
  replyToMessageId: number,
  reason: string,
): Promise<string | null> {
  const where = and(eq(hrSalaryAdvancePrompts.chatId, chatId), eq(hrSalaryAdvancePrompts.messageId, replyToMessageId))
  const [prompt] = await db.select().from(hrSalaryAdvancePrompts).where(where)
  if (!prompt || prompt.userId !== ctx.userId) return null
  try {
    const row = await rejectSalaryAdvance(db, ctx, { id: prompt.advanceId, reason })
    await db.delete(hrSalaryAdvancePrompts).where(where)
    await notifyAdvanceDecided(db, row, ctx)
  } catch (error) {
    return messageOf(error)
  }
  return '❌ Đã từ chối yêu cầu.'
}
