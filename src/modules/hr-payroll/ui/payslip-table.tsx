'use client'
import { MoonIcon as Moon } from '@phosphor-icons/react/ssr'
import type { EmployeePayroll } from '../domain/payroll'
import { buildPayslip, type PayslipMode } from './payslip-model'
import { signedMoney } from './payroll-row-detail'

/** Phiếu lương dạng bảng như Lark Base: ô có viền, hàng tiêu đề mục, cột số tiền căn phải. */
export function PayslipTable({ employee, mode = 'full' }: { employee: EmployeePayroll; mode?: PayslipMode }) {
  const { sections, reimbursement, leave, warnings, gross, salaryPayable } = buildPayslip(employee, mode)
  const cell = 'border border-border px-3 py-2 align-top'
  const compact = mode === 'summary'
  // Số ô nằm trước cột số tiền.
  const span = compact ? 1 : 4
  return (
    <div className="space-y-3">
      {warnings.length > 0 && (
        <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm">
          Chưa đủ dữ liệu tính lương: {warnings.join('; ')}
        </p>
      )}
      {leave.length > 0 && (
        <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
          <p className="font-medium">Ngày nghỉ</p>
          {leave.map((line) => (
            <p key={line} className="text-muted-foreground">
              {line}
            </p>
          ))}
        </div>
      )}
      <div className="overflow-x-auto rounded-md">
        <table data-payslip className={`w-full border-collapse text-sm ${compact ? '' : 'min-w-[46rem]'}`}>
          <thead>
            <tr className="bg-muted/60 text-left text-muted-foreground">
              <th className={`${cell} ${compact ? '' : 'w-[30%]'} font-medium`}>Khoản mục</th>
              {!compact && (
                <>
                  <th className={`${cell} font-medium`}>Giờ vào – ra / chi tiết</th>
                  <th className={`${cell} w-32 font-medium`}>Số giờ</th>
                  <th className={`${cell} w-32 text-right font-medium`}>Đơn giá (₫/giờ)</th>
                </>
              )}
              <th className={`${cell} w-36 text-right font-medium`}>Số tiền (₫)</th>
            </tr>
          </thead>
          <tbody>
            {sections.length === 0 && (
              <tr>
                <td colSpan={span + 1} className={`${cell} text-muted-foreground`}>
                  Không có khoản nào trong kỳ.
                </td>
              </tr>
            )}
            {sections.map((section) => (
              <SectionRows key={section.key} section={section} cell={cell} compact={compact} />
            ))}
            {(!compact || gross !== salaryPayable) && (
              <tr className="bg-muted/40 font-semibold">
                <td colSpan={span} className={cell}>
                  Tổng lương
                </td>
                <td className={`${cell} text-right tabular-nums`}>{signedMoney(gross)}</td>
              </tr>
            )}
            <tr className="bg-primary/10 font-semibold">
              <td colSpan={span} className={cell}>
                Lương còn trả
              </td>
              <td className={`${cell} text-right tabular-nums`}>{signedMoney(salaryPayable)}</td>
            </tr>
            {reimbursement && (
              <>
                <SectionRows section={reimbursement} cell={cell} compact={compact} />
                <tr className="bg-primary/10 font-semibold">
                  <td colSpan={span} className={cell}>
                    Tổng thực chuyển (lương + hoàn chi hộ)
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>{signedMoney(employee.payable)}</td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SectionRows({
  section,
  cell,
  compact,
}: {
  section: ReturnType<typeof buildPayslip>['sections'][number]
  cell: string
  compact: boolean
}) {
  return (
    <>
      <tr
        className={`bg-muted/40 font-medium ${section.total === 0 && !section.rows.length ? 'text-muted-foreground' : ''}`}
      >
        <td colSpan={compact ? 1 : 4} className={cell}>
          {section.label}
          {section.notes.map((note) => (
            <span key={note} className="block text-xs font-normal text-muted-foreground">
              {note}
            </span>
          ))}
        </td>
        <td className={`${cell} text-right tabular-nums ${section.total === 0 ? 'text-muted-foreground' : ''}`}>
          {signedMoney(section.total)}
        </td>
      </tr>
      {section.rows.map((row, index) => (
        <tr key={index}>
          <td className={cell}>
            <span className="font-medium tabular-nums">{row.label}</span>
            {!!row.late && (
              <span className="ml-2 inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-amber-100 h-5.5 px-2 text-xs leading-none font-medium text-amber-900">
                Đi trễ {row.late} phút
              </span>
            )}
            {!!row.early && (
              <span className="ml-2 inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-rose-100 h-5.5 px-2 text-xs leading-none font-medium text-rose-900">
                Về sớm {row.early} phút
              </span>
            )}
            {!!row.holiday && (
              <span className="ml-2 inline-flex items-center whitespace-nowrap rounded-full border border-transparent bg-violet-100 h-5.5 px-2 text-xs leading-none font-medium text-violet-900">
                Ngày lễ {row.holiday}
              </span>
            )}
            {row.night && (
              <span className="ml-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-transparent bg-indigo-100 h-5.5 px-2 text-xs leading-none font-medium text-indigo-800">
                <Moon className="size-3" aria-hidden />
                Ca đêm
              </span>
            )}
            {compact && row.details && (
              <span className="block text-xs text-muted-foreground tabular-nums">{row.details}</span>
            )}
          </td>
          {compact ? null : row.range !== undefined ? (
            <>
              <td className={`${cell} tabular-nums text-muted-foreground`}>{row.range}</td>
              <td className={`${cell} tabular-nums text-muted-foreground`}>{row.duration}</td>
              <td className={`${cell} text-right tabular-nums text-muted-foreground`}>{row.rate}</td>
            </>
          ) : (
            <td colSpan={3} className={`${cell} tabular-nums text-muted-foreground`}>
              {row.details}
            </td>
          )}
          <td className={`${cell} text-right tabular-nums ${row.amount < 0 ? 'text-destructive' : ''}`}>
            {signedMoney(row.amount)}
          </td>
        </tr>
      ))}
    </>
  )
}
