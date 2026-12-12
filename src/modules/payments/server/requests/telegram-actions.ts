import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import { paymentRequests, paymentTelegramPrompts } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { canReturn, canSeeRequest } from '../../domain/payment-request'
import { notifyRequest } from './notify'
import { approveRequest, returnRequest, type PaymentRequestRow } from './service'

export const PAYMENT_CALLBACK_PREFIX = 'pr:'

const GONE = 'Phiếu không còn (đã xoá) hoặc bạn không được xem.'

function messageOf(error: unknown): string {
  if (error instanceof NotFoundError) return GONE
  if (error instanceof ValidationError || error instanceof ForbiddenError) return error.message
  throw error
}

export type PaymentCallbackResult = { text: string; alert: boolean }

/**
 * Nút Duyệt / Từ chối trên Telegram (`pr:a|r:<id>:<revision>`). Quyền kiểm như trong app.
 * Từ chối cần lý do: `sendPrompt` gửi tin hỏi và trả về id tin đó để chờ trả lời.
 */
export async function handlePaymentCallback(
  db: DB,
  ctx: AccessContext,
  data: string,
  chatId: string,
  sendPrompt: (code: string) => Promise<number | null>,
): Promise<PaymentCallbackResult> {
  const [, action, id, rev] = data.split(':')
  const revision = Number(rev)
  if (
    (action !== 'a' && action !== 'r') ||
    !z.uuid().safeParse(id).success ||
    !Number.isInteger(revision) ||
    revision < 1
  ) {
    return { text: GONE, alert: true }
  }
  try {
    if (action === 'a') {
      await approveRequest(db, ctx, { id, revision })
      await notifyRequest(db, id, ctx)
      return { text: 'Đã duyệt', alert: false }
    }
    const [found] = await db.select().from(paymentRequests).where(eq(paymentRequests.id, id))
    const row = found as PaymentRequestRow | undefined
    if (!row || !canSeeRequest(ctx, row)) return { text: GONE, alert: true }
    if (row.status !== 'pending' && row.status !== 'approved') return { text: 'Phiếu đã được xử lý.', alert: true }
    if (!canReturn(ctx, row)) return { text: 'Bạn không có quyền từ chối phiếu này.', alert: true }
    if (row.revision !== revision) return { text: 'Phiếu vừa được sửa, xem tin mới nhất.', alert: true }
    const messageId = await sendPrompt(row.code)
    if (!messageId) return { text: 'Không gửi được tin hỏi lý do, hãy từ chối trong ứng dụng.', alert: true }
    await db
      .insert(paymentTelegramPrompts)
      .values({ chatId, messageId, requestId: row.id, userId: ctx.userId, revision })
      .onConflictDoNothing()
    return { text: 'Trả lời tin vừa gửi để ghi lý do', alert: false }
  } catch (error) {
    return { text: messageOf(error), alert: true }
  }
}

/**
 * Tin trả lời cho câu hỏi lý do. Trả về null khi không phải câu trả lời của người đã bấm Từ chối,
 * còn lại trả về dòng bot báo lại trong nhóm.
 */
export async function handlePaymentReply(
  db: DB,
  ctx: AccessContext,
  chatId: string,
  replyToMessageId: number,
  reason: string,
): Promise<string | null> {
  const where = and(eq(paymentTelegramPrompts.chatId, chatId), eq(paymentTelegramPrompts.messageId, replyToMessageId))
  const [prompt] = await db.select().from(paymentTelegramPrompts).where(where)
  if (!prompt || prompt.userId !== ctx.userId) return null
  try {
    await returnRequest(db, ctx, { id: prompt.requestId, revision: prompt.revision, reason })
  } catch (error) {
    return messageOf(error)
  }
  await db.delete(paymentTelegramPrompts).where(where)
  await notifyRequest(db, prompt.requestId, ctx)
  return '↩️ Đã trả phiếu lại để người gửi xem lại.'
}
