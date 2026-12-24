import { db } from '@/db/client'
import { parseMonthView } from '@/components/list/month-view'
import { PageHeader } from '@/components/list/page-header'
import { getMyEmployee } from '@/modules/hr'
import { getMyAdjustments } from '@/modules/hr-payroll'
import { AdvanceList } from '@/modules/hr-payroll/ui'
import { getAccessContext } from '@/modules/platform'

export default async function MyAdvancesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const ctx = await getAccessContext()
  const params = await searchParams
  const { month, year, collapsed } = parseMonthView(params)
  const [employee, mine] = await Promise.all([getMyEmployee(db, ctx), getMyAdjustments(db, ctx)])
  if (!employee)
    return (
      <div className="space-y-4">
        <PageHeader title="Ứng lương" />
        <p>Tài khoản chưa liên kết hồ sơ nhân sự. Vui lòng liên hệ quản lý.</p>
      </div>
    )
  const rows = mine.advances
    .filter((advance) => advance.paidOn.startsWith(month))
    .reverse()
    .map(({ id, employeeId, paidOn, amount, method, status, reason, rejectReason }) => ({
      id,
      employeeId,
      paidOn,
      method,
      status,
      reason,
      rejectReason,
      amount: Number(amount),
      receipts: [],
    }))
  return (
    <AdvanceList
      key={month}
      month={month}
      year={year}
      collapsed={collapsed}
      rows={rows}
      employees={[employee]}
      canEdit={false}
      canRequest
      basePath="/my-advances"
    />
  )
}
