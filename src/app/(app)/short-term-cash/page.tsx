import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { assertCan, canDelete, can } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import {
  listActiveStaysForHousekeeping,
  listCashCategories,
  listCashFundOverview,
  listCashFundStaff,
  listGuestCredits,
} from '@/modules/short-term'
import { CashFundPage } from '@/modules/short-term/ui'

export default async function ShortTermCashPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  try {
    assertCan(ctx, 'short_term_cash')
  } catch {
    notFound()
  }

  const sp = await searchParams
  const month = sp.month === 'all' ? 'all' : /^\d{4}-\d{2}$/.test(sp.month ?? '') ? sp.month! : todayVN().slice(0, 7)

  const [overview, credits, categories, facs, rooms, stays, staff] = await Promise.all([
    listCashFundOverview(db, ctx, { month }),
    listGuestCredits(db, ctx),
    listCashCategories(db, ctx, { includeInactive: true }),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
    listActiveStaysForHousekeeping(db, ctx),
    listCashFundStaff(db, ctx),
  ])

  return (
    <CashFundPage
      month={month}
      overview={overview}
      credits={credits}
      categories={categories}
      facilities={facs.map((f) => ({ id: f.id, code: f.code, name: f.name }))}
      rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
      stays={stays}
      staff={staff}
      currentUserId={ctx.userId}
      deleteFacilityIds={facs.filter((f) => canDelete(ctx, 'short_term_cash', f.id)).map((f) => f.id)}
      canDeleteGlobal={ctx.isAdmin || canDelete(ctx, 'short_term_cash')}
      canViewPurchases={can(ctx, 'assets')}
    />
  )
}
