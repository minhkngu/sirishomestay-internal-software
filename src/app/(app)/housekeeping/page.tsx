import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import { listHousekeepingMonth, listTomorrowHousekeeping } from '@/modules/short-term'
import { HousekeepingPage } from '@/modules/short-term/ui'

export default async function HousekeepingRoutePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; tab?: string }>
}) {
  const ctx = await getAccessContext()
  if (!can(ctx, 'housekeeping') && !can(ctx, 'short_term_guests')) {
    notFound()
  }

  const sp = await searchParams
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : todayVN().slice(0, 7)
  const initialTab = sp.tab === 'tomorrow' ? 'tomorrow' : 'calendar'

  const [monthData, tomorrowData, facilities, rooms] = await Promise.all([
    listHousekeepingMonth(db, ctx, { month }),
    listTomorrowHousekeeping(db, ctx),
    listFacilities(db, ctx),
    listRooms(db, ctx),
  ])

  return (
    <HousekeepingPage
      month={month}
      initialTab={initialTab}
      tasks={monthData.tasks}
      tomorrowDate={tomorrowData.date}
      tomorrowTemplate={tomorrowData.template}
      tomorrowItems={tomorrowData.items}
      facilities={facilities.filter((f) => f.isActive).map((f) => ({ id: f.id, name: f.name }))}
      rooms={rooms.filter((r) => r.isActive).map((r) => ({ id: r.id, facilityId: r.facilityId, code: r.code }))}
      assignees={monthData.assignees.map((a) => ({ id: a.id, fullName: a.fullName }))}
      canClean={can(ctx, 'housekeeping')}
    />
  )
}
