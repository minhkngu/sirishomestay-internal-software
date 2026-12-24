import { eq } from 'drizzle-orm'
import { paymentRequests, paymentRequestSources } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import { releaseFinanceCashOfRequest, updateRequestExpensesMethod } from '@/modules/cashbook'
import { recordAudit } from '@/modules/platform'
import { canManagePaidPayout, paidExpenseRows } from '../../domain/payment-request'
import { addRequestEvent, lockRequest } from './service'
import { undoPaidRequest } from './undo'

/**
 * Đổi phương thức chi của phiếu đã chi bằng tiền mặt sang chuyển khoản:
 * hoàn tiền lại vào Quỹ kế toán và cập nhật phương thức ở khoản chi đồng bộ.
 */
export async function changePaidRequestMethodToTransfer(db: DB, ctx: AccessContext, requestId: string): Promise<void> {
  await db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, ctx, requestId)
    if (row.status !== 'paid') throw new ValidationError('Chỉ sửa được phiếu đã chi')
    if (!canManagePaidPayout(ctx, row)) throw new ForbiddenError('Bạn không có quyền sửa khoản chi này')

    await releaseFinanceCashOfRequest(tx, ctx, {
      requestId: row.id,
      requestCode: row.code,
      mode: 'refund',
    })
    await updateRequestExpensesMethod(tx, row.id, 'transfer')
    await addRequestEvent(
      tx,
      ctx,
      row.id,
      'method_changed',
      'Đổi phương thức chi từ Tiền mặt sang Chuyển khoản ở Quỹ kế toán',
    )
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'payment_request',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Đổi phương thức chi phiếu ${row.code} sang chuyển khoản`,
    })
  })
}

/**
 * Xoá dòng chi ở Quỹ kế toán để chi lại: hoàn tiền về Quỹ kế toán, gỡ các khoản đã ghi,
 * giữ lại khoá nguồn và đưa phiếu về trạng thái Chờ chi (approved).
 */
export async function reopenPaidRequest(db: DB, ctx: AccessContext, requestId: string): Promise<void> {
  await db.transaction(async (trx) => {
    const tx = trx as unknown as DB
    const row = await lockRequest(tx, ctx, requestId)
    if (row.status !== 'paid') throw new ValidationError('Phiếu chưa ở trạng thái đã chi')
    if (!canManagePaidPayout(ctx, row)) throw new ForbiddenError('Bạn không có quyền xoá khoản chi này')

    await undoPaidRequest(
      tx,
      ctx,
      { id: row.id, code: row.code, lines: row.data.lines, expenses: paidExpenseRows(row.data) },
      true,
      {
        skipExpensePermission: true,
      },
    )

    const reholdKeys = row.data.lines
      .filter((l) => (l.type === 'purchase' || l.type === 'advance') && l.sourceId)
      .map((l) => `${l.type === 'purchase' ? 'purchase' : 'cash'}:${l.sourceId}`)
    if (reholdKeys.length) {
      await tx
        .insert(paymentRequestSources)
        .values(reholdKeys.map((sourceKey) => ({ sourceKey, requestId: row.id })))
        .onConflictDoNothing()
    }

    await tx
      .update(paymentRequests)
      .set({ status: 'approved', paidBy: null, paidAt: null, updatedAt: new Date() })
      .where(eq(paymentRequests.id, row.id))
    await addRequestEvent(tx, ctx, row.id, 'reopened', 'Xoá khoản chi ở Quỹ kế toán, chuyển phiếu về Chờ chi')
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'payment_request',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Mở lại phiếu ${row.code} để chi lại`,
    })
  })
}
