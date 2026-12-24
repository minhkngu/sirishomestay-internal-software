import { and, eq, like, or } from 'drizzle-orm'
import { paymentRequests, paymentRequestSources } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { addExpense, spendFinanceCash } from '@/modules/cashbook'
import { recordAudit } from '@/modules/platform'
import { recordPurchasePayment } from '@/modules/purchasing'
import { reimburseStaffAdvances } from '@/modules/short-term'
import {
  canPay,
  expenseCategoryOf,
  isLump,
  lumpFacilityIdOf,
  lumpRoomIdOf,
  payableAmounts,
  requestTotal,
  splitsSurcharge,
  writesExpense,
  type RequestData,
  type RequestLine,
} from '../../domain/payment-request'
import { payInput } from './schemas'
import { addRequestEvent, assertRevision, lockRequest } from './service'
import { assertStillOwed } from './sources'

type PayData = ReturnType<typeof payInput.parse>
type Payment = Pick<PayData, 'paidOn' | 'expenseMethod' | 'sourceMethod'>

/** Hình thức áp cho dòng thứ `index` (không có là cả phiếu): chọn riêng dòng thắng lựa chọn chung. */
function paymentOf(data: PayData, index?: number): Payment {
  const chosen = index === undefined ? undefined : data.lineMethods?.[index]
  const whole = chosen ?? data.method
  return {
    paidOn: data.paidOn,
    expenseMethod: chosen ?? data.expenseMethod ?? data.method,
    sourceMethod: (chosen ? undefined : data.sourceMethod) ?? (whole === 'transfer' ? 'external' : whole),
  }
}

/** Khoản chi bằng tiền mặt tự trừ vào sổ tiền mặt của tài chính (không đủ số dư thì từ chối cả đợt). */
async function spendCash(
  tx: DB,
  ctx: AccessContext,
  request: { id: string; code: string; data: { internal?: boolean } },
  line: { amount: number; title: string; payee: { name: string } },
  payment: Payment,
) {
  await spendFinanceCash(tx, ctx, {
    amount: line.amount,
    occurredOn: payment.paidOn,
    requestId: request.id,
    requestCode: request.code,
    // Quỹ kế toán do người có quyền Chi tiền xem: phiếu nội bộ không để lộ nội dung và người nhận.
    note: request.data.internal ? 'Phiếu nội bộ' : `${line.title} · ${line.payee.name}`.slice(0, 500),
  })
}

/** Ghi một khoản vào màn nghiệp vụ sở hữu; quyền và luật của màn đó vẫn áp dụng. */
async function writeLine(
  tx: DB,
  ctx: AccessContext,
  request: { id: string; code: string; data: { internal?: boolean } },
  line: RequestLine,
  note: string,
  payment: Payment,
) {
  const { paidOn, expenseMethod, sourceMethod } = payment
  const { amount } = line

  await assertStillOwed(tx, line)
  if (writesExpense(line.type)) {
    await addExpense(tx, ctx, {
      facilityId: line.facilityId,
      roomId: line.roomId,
      category: expenseCategoryOf(line.type),
      date: paidOn,
      amount,
      method: expenseMethod,
      payee: line.payee.name,
      note: `${note} · ${line.title}`,
      paymentRequestId: request.id,
    })
    if (expenseMethod === 'cash') await spendCash(tx, ctx, request, line, payment)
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
    await recordPurchasePayment(tx, ctx, input)
    if (sourceMethod === 'cash') await spendCash(tx, ctx, request, line, payment)
    return
  }

  await reimburseStaffAdvances(tx, ctx, {
    ids: [line.sourceId],
    reimbursedOn: paidOn,
    // Tiền mặt trả hoàn ứng đi từ sổ tiền mặt của tài chính, không phải quỹ tiền mặt ngắn hạn.
    reimbursementMethod: 'external',
    reimbursementNote: note.slice(0, 500),
  })
  if (sourceMethod === 'cash') await spendCash(tx, ctx, request, line, payment)
}

/**
 * Phiếu chỉ có tổng: chi một lần theo tổng, ghi đúng một dòng Thu chi
 * (cơ sở và phòng chỉ ghi khi mọi khoản cùng một nơi, ngược lại là khoản chung).
 */
