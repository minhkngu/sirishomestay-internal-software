import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { canDelete, assertCanView, can } from '@/domain/access'
import { hasFacility } from '@/domain/cashbook'
import { todayVN } from '@/domain/dates'
import { listCashbook, listLeaseTargets } from '@/modules/cashbook'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { CashbookList } from '@/modules/cashbook/ui'

export default async function CashbookPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'cashbook')
  } catch {
    notFound()
  }
  const sp = await searchParams
  const month = sp.month === 'all' ? 'all' : /^\d{4}-\d{2}$/.test(sp.month ?? '') ? sp.month! : todayVN().slice(0, 7)
  const [facs, book, rooms, leases] = await Promise.all([
    listFacilities(db, ctx),
    listCashbook(db, ctx, { month: month === 'all' ? undefined : month }),
    listRooms(db, ctx, {}),
    listLeaseTargets(db, ctx),
  ])
  const facilities = facs.map((f) => ({ id: f.id, name: f.name }))
  return (
    <div className="space-y-5">
      <CashbookList
        rows={book.rows.filter((r) => r.source !== 'expense').filter(hasFacility)}
        depositHeld={book.depositHeld}
        facilities={facilities}
        rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        leases={leases}
        month={month}
        canEdit={can(ctx, 'cashbook')}
        deleteDepositFacilityIds={facs.filter((f) => canDelete(ctx, 'invoices', f.id)).map((f) => f.id)}
      />
    </div>
  )
}
