import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { assertCanView, can } from '@/domain/access'
import { getFinanceCash } from '@/modules/cashbook'
import { FinanceCashView } from '@/modules/cashbook/ui'
import { getAccessContext } from '@/modules/platform'

export default async function FinanceCashPage() {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'payments_pay')
  } catch {
    notFound()
  }
  const book = await getFinanceCash(db, ctx)
  return <FinanceCashView {...book} canManage={can(ctx, 'payments_pay')} />
}
