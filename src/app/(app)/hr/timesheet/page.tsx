import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listEmployeeOptions } from '@/modules/hr'
import {
  listAttendanceMonth,
  listPendingCorrections,
  listScheduleLeaves,
  listWorkWeekdays,
} from '@/modules/hr-attendance'
import { CorrectionInbox, TimesheetBoard } from '@/modules/hr-attendance/ui'
import { listAttendanceMonthShifts, listMonthShifts, listShiftTemplateOptions } from '@/modules/hr-schedule'
import { getAccessContext } from '@/modules/platform'

export default async function TimesheetPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  const canAttendance = canView(ctx, 'hr_attendance')
  if (!canAttendance && !canView(ctx, 'hr_schedule')) notFound()
  const params = await searchParams
  const today = todayVN()
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : today.slice(0, 7)
  // Người không có quyền công không gọi truy vấn công: chỉ biết ai nghỉ, không biết loại hay giờ.
  const [employees, shifts, records, leaves, workWeekdays, shiftTemplates] = await Promise.all([
    listEmployeeOptions(db, ctx, canAttendance ? 'hr_attendance' : 'hr_schedule'),
    canAttendance ? listAttendanceMonthShifts(db, ctx, month) : listMonthShifts(db, ctx, month),
    canAttendance ? listAttendanceMonth(db, ctx, month) : null,
    canAttendance ? [] : listScheduleLeaves(db, ctx, month),
    listWorkWeekdays(db, ctx, month),
    canView(ctx, 'hr_schedule') ? listShiftTemplateOptions(db, ctx) : [],
  ])
  const corrections = await listPendingCorrections(db, ctx)
  return (
    <div className="space-y-4">
      <CorrectionInbox items={corrections} />
      <TimesheetBoard
        key={month}
        month={month}
        today={today}
        employees={employees}
        shifts={shifts}
        records={records}
        leaves={leaves.map(({ employeeId, day }) => ({ employeeId, day }))}
        workWeekdays={workWeekdays}
        shiftTemplates={shiftTemplates}
        canEditSchedule={can(ctx, 'hr_schedule')}
        canEditAttendance={can(ctx, 'hr_attendance')}
        canAddEmployees={can(ctx, 'hr')}
      />
    </div>
  )
}
