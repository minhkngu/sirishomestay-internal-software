import { eq } from 'drizzle-orm'
import { paymentRequests } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'
import {
  adjustmentText,
  canAdjustAmount,
  canAdjustPrice,
  isLump,
  payableAmounts,
  requestTotal,
  type RequestLine,
} from '../../domain/payment-request'
import { adjustInput } from './schemas'
import { addRequestEvent, assertRevision, forAudit, lockRequest } from './service'

type Row = Awaited<ReturnType<typeof lockRequest>>

/** Phiếu chỉ có tổng: chỉnh tổng của cả phiếu, cùng quy tắc lý do và lịch sử như chỉnh từng khoản. */
async function adjustLump(tx: DB, ctx: AccessContext, row: Row, data: ReturnType<typeof adjustInput.parse>) {
  const lumpSum = row.data.lumpSum!
  if (lumpSum === data.amount) throw new ValidationError('Số tiền chưa thay đổi')
  if (requestTotal({ ...row.data, lumpSum: data.amount }) <= 0)
    throw new ValidationError('Số mới nhỏ hơn phần giảm trên tổng, hãy lập lại phiếu')
  const from = row.data.lumpAdjustment?.from ?? lumpSum
  const lumpAdjustment =
    data.amount === from ? null : { from, reason: data.reason, byName: ctx.fullName, at: new Date().toISOString() }
  const [after] = await tx
    .update(paymentRequests)
    .set({
      data: { ...row.data, lumpSum: data.amount, lumpAdjustment },
      amount: requestTotal({ ...row.data, lumpSum: data.amount }),
      revision: row.revision + 1,
      updatedAt: new Date(),
    })
    .where(eq(paymentRequests.id, row.id))
    .returning()
  const note = adjustmentText('Tổng', lumpSum, data.amount, data.reason)
  await addRequestEvent(tx, ctx, row.id, 'adjusted', note)
  await recordAudit(tx, ctx, {
    action: 'update',
    entity: 'payment_request',
    entityId: row.id,
    facilityId: row.facilityId ?? undefined,
    summary: `Điều chỉnh tổng yêu cầu thanh toán ${row.code}: ${note}`,
    before: forAudit(row),
    after: forAudit(after),
  })
}

/**
 * Người duyệt hoặc người chi chỉnh giá một khoản ngay trên phiếu, trạng thái giữ nguyên.
 * Tăng revision để người đang mở bản cũ không duyệt, chi theo số cũ.
 */
export async function adjustRequestLine(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(adjustInput, input)
  await db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, ctx, data.id)
    if (!canAdjustPrice(ctx, row)) throw new ForbiddenError('Bạn không điều chỉnh được giá phiếu này')
    assertRevision(row, data.revision)
    if (isLump(row.data)) return adjustLump(tx, ctx, row, data)
    if (data.index === undefined) throw new ValidationError('Chọn khoản cần chỉnh')
    const line = row.data.lines[data.index]
    if (!line) throw new ValidationError('Không tìm thấy khoản cần chỉnh')
    if (!canAdjustAmount(line.type))
      throw new ValidationError('Khoản ứng hoàn đúng số đã ứng. Số sai thì sửa ở Quỹ tiền mặt rồi lập lại phiếu')
    if (line.amount === data.amount) throw new ValidationError('Số tiền chưa thay đổi')

    const from = line.adjustment?.from ?? line.amount
    const adjusted: RequestLine = {
      ...line,
      amount: data.amount,
      // Đưa về đúng giá cũ thì không còn là điều chỉnh; lịch sử vẫn giữ các lần đổi.
      adjustment:
        data.amount === from ? null : { from, reason: data.reason, byName: ctx.fullName, at: new Date().toISOString() },
    }
    const lines = row.data.lines.map((l, i) => (i === data.index ? adjusted : l))
    const next = { ...row.data, lines }
    if (requestTotal(next) <= 0 || payableAmounts(next).some((amount) => amount <= 0))
      throw new ValidationError('Số mới nhỏ hơn phần giảm trên tổng, hãy lập lại phiếu')
    const [after] = await tx
      .update(paymentRequests)
      .set({
        // Giữ dấu nội bộ và phần cộng, giảm tổng.
        data: { ...row.data, lines },
        amount: requestTotal({ ...row.data, lines }),
        revision: row.revision + 1,
        updatedAt: new Date(),
      })
      .where(eq(paymentRequests.id, row.id))
      .returning()
    const note = adjustmentText(line.title, line.amount, data.amount, data.reason)
    await addRequestEvent(tx, ctx, row.id, 'adjusted', note)
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'payment_request',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Điều chỉnh giá yêu cầu thanh toán ${row.code}: ${note}`,
      before: forAudit(row),
      after: forAudit(after),
    })
  })
}
