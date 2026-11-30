import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { canDelete, assertCanView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listCashbook, listExpenseDetails, listLeaseTargets } from '@/modules/cashbook'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { CashbookList, type ExpenseDetail } from '@/modules/cashbook/ui'

export default async function CashbookPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  try {
    assertCanView(ctx, 'cashbook')
  } catch {
    notFound()
  }
  const sp = await searchParams
  const month = sp.month === 'all' ? 'all' : /^\d{4}-\d{2}$/.test(sp.month ?? '') ? sp.month! : todayVN().slice(0, 7)
  const [facs, book, rooms, leases, details] = await Promise.all([
    listFacilities(db, ctx),
    listCashbook(db, ctx, { month: month === 'all' ? undefined : month }),
    listRooms(db, ctx, {}),
    listLeaseTargets(db, ctx),
    listExpenseDetails(db, ctx, month === 'all' ? undefined : month),
  ])
  const facilities = facs.map((f) => ({ id: f.id, name: f.name }))
  const expenses: Record<string, ExpenseDetail> = Object.fromEntries(details.map((d) => [d.id, d]))
  return (
    <div className="space-y-5">
      <CashbookList
        rows={book.rows}
        depositHeld={book.depositHeld}
        facilities={facilities}
        rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
        leases={leases}
        expenses={expenses}
        month={month}
        deleteExpenseFacilityIds={facs.filter((f) => canDelete(ctx, 'cashbook', f.id)).map((f) => f.id)}
        deleteDepositFacilityIds={facs.filter((f) => canDelete(ctx, 'invoices', f.id)).map((f) => f.id)}
      />
    </div>
  )
}
