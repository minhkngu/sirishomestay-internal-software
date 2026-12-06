import { db } from '@/db/client'
import { parseMonthView } from '@/components/list/month-view'
import { PageHeader } from '@/components/list/page-header'
import { getMyEmployee } from '@/modules/hr'
import { getMyAdjustments, toEditableAdjustment } from '@/modules/hr-payroll'
import { ViolationList } from '@/modules/hr-payroll/ui'
import { getAccessContext } from '@/modules/platform'

export default async function MyViolationsPage({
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
        <PageHeader title="Vi phạm" />
        <p>Tài khoản chưa liên kết hồ sơ nhân sự. Vui lòng liên hệ quản lý.</p>
      </div>
    )
  const rows = mine.adjustments
    .filter((item) => item.kind === 'violation' && item.day.startsWith(month))
    .map((item) => {
      const row = toEditableAdjustment(item)
      return {
        ...row,
        description: item.description,
        byRule: row.unit !== null,
        unit: row.unit ?? null,
        quantity: row.quantity ?? 1,
        ruleId: row.ruleId ?? null,
      }
    })
    .reverse()
  return (
    <ViolationList
      key={month}
      month={month}
      year={year}
      collapsed={collapsed}
      rows={rows}
      employees={[employee]}
      rules={[]}
      canEdit={false}
      basePath="/my-violations"
    />
  )
}
