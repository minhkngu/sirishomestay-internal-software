import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { parseMonthView } from '@/components/list/month-view'
import { can, canView } from '@/domain/access'
import { listEmployeeOptions } from '@/modules/hr'
import { listAttendanceMonth } from '@/modules/hr-attendance'
import { OvertimeList } from '@/modules/hr-attendance/ui'
import { getAccessContext } from '@/modules/platform'

export default async function OvertimePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_attendance')) notFound()
  const params = await searchParams
  const { month, year, collapsed } = parseMonthView(params)
  const [employees, records] = await Promise.all([
    listEmployeeOptions(db, ctx, 'hr_attendance'),
    collapsed ? [] : listAttendanceMonth(db, ctx, month),
  ])
  return (
    <OvertimeList
      key={month}
      month={month}
      year={year}
      collapsed={collapsed}
      records={records.filter((item) => item.kind === 'overtime' && item.day.startsWith(month)).reverse()}
      employees={employees}
      canEdit={can(ctx, 'hr_attendance')}
    />
  )
}
