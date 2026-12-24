import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { releaseFinanceCashOfRequest, removeRequestExpenses } from '@/modules/cashbook'
import { removePurchasePayment } from '@/modules/purchasing'
import { undoReimburseStaffAdvance } from '@/modules/short-term'
import { writesExpense, type RequestLine } from '../../domain/payment-request'

/**
 * Xoá phiếu đã chi, trong transaction xoá phiếu. `refund` là câu trả lời ở popup:
 * - true (hoàn): gỡ khoản chi ở Thu chi, thanh toán của lô mua hàng, trạng thái hoàn ứng, và xoá dòng chi ở sổ tiền mặt (số dư tăng lại).
 *   Khoản đã bị xoá tay ở màn gốc thì bỏ qua; khoản không gỡ được (vd. đã vào kỳ lương) thì từ chối cả việc xoá.
 * - false (giữ nguyên): chỉ xoá phiếu; mọi khoản đã ghi còn nguyên, dòng chi ở sổ tiền mặt được đánh dấu phiếu đã xoá.
 */
export async function undoPaidRequest(
  tx: DB,
  ctx: AccessContext,
  request: {
    id: string
    code: string
    lines: RequestLine[]
    /** Phiếu chỉ có tổng: dòng Thu chi duy nhất đã ghi lúc chi. */
    lump?: { facilityId: string | null; amount: number } | null
  },
  refund: boolean,
  /** Người gọi đã kiểm quyền cho cả việc hoàn tác thì bỏ qua quyền của từng mục gốc. */
  options?: { skipExpensePermission?: boolean; skipAdvancePermission?: boolean },
) {
  if (refund) {
    await removeRequestExpenses(tx, ctx, {
      requestId: request.id,
      code: request.code,
      lines: request.lump ? [request.lump] : request.lines.filter((l) => writesExpense(l.type)),
      skipPermission: options?.skipExpensePermission,
    })
    for (const line of request.lines) {
      if (line.type === 'purchase' && line.sourceId && line.purchaseKind)
        await removePurchasePayment(tx, ctx, {
          purchaseId: line.sourceId,
          purchaseKind: line.purchaseKind,
          amount: line.amount,
          code: request.code,
        })
      if (line.type === 'advance' && line.sourceId) {
        try {
          await undoReimburseStaffAdvance(tx, ctx, line.sourceId, { skipPermission: options?.skipAdvancePermission })
        } catch (error) {
          // Khoản ứng đã được huỷ hoàn từ trước thì không cần làm lại.
          if (!(error instanceof ValidationError && error.message.includes('chưa được hoàn')))
            throw error instanceof ValidationError ? new ValidationError(`${line.title}: ${error.message}`) : error
        }
      }
    }
  }
  await releaseFinanceCashOfRequest(tx, ctx, {
    requestId: request.id,
    requestCode: request.code,
    mode: refund ? 'refund' : 'keep',
  })
}
