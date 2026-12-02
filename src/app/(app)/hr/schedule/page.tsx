import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listEmployeeOptions } from '@/modules/hr'
import { listMonthShifts } from '@/modules/hr-schedule'
import { MonthCalendar } from '@/modules/hr-schedule/ui'
import { listScheduleLeaves } from '@/modules/hr-attendance'
import { getAccessContext } from '@/modules/platform'

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; week?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_schedule')) notFound()
  const params = await searchParams
  const supplied = params.month ?? params.week?.slice(0, 7)
  const month = supplied && /^\d{4}-(0[1-9]|1[0-2])$/.test(supplied) ? supplied : todayVN().slice(0, 7)
  const [shifts, employees] = await Promise.all([
    listMonthShifts(db, ctx, month),
    listEmployeeOptions(db, ctx, 'hr_schedule'),
  ])
  const leaves = await listScheduleLeaves(db, ctx, month)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader title="Lịch làm việc" />
      </div>
      <p className="text-sm text-muted-foreground">
        Buồng phòng mặc định đi làm. Ghi ngày nghỉ trong Chấm công; ca làm dành cho nhân viên CSKH.
      </p>
      <MonthCalendar
        month={month}
        shifts={shifts.filter(
          (shift) => employees.find((employee) => employee.id === shift.employeeId)?.group !== 'housekeeping',
        )}
        employees={employees.filter((employee) => employee.group === 'customer_service')}
        leaves={leaves}
        canEdit={can(ctx, 'hr_schedule')}
      />
    </div>
  )
}
