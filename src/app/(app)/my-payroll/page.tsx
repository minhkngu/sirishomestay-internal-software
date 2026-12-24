import { PageHeader } from '@/components/list/page-header'
import { YearMonthAccordion } from '@/components/list/year-month-accordion'
import { db } from '@/db/client'
import { todayVN } from '@/domain/dates'
import { getMyEmployeeId } from '@/modules/hr'
import { getMyDisbursement, getMyPayroll } from '@/modules/hr-payroll'
import { MyPayslip } from '@/modules/hr-payroll/ui'
import { getAccessContext } from '@/modules/platform'
import { PayrollRefresh } from './payroll-refresh'

export default async function MyPayrollPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string }>
}) {
  const ctx = await getAccessContext()
  const params = await searchParams
  const validMonth = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : null
  // Có `?year=` mà không có tháng: đã thu gọn hết, chỉ giữ bộ lọc năm.
  const yearOnly = !validMonth && params.year && /^\d{4}$/.test(params.year) ? Number(params.year) : null
  const month = yearOnly ? null : (validMonth ?? todayVN().slice(0, 7))
  const employeeId = await getMyEmployeeId(db, ctx)
  const [payroll, disbursement] =
    employeeId && month
      ? await Promise.all([getMyPayroll(db, ctx, month), getMyDisbursement(db, ctx, month)])
      : [null, null]
  return (
    <div className="space-y-4">
      <PayrollRefresh />
      <PageHeader title="Lương của tôi" />
      {!employeeId ? (
        <p>Tài khoản chưa liên kết hồ sơ nhân sự. Vui lòng liên hệ quản lý.</p>
      ) : (
        <YearMonthAccordion basePath="/my-payroll" month={month} year={yearOnly ?? undefined}>
          {month &&
            (payroll ? (
              <MyPayslip employee={payroll.employee} month={month} disbursement={disbursement} />
            ) : (
              <p className="text-sm text-muted-foreground">Chưa có bảng lương cho tháng này.</p>
            ))}
        </YearMonthAccordion>
      )}
    </div>
  )
}