async function writeLump(
  tx: DB,
  ctx: AccessContext,
  request: { id: string; code: string; data: { internal?: boolean } },
  data: RequestData,
  note: string,
  payment: Payment,
) {
  const lumpSum = requestTotal(data)
  for (const line of data.lines) {
    try {
      await assertStillOwed(tx, line)
    } catch (error) {
      if (error instanceof ValidationError) throw new ValidationError(`${line.title}: ${error.message}`)
      throw error
    }
  }
  const titles = data.lines.map((l) => l.title).join('; ')
  const payee = data.lines[0].payee.name
  await addExpense(tx, ctx, {
    facilityId: lumpFacilityIdOf(data.lines),
    roomId: lumpRoomIdOf(data.lines),
    category: expenseCategoryOf(data.lines[0].type),
    date: payment.paidOn,
    amount: lumpSum,
    method: payment.expenseMethod,
    payee,
    note: `${note} · ${titles}`.slice(0, 500),
    paymentRequestId: request.id,
  })
  if (payment.expenseMethod === 'cash')
    await spendCash(tx, ctx, request, { amount: lumpSum, title: titles, payee: { name: payee } }, payment)
}

async function writeSurcharge(
  tx: DB,
  ctx: AccessContext,
  request: { id: string; code: string; data: { internal?: boolean } },
  data: RequestData,
  note: string,
  payment: Payment,
) {
  const amount = data.surcharge!
  const title = data.surchargeNote ?? 'Cộng thêm'
  const payee = data.lines[0].payee.name
  const method = payment.expenseMethod ?? (payment.sourceMethod === 'cash' ? 'cash' : 'transfer')
  await addExpense(tx, ctx, {
    facilityId: lumpFacilityIdOf(data.lines),
    roomId: lumpRoomIdOf(data.lines),
    category: expenseCategoryOf(data.lines[0].type),
    date: payment.paidOn,
    amount,
    method,
    payee,
    note: `${note} · ${title}`.slice(0, 500),
    paymentRequestId: request.id,
  })
  if (method === 'cash') await spendCash(tx, ctx, request, { amount, title, payee: { name: payee } }, payment)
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
    if (data.lineMethods && (isLump(row.data) || data.lineMethods.length !== lines.length))
      throw new ValidationError('Chọn hình thức chi cho từng dòng của phiếu (phiếu chỉ có tổng chi một hình thức)')
    const payments = lines.map((_, index) => paymentOf(data, index))
    if (lines.some((l, i) => writesExpense(l.type) && !payments[i]!.expenseMethod))
      throw new ValidationError('Chọn hình thức chi', { expenseMethod: 'Chọn hình thức chi' })
    if (lines.some((l, i) => !writesExpense(l.type) && !payments[i]!.sourceMethod))
      throw new ValidationError('Chọn nguồn tiền', { sourceMethod: 'Chọn nguồn tiền' })

    const note = [row.code, data.note].filter(Boolean).join(' · ')
    const request = { id: row.id, code: row.code, data: row.data }
    const amounts = payableAmounts(row.data)
    if (isLump(row.data)) await writeLump(tx, ctx, request, row.data, note, paymentOf(data))
    else
      for (const [index, source] of lines.entries()) {
        const line = { ...source, amount: amounts[index]! }
        try {
          await writeLine(tx, ctx, request, line, note, payments[index]!)
        } catch (error) {
          // Một khoản lỗi thì cả đợt không được ghi; nói rõ khoản nào.
          if (error instanceof ValidationError) throw new ValidationError(`${line.title}: ${error.message}`)
          throw error
        }
      }
    // Mua hàng, hoàn ứng không chia được phần cộng thêm vào khoản gốc: ghi một dòng Thu chi riêng.
    if (!isLump(row.data) && row.data.surcharge && !splitsSurcharge(row.data))
      await writeSurcharge(tx, ctx, request, row.data, note, payments[0]!)

    await tx
      .update(paymentRequests)
      .set({ status: 'paid', paidBy: ctx.userId, paidAt: new Date(), updatedAt: new Date() })
      .where(eq(paymentRequests.id, row.id))
    // Mua hàng và khoản ứng tự biết số đã trả nên được nhả; bảo trì giữ lại để không chi lần hai.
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
