import { and, eq, like, or } from 'drizzle-orm'
import { paymentRequests, paymentRequestSources } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { addExpense } from '@/modules/cashbook'
import { recordAudit } from '@/modules/platform'
import { recordPurchasePayment, spendOnPurchase } from '@/modules/purchasing'
import { reimburseStaffAdvances } from '@/modules/short-term'
import { canPay, writesExpense, type RequestLine } from '../../domain/payment-request'
import { payInput } from './schemas'
import { addRequestEvent, assertRevision, lockRequest } from './service'
import { assertStillOwed } from './sources'

type Payment = ReturnType<typeof payInput.parse>

/** Ghi một khoản vào màn nghiệp vụ sở hữu; quyền và luật của màn đó vẫn áp dụng. */
async function writeLine(tx: DB, ctx: AccessContext, line: RequestLine, note: string, payment: Payment) {
  const { paidOn, expenseMethod, sourceMethod } = payment
  const { amount } = line

  await assertStillOwed(tx, line)
  if (writesExpense(line.type)) {
    await addExpense(tx, ctx, {
      facilityId: line.facilityId,
      roomId: line.roomId,
      category: line.type === 'manual_advance' ? 'other' : 'repair',
      date: paidOn,
      amount,
      method: expenseMethod,
      payee: line.payee.name,
      note: `${note} · ${line.title}`,
    })
    return
  }

  if (line.type === 'purchase') {
    const input = {
      purchaseId: line.sourceId,
      purchaseKind: line.purchaseKind,
      amount,
      occurredOn: paidOn,
      note,
    }
    await (sourceMethod === 'cash_fund' ? spendOnPurchase : recordPurchasePayment)(tx, ctx, input)
    return
  }

  await reimburseStaffAdvances(tx, ctx, {
    ids: [line.sourceId],
    reimbursedOn: paidOn,
    reimbursementMethod: sourceMethod,
    reimbursementNote: note.slice(0, 500),
  })
}

/** Đánh dấu đã chi: ghi từng khoản vào màn gốc và đổi trạng thái trong cùng một transaction. */
export async function payRequest(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(payInput, input)
  await db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, ctx, data.id)
    if (row.status === 'paid') throw new ValidationError('Phiếu đã được chi')
    if (row.status !== 'approved') throw new ValidationError('Phiếu chưa được duyệt')
    if (!canPay(ctx, row)) throw new ForbiddenError('Bạn không có quyền chi phiếu này')
    assertRevision(row, data.revision)

    const { lines } = row.data
    if (lines.some((l) => writesExpense(l.type)) && !data.expenseMethod)
      throw new ValidationError('Chọn hình thức chi', { expenseMethod: 'Chọn hình thức chi' })
    if (lines.some((l) => !writesExpense(l.type)) && !data.sourceMethod)
      throw new ValidationError('Chọn nguồn tiền', { sourceMethod: 'Chọn nguồn tiền' })

    const note = [row.code, data.note].filter(Boolean).join(' · ')
    for (const line of lines) {
      try {
        await writeLine(tx, ctx, line, note, data)
      } catch (error) {
        // Một khoản lỗi thì cả đợt không được ghi; nói rõ khoản nào.
        if (error instanceof ValidationError) throw new ValidationError(`${line.title}: ${error.message}`)
        throw error
      }
    }

    await tx
      .update(paymentRequests)
      .set({ status: 'paid', paidBy: ctx.userId, paidAt: new Date(), updatedAt: new Date() })
      .where(eq(paymentRequests.id, row.id))
    // Mua hàng và khoản ứng tự biết số đã trả nên được nhả; sự cố, bảo trì giữ lại để không chi lần hai.
    const sources = paymentRequestSources
    await tx
      .delete(sources)
      .where(
        and(
          eq(sources.requestId, row.id),
          or(like(sources.sourceKey, 'purchase:%'), like(sources.sourceKey, 'cash:%')),
        ),
      )
    await addRequestEvent(tx, ctx, row.id, 'paid', data.note)
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'payment_request',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Chi yêu cầu thanh toán ${row.code}`,
    })
  })
}
