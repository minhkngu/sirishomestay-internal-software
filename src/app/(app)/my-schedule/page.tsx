import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { todayVN } from '@/domain/dates'
import { getMyEmployee } from '@/modules/hr'
import { listMyAttendanceMonth } from '@/modules/hr-attendance'
import { listMyMonthShifts } from '@/modules/hr-schedule'
import { MonthCalendar } from '@/modules/hr-schedule/ui'
import { getAccessContext } from '@/modules/platform'

export default async function MySchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; week?: string }>
}) {
  const ctx = await getAccessContext()
  const params = await searchParams
  const supplied = params.month ?? params.week?.slice(0, 7)
  const month = supplied && /^\d{4}-(0[1-9]|1[0-2])$/.test(supplied) ? supplied : todayVN().slice(0, 7)
  const employee = await getMyEmployee(db, ctx)
  const [shifts, attendance] = employee
    ? await Promise.all([listMyMonthShifts(db, ctx, month), listMyAttendanceMonth(db, ctx, month)])
    : [[], []]
  return (
    <div className="space-y-4">
      <PageHeader title="Lịch của tôi" />
      {employee ? (
        <MonthCalendar
          month={month}
          shifts={employee.group === 'housekeeping' ? [] : shifts}
          personal
          housekeeping={employee.group === 'housekeeping'}
          employment={{ startDate: employee.startDate, endDate: employee.endDate }}
          leaves={attendance.filter((item) => ['paid_leave', 'unpaid_leave'].includes(item.kind))}
        />
      ) : (
        <p>Tài khoản chưa liên kết hồ sơ nhân sự. Vui lòng liên hệ quản lý.</p>
      )}
    </div>
  )
}
