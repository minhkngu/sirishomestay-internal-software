'use client'
import type { EmployeePayroll } from '../domain/payroll'
import { signedMoney } from './payroll-row-detail'
import { PayslipTable } from './payslip-table'

/** Phiếu lương của chính nhân viên: hiện thẳng bảng lương đầy đủ trên trang, chỉ xem. */
export function MyPayslip({ employee, month }: { employee: EmployeePayroll; month: string }) {
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-border/80 bg-card p-4">
        <p className="text-sm text-muted-foreground">
          Thực nhận tháng {month.slice(5)}/{month.slice(0, 4)}
        </p>
        <p className="text-2xl font-semibold tabular-nums">{signedMoney(employee.payable)} ₫</p>
        <p className="text-sm text-muted-foreground tabular-nums">Tổng lương {signedMoney(employee.gross)} ₫</p>
      </div>
      <div className="rounded-2xl border border-border/80 bg-card p-4">
        <PayslipTable employee={employee} />
      </div>
    </section>
  )
}
