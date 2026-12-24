import { db } from '@/db/client'
import { getRequestFormData } from '@/modules/payments'
import { RequestForm } from '@/modules/payments/ui'
import { getAccessContext } from '@/modules/platform'

export async function NewPayment({ showHeading = true }: { showHeading?: boolean }) {
  const ctx = await getAccessContext()
  const options = await getRequestFormData(db, ctx)
  return (
    <div className={showHeading ? 'mx-auto max-w-xl space-y-4' : 'space-y-4'}>
      {showHeading && <h1 className="text-xl font-semibold tracking-tight">Lập phiếu thanh toán</h1>}
      <RequestForm options={options} />
    </div>
  )
}
