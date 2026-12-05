import Link from 'next/link'
import { SimpleFilteredTable } from '@/components/list/simple-filtered-table'
import { PageHeader } from '@/components/list/page-header'
import { db } from '@/db/client'
import { addMonths, todayVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { getMyEmployeeId } from '@/modules/hr'
import { getMyPayroll } from '@/modules/hr-payroll'
import { getAccessContext } from '@/modules/platform'
import { PayrollRefresh } from './payroll-refresh'

export default async function MyPayrollPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await getAccessContext()
  const params = await searchParams
  const month = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : todayVN().slice(0, 7)
  const employeeId = await getMyEmployeeId(db, ctx)
  const payroll = employeeId ? await getMyPayroll(db, ctx, month) : null
  return (
    <div className="space-y-4">
      <PayrollRefresh />
      <PageHeader title="Lương của tôi" />
      {!employeeId ? (
        <p>Tài khoản chưa liên kết hồ sơ nhân sự. Vui lòng liên hệ quản lý.</p>
      ) : (
        <>
          <nav className="flex gap-4" aria-label="Chọn tháng">
            <Link href={`?month=${addMonths(`${month}-01`, -1).slice(0, 7)}`}>Tháng trước</Link>
            <strong>{month}</strong>
            <Link href={`?month=${addMonths(`${month}-01`, 1).slice(0, 7)}`}>Tháng sau</Link>
          </nav>
          {!payroll ? (
            <p className="text-sm text-muted-foreground">Chưa có bảng lương cho tháng này.</p>
          ) : (
            <section className="space-y-3 rounded-xl border p-4">
              <p className="font-semibold">Thực nhận: {formatVND(payroll.payable)} đ</p>
              <p className="text-sm text-muted-foreground">Tổng lương: {formatVND(payroll.gross)} đ</p>
              <SimpleFilteredTable
                columns={[
                  { id: 'description', label: 'Nội dung' },
                  { id: 'minutes', label: 'Thời lượng (phút)', type: 'number' },
                  { id: 'amount', label: 'Số tiền (đồng)', type: 'number' },
                ]}
                rows={payroll.lines.map((line, index) => ({
                  id: String(index),
                  values: {
                    description: line.kind === 'advance' ? 'Ứng lương' : line.description,
                    minutes: line.minutes ?? null,
                    amount: line.amount,
                  },
                }))}
              />
            </section>
          )}
        </>
      )}
    </div>
  )
}
