import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can, canDelete, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'
import {
  listHousekeepingMonth,
  listHousekeepingSchedules,
  listTodayHousekeeping,
  listTomorrowHousekeeping,
} from '@/modules/short-term'
import { HousekeepingPage } from '@/modules/short-term/ui'

export default async function HousekeepingRoutePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; tab?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'housekeeping') && !canView(ctx, 'tenants')) {
    notFound()
  }

  const sp = await searchParams
  const month = sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : todayVN().slice(0, 7)
  // Mở trang là thấy việc và ghi chú của hôm nay; đường dẫn có tháng thì vẫn vào lịch tháng.
  const initialTab = sp.tab === 'tomorrow' || sp.tab === 'calendar' ? sp.tab : sp.month ? 'calendar' : 'today'

  const [monthData, todayData, tomorrowData, schedules, facilities, rooms] = await Promise.all([
    listHousekeepingMonth(db, ctx, { month }),
    listTodayHousekeeping(db, ctx),
    listTomorrowHousekeeping(db, ctx),
    listHousekeepingSchedules(db, ctx),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
  ])

  return (
    <HousekeepingPage
      month={month}
      initialTab={initialTab}
      tasks={monthData.tasks}
      todayDate={todayData.date}
      todayItems={todayData.items}
      tomorrowDate={tomorrowData.date}
      tomorrowTemplate={tomorrowData.template}
      tomorrowItems={tomorrowData.items}
      facilities={facilities.filter((f) => f.isActive).map((f) => ({ id: f.id, code: f.code, name: f.name }))}
      rooms={rooms.map((r) => ({ id: r.id, facilityId: r.facilityId, code: r.code }))}
      assignees={monthData.assignees.map((a) => ({ id: a.id, fullName: a.fullName }))}
      canPickCustomer={canView(ctx, 'tenants')}
      schedules={schedules}
      canClean={can(ctx, 'housekeeping')}
      deleteFacilityIds={facilities.filter((f) => canDelete(ctx, 'housekeeping', f.id)).map((f) => f.id)}
    />
  )
}
