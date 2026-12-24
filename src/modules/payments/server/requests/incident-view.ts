import { sql } from 'drizzle-orm'
import { paymentRequests } from '@/db'
import { registerIncidentViewGrant } from '@/modules/leasing'
import { canApprove, canSeeRequest } from '../../domain/payment-request'
import type { PaymentRequestRow } from './service'

/**
 * Xem được sự cố dù không có tên trong đó: người duyệt được phiếu đang chờ chứa sự cố;
 * phiếu đã duyệt hoặc đã chi thì mọi người xem được phiếu.
 */
export function registerPaymentIncidentView() {
  registerIncidentViewGrant(async (db, ctx, incidentId) => {
    // Sự cố chi được nhiều lần nên không giữ khoá nguồn: tìm theo các dòng trong phiếu.
    const line = JSON.stringify([{ type: 'incident', sourceId: incidentId }])
    const rows = await db
      .select()
      .from(paymentRequests)
      .where(sql`${paymentRequests.data}::jsonb -> 'lines' @> ${line}::jsonb`)
    return (rows as PaymentRequestRow[]).some(
      (r) => canApprove(ctx, r) || ((r.status === 'approved' || r.status === 'paid') && canSeeRequest(ctx, r)),
    )
  })
}
