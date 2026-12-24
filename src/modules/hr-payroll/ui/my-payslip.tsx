'use client'
import Link from 'next/link'
import { formatDateVN, VN_TIME_ZONE } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import type { EmployeePayroll } from '../domain/payroll'
import { signedMoney } from './payroll-row-detail'
import { PayslipTable } from './payslip-table'

type Disbursement = {
  paidAmount: number
  retainedAmount: number
  payments: { id: string; at: string; amount: number }[]
}

/** Trang gốc của các khoản trên phiếu lương, mở đúng tháng đang xem. */
const SOURCES = [
  ['/my-schedule', 'Chấm công'],
  ['/my-leaves', 'Ngày nghỉ'],
  ['/my-overtime', 'Tăng ca'],
  ['/my-violations', 'Vi phạm'],
  ['/my-advances', 'Ứng lương'],
] as const

/** Phiếu lương của chính nhân viên: hiện thẳng bảng lương đầy đủ trên trang, chỉ xem. */
export function MyPayslip({
  employee,
  month,
  disbursement,
}: {
  employee: EmployeePayroll
  month: string
  disbursement: Disbursement | null
}) {
  const terms = [...new Set(employee.lines.flatMap((line) => line.effectiveDate ?? []))].sort()
  const paid = disbursement?.paidAmount ?? 0
  const retained = disbursement?.retainedAmount ?? 0
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-border/80 bg-card p-4">
        <p className="text-sm text-muted-foreground">
          Thực nhận tháng {month.slice(5)}/{month.slice(0, 4)}
        </p>
        <p className="text-2xl font-semibold tabular-nums">{signedMoney(employee.payable)} ₫</p>
        <p className="text-sm text-muted-foreground tabular-nums">Tổng lương {signedMoney(employee.gross)} ₫</p>
        {terms.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Điều khoản lương hiệu lực từ {terms.map((day) => formatDateVN(day)).join(', ')}
          </p>
        )}
      </div>
      <div className="rounded-2xl border border-border/80 bg-card p-4 text-sm">
        <p className="font-medium">Thực trả</p>
        {disbursement ? (
          <>
            <ul className="mt-1 space-y-1 text-muted-foreground tabular-nums">
              {disbursement.payments.map((payment) => (
                <li key={payment.id}>
                  {new Date(payment.at).toLocaleDateString('vi-VN', { timeZone: VN_TIME_ZONE })} ·{' '}
                  {payment.amount < 0 ? 'Điều chỉnh giảm' : 'Đã trả'} {formatVND(Math.abs(payment.amount))} ₫
                </li>
              ))}
            </ul>
            <p className="mt-2 tabular-nums">
              Đã trả {formatVND(paid)} ₫ · Chưa trả {signedMoney(employee.payable - paid)} ₫
              {retained > 0 && ` (trong đó giữ lại ${formatVND(retained)} ₫)`}
            </p>
          </>
        ) : (
          <p className="text-muted-foreground">Chưa ghi nhận lần trả nào cho kỳ này.</p>
        )}
      </div>
      {/* Điện thoại: bỏ khung ngoài để bảng lương không bị lồng ba lớp thẻ. */}
      <div className="md:rounded-2xl md:border md:border-border/80 md:bg-card md:p-4">
        <PayslipTable employee={employee} />
      </div>
      <nav aria-label="Dữ liệu gốc của phiếu lương" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {SOURCES.map(([href, label]) => (
          <Link
            prefetch={false}
            key={href}
            href={`${href}?month=${month}`}
            className="text-primary underline underline-offset-4"
          >
            {label}
          </Link>
        ))}
      </nav>
    </section>
  )
}
