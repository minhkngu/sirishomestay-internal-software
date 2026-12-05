import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { can, canView } from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { listEmployeeOptions } from '@/modules/hr'
import { listAttendanceMonth } from '@/modules/hr-attendance'
import { OvertimeList } from '@/modules/hr-attendance/ui'
import { getAccessContext } from '@/modules/platform'

export default async function OvertimePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_attendance')) notFound()
  const params = await searchParams
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : todayVN().slice(0, 7)
  const [employees, records] = await Promise.all([
    listEmployeeOptions(db, ctx, 'hr_attendance'),
    listAttendanceMonth(db, ctx, month),
  ])
  return (
    <OvertimeList
      key={month}
      month={month}
      records={records.filter((item) => item.kind === 'overtime' && item.day.startsWith(month)).reverse()}
      employees={employees}
      canEdit={can(ctx, 'hr_attendance')}
    />
  )
}
