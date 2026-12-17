import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can, canDelete, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import {
  listActiveStaysForHousekeeping,
  listHousekeepingMonth,
  listHousekeepingSchedules,
  listTomorrowHousekeeping,
} from '@/modules/short-term'
import { HousekeepingPage } from '@/modules/short-term/ui'

export default async function HousekeepingRoutePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; tab?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'housekeeping') && !canView(ctx, 'short_term_guests')) {
    notFound()
  }

  const sp = await searchParams
  const month = sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : todayVN().slice(0, 7)
  const initialTab = sp.tab === 'tomorrow' ? 'tomorrow' : 'calendar'

  const [monthData, tomorrowData, activeStays, schedules, facilities, rooms] = await Promise.all([
    listHousekeepingMonth(db, ctx, { month }),
    listTomorrowHousekeeping(db, ctx),
    listActiveStaysForHousekeeping(db, ctx),
    listHousekeepingSchedules(db, ctx),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
  ])

  return (
    <HousekeepingPage
      month={month}
      initialTab={initialTab}
      tasks={monthData.tasks}
      tomorrowDate={tomorrowData.date}
      tomorrowTemplate={tomorrowData.template}
      tomorrowItems={tomorrowData.items}
      facilities={facilities.filter((f) => f.isActive).map((f) => ({ id: f.id, code: f.code, name: f.name }))}
      rooms={rooms.map((r) => ({ id: r.id, facilityId: r.facilityId, code: r.code }))}
      assignees={monthData.assignees.map((a) => ({ id: a.id, fullName: a.fullName }))}
      activeStays={activeStays}
      schedules={schedules}
      canClean={can(ctx, 'housekeeping')}
      deleteFacilityIds={facilities.filter((f) => canDelete(ctx, 'housekeeping', f.id)).map((f) => f.id)}
    />
  )
}
