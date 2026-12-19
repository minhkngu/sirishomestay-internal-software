import { eq } from 'drizzle-orm'
import { paymentRequestEvents } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { formatTimeVN } from '@/domain/dates'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { canResendRequest, resendAvailableAt } from '../../domain/payment-request'
import { getApprovalSettings } from '../settings/service'
import { resendApproval } from './notify'
import { versionInput } from './schemas'
import { lockRequest } from './service'

/** Nhắc duyệt: gửi lại tin Telegram của phiếu đang chờ duyệt, mỗi lần cách nhau ít nhất 12 tiếng. */
export async function resendRequest(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const { id } = parseInput(versionInput.pick({ id: true }), input)
  // Ghi lần gửi ngay trong lúc khoá phiếu để hai người không gửi trùng.
  const { row, eventId } = await db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, ctx, id)
    if (row.status !== 'pending') throw new ValidationError('Chỉ gửi lại được phiếu đang chờ duyệt')
    if (!canResendRequest(ctx, row)) throw new ForbiddenError('Bạn không có quyền gửi lại phiếu này')
    const events = await tx.select().from(paymentRequestEvents).where(eq(paymentRequestEvents.requestId, id))
    const { resendHours } = await getApprovalSettings(tx)
    const next = resendAvailableAt(events, row.telegramMessages.length > 0, resendHours)
    if (next)
      throw new ValidationError(`Mỗi lần gửi cách nhau ${resendHours} tiếng. Gửi lại được từ ${formatTimeVN(next)}`)
    const [event] = await tx
      .insert(paymentRequestEvents)
      .values({ requestId: id, action: 'resent', actorId: ctx.userId })
      .returning()
    return { row, eventId: event.id }
  })
  if (!(await resendApproval(db, row, ctx))) {
    await db.delete(paymentRequestEvents).where(eq(paymentRequestEvents.id, eventId))
    throw new ValidationError(
      'Chưa gửi được. Kiểm tra mục Duyệt đề nghị chi và Thông báo tự động & hẹn giờ trong Cài đặt, Telegram & Duyệt',
    )
  }
}
