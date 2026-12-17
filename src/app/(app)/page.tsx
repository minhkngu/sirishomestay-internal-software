import { db } from '@/db/client'
import { PageHeader } from '@/components/page-header'
import { canView } from '@/domain/access'
import { formatDateVN, todayVN } from '@/domain/dates'
import { DashboardTasks, StatStrip } from '@/modules/dashboard/ui'
import { getDashboard } from '@/modules/dashboard'
import { listFacilities, listRooms } from '@/modules/facilities'
import { getAccessContext } from '@/modules/platform'

export default async function HomePage() {
  const ctx = await getAccessContext()
  const [{ stats, reminders }, facilities, rooms] = await Promise.all([
    getDashboard(db, ctx),
    listFacilities(db, ctx),
    listRooms(db, ctx, {}),
  ])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nhắc việc"
        description={`Hôm nay ${formatDateVN(todayVN())}: ${reminders.reduce((n, r) => n + r.count, 0)} việc cần xử lý.`}
      />

      {/* KPI Overview Strip */}
      <StatStrip {...stats} showDebt={canView(ctx, 'invoices')} />

      <DashboardTasks
        reminders={reminders}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
        rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
      />
    </div>
  )
}
