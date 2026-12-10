import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { assertCanView, can } from '@/domain/access'
import { FINANCE_CASH_ORPHAN_NOTE, getFinanceCash } from '@/modules/cashbook'
import { FinanceCashView } from '@/modules/cashbook/ui'
import { changePaidRequestMethodToTransferAction, reopenPaidRequestAction } from '@/modules/payments/actions'
import { getAccessContext, listFiles } from '@/modules/platform'

export default async function FinanceCashPage() {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'payments_pay')
  } catch {
    notFound()
  }
  const book = await getFinanceCash(db, ctx)
  const requestIds = [
    ...new Set(
      book.rows
        .filter((r) => r.kind === 'payment' && r.requestId && !r.note.startsWith(FINANCE_CASH_ORPHAN_NOTE))
        .map((r) => r.requestId!),
    ),
  ]
  const fileEntries = await Promise.all(
    requestIds.map(async (id) => {
      const files = await listFiles(db, ctx, 'payment_request', id).catch(() => [])
      return [
        id,
        files.map((f) => ({ id: f.id, name: f.name, contentType: f.contentType })),
      ] as const
    }),
  )
  const attachmentsByRequestId = Object.fromEntries(fileEntries)
  return (
    <FinanceCashView
      {...book}
      canManage={can(ctx, 'payments_pay')}
      attachmentsByRequestId={attachmentsByRequestId}
      onChangeMethodToTransfer={changePaidRequestMethodToTransferAction}
      onReopenRequest={reopenPaidRequestAction}
    />
  )
}
