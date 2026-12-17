import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { todayVN } from '@/domain/dates'
import { getMyEmployee } from '@/modules/hr'
import { getMyClock, listMyAttendanceMonth, listMyCorrections, toClockView } from '@/modules/hr-attendance'
import { ClockCard, CorrectionRequests } from '@/modules/hr-attendance/ui'
import { listMyMonthShifts } from '@/modules/hr-schedule'
import { MonthCalendar } from '@/modules/hr-schedule/ui'
import { getAccessContext } from '@/modules/platform'

/** Lịch làm việc của chính nhân viên, giờ chấm công thực tế hiện ngay trong từng ô ngày. */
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
  const [shifts, attendance, clock, corrections] = employee
    ? await Promise.all([
        listMyMonthShifts(db, ctx, month),
        listMyAttendanceMonth(db, ctx, month),
        getMyClock(db, ctx),
        listMyCorrections(db, ctx),
      ])
    : [[], [], null, []]
  return (
    <div className="space-y-4">
      <PageHeader title="Lịch & chấm công" />
      {employee ? (
        <>
          {clock && <ClockCard clock={toClockView(clock.state, clock.choices)} />}
          <CorrectionRequests items={corrections} />
          <MonthCalendar
            month={month}
            shifts={employee.group === 'housekeeping' ? [] : shifts}
            personal
            housekeeping={employee.group === 'housekeeping'}
            employment={{ startDate: employee.startDate, endDate: employee.endDate }}
            leaves={attendance.filter((item) => ['paid_leave', 'unpaid_leave'].includes(item.kind))}
            actuals={attendance
              .filter((item) => item.actualStart || item.actualEnd)
              .map((item) => ({
                id: item.id,
                day: item.day,
                actualStart: item.actualStart?.toISOString() ?? null,
                actualEnd: item.actualEnd?.toISOString() ?? null,
              }))}
          />
        </>
      ) : (
        <p>Tài khoản chưa liên kết hồ sơ nhân sự. Vui lòng liên hệ quản lý.</p>
      )}
    </div>
  )
}
