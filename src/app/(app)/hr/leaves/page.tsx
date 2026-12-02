import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listEmployeeOptions } from '@/modules/hr'
import { listAttendanceMonth } from '@/modules/hr-attendance'
import { LeaveList } from '@/modules/hr-attendance/ui'
import { getAccessContext } from '@/modules/platform'

export default async function LeavesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_attendance')) notFound()
  const params = await searchParams
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : todayVN().slice(0, 7)
  const [employees, records] = await Promise.all([
    listEmployeeOptions(db, ctx, 'hr_attendance'),
    listAttendanceMonth(db, ctx, month),
  ])
  const housekeepers = employees.filter((employee) => employee.group === 'housekeeping')
  const ids = new Set(housekeepers.map((employee) => employee.id))
  return (
    <LeaveList
      key={month}
      month={month}
      records={records.filter(
        (item) =>
          (item.kind === 'unpaid_leave' || item.kind === 'paid_leave') &&
          item.day.startsWith(month) &&
          ids.has(item.employeeId),
      )}
      employees={housekeepers}
      canEdit={can(ctx, 'hr_attendance')}
    />
  )
}
