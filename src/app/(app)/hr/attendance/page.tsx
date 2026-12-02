import { notFound } from 'next/navigation'
import Link from 'next/link'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { addMonths, todayVN } from '@/domain/dates'
import { listEmployeeOptions } from '@/modules/hr'
import { listAttendanceMonth } from '@/modules/hr-attendance'
import { listAttendanceMonthShifts } from '@/modules/hr-schedule'
import { AttendanceList } from '@/modules/hr-attendance/ui'
import { getAccessContext } from '@/modules/platform'

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_attendance')) notFound()
  const params = await searchParams
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : todayVN().slice(0, 7)
  const [employees, records, shifts] = await Promise.all([
    listEmployeeOptions(db, ctx, 'hr_attendance'),
    listAttendanceMonth(db, ctx, month),
    listAttendanceMonthShifts(db, ctx, month),
  ])
  return (
    <div className="space-y-4">
      <PageHeader title="Chấm công" />
      <div className="flex gap-4">
        <Link href={`?month=${addMonths(`${month}-01`, -1).slice(0, 7)}`}>Tháng trước</Link>
        <strong>{month}</strong>
        <Link href={`?month=${addMonths(`${month}-01`, 1).slice(0, 7)}`}>Tháng sau</Link>
      </div>
      <AttendanceList
        key={month}
        month={month}
        employees={employees}
        records={records}
        shifts={shifts.filter(
          (shift) => employees.find((employee) => employee.id === shift.employeeId)?.group !== 'housekeeping',
        )}
        canEdit={can(ctx, 'hr_attendance')}
      />
    </div>
  )
}
