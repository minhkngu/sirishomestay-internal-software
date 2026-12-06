import { notFound } from 'next/navigation'
import { db } from '@/db/client'
import { parseMonthView } from '@/components/list/month-view'
import { can, canView } from '@/domain/access'
import { listEmployeeOptions } from '@/modules/hr'
import { listAdjustments, toEditableAdjustment } from '@/modules/hr-payroll'
import { ViolationList } from '@/modules/hr-payroll/ui'
import { getAccessContext } from '@/modules/platform'

export default async function ViolationsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const ctx = await getAccessContext()
  if (!canView(ctx, 'hr_payroll')) notFound()
  const params = await searchParams
  const { month, year, collapsed } = parseMonthView(params)
  const [employees, { rules, adjustments }] = await Promise.all([
    listEmployeeOptions(db, ctx, 'hr_payroll'),
    listAdjustments(db, ctx),
  ])
  const rows = (collapsed ? [] : adjustments)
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
      employees={employees}
      rules={rules}
      canEdit={can(ctx, 'hr_payroll')}
    />
  )
}
