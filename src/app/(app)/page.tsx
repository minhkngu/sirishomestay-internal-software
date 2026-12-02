import { db } from '@/db/client'
import { can } from '@/domain/access'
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
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Nhắc việc</h1>
        <p className="text-[13px] text-muted-foreground">
          {ctx.fullName ? `${ctx.fullName} — ` : ''}Tổng quan tình trạng vận hành và các đầu việc cần xử lý.
        </p>
      </div>

      {/* KPI Overview Strip */}
      <StatStrip {...stats} showDebt={can(ctx, 'invoices')} />

      <DashboardTasks
        reminders={reminders}
        facilities={facilities.map((f) => ({ id: f.id, name: f.name }))}
        rooms={rooms.map((r) => ({ id: r.id, code: r.code, facilityId: r.facilityId }))}
      />
    </div>
  )
}
