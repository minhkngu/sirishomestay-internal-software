import { db } from '@/db/client'
import { canCreateRequest, listRequests, REQUEST_STATUSES, type RequestStatus } from '@/modules/payments'
import { PaymentList } from '@/modules/payments/ui'
import { getAccessContext } from '@/modules/platform'

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await getAccessContext()
  const [{ status }, rows, canCreate] = await Promise.all([
    searchParams,
    listRequests(db, ctx),
    canCreateRequest(db, ctx),
  ])
  const current =
    status === 'all' || REQUEST_STATUSES.includes(status as RequestStatus) ? (status as RequestStatus | 'all') : 'all'
  return <PaymentList rows={rows} status={current} canCreate={canCreate} />
}
