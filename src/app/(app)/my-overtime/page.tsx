import { db } from '@/db/client'
import { parseMonthView } from '@/components/list/month-view'
import { PageHeader } from '@/components/list/page-header'
import { getMyEmployee } from '@/modules/hr'
import { listMyAttendanceRecords } from '@/modules/hr-attendance'
import { OvertimeList } from '@/modules/hr-attendance/ui'
import { getAccessContext } from '@/modules/platform'

export default async function MyOvertimePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const ctx = await getAccessContext()
  const params = await searchParams
  const { month, year, collapsed } = parseMonthView(params)
  const employee = await getMyEmployee(db, ctx)
  if (!employee)
    return (
      <div className="space-y-4">
        <PageHeader title="Tăng ca" />
        <p>Tài khoản chưa liên kết hồ sơ nhân sự. Vui lòng liên hệ quản lý.</p>
      </div>
    )
  const records = collapsed ? [] : await listMyAttendanceRecords(db, ctx, month)
  return (
    <OvertimeList
      key={month}
      month={month}
      year={year}
      collapsed={collapsed}
      records={records.filter((item) => item.kind === 'overtime' && item.day.startsWith(month)).reverse()}
      employees={[employee]}
      canEdit={false}
      basePath="/my-overtime"
    />
  )
}
