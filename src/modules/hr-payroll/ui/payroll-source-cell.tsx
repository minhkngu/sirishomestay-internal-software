'use client'
import Link from 'next/link'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { payrollSource, payrollSourceHref, type PayrollSource } from '../domain/payroll-source'
import type { PayrollLine } from '../domain/payroll'
import { signedMoney } from './payroll-row-detail'
import { payrollLineLabel } from './payroll-line-label'

const SOURCE_LABELS: Record<PayrollSource, string> = {
  employee: 'Hồ sơ và mức lương',
  timesheet: 'Lịch & chấm công',
  overtime: 'Tăng ca',
  leaves: 'Ngày nghỉ',
  violations: 'Vi phạm',
  advances: 'Ứng lương',
}

/** Giờ làm và đơn giá giờ đã dùng cho một khoản; dòng không tính theo giờ thì để trống. */
function workDetail({ kind, minutes, hourlyRate, hourlyRateApproximate }: PayrollLine): string {
  // Tăng ca luôn phải có đủ hai phần, thiếu thì nói rõ.
  const overtime = kind === 'overtime'
  const duration =
    minutes != null
      ? [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} giờ`, minutes % 60 && `${minutes % 60} phút`]
          .filter(Boolean)
          .join(' ') || '0 giờ'
      : overtime && 'Chưa có thời lượng'
  const rate =
    hourlyRate != null
      ? `${hourlyRateApproximate ? '≈ ' : ''}${Number(hourlyRate).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ₫/giờ`
      : overtime && 'Chưa có đơn giá'
  // Số tiền ngày lễ đã nhân hệ số nên không bằng giờ × đơn giá.
  return [duration, rate, kind === 'holiday' && rate && 'có hệ số ngày lễ'].filter(Boolean).join(' · ')
}

/** Ô số tiền của bảng lương: rê chuột (hoặc chạm) thấy từng khoản và liên kết sang trang sửa dữ liệu gốc. */
export function PayrollSourceCell({
  title,
  text,
  lines,
  employeeId,
  month,
  advances,
  allowed,
}: {
  title: string
  text: string
  lines: PayrollLine[]
  employeeId: string
  month: string
  advances: { id: string; paidOn: string }[]
  /** Trang người xem được mở. */
  allowed: Record<PayrollSource, boolean>
}) {
  if (lines.length === 0) return text
  // Mỗi trang nguồn chỉ liên kết một lần; khoản ứng của nhiều tháng thì ghi thêm tháng.
  const links = new Map<string, { source: PayrollSource; month: string }>()
  for (const line of lines) {
    const source = payrollSource(line.kind)
    if (!source || !allowed[source]) continue
    // Khoản ứng nằm ở tháng đã chi, có thể trước kỳ lương đang xem.
    const paidMonth =
      line.kind === 'advance' ? advances.find((a) => a.id === line.sourceId)?.paidOn.slice(0, 7) : undefined
    const target = paidMonth ?? month
    links.set(payrollSourceHref(source, employeeId, target), { source, month: target })
  }
  const sources = [...links.values()].map((link) => link.source)
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        aria-label={`${title}: ${text}`}
        className="cursor-pointer tabular-nums underline decoration-dotted decoration-muted-foreground underline-offset-4"
      >
        {text}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-1.5 rounded-lg p-2 text-xs">
        <PopoverTitle className="sr-only">{title}</PopoverTitle>
        <ul className="max-h-72 space-y-1.5 overflow-y-auto">
          {lines.map((line, index) => (
            <li key={index} className="flex justify-between gap-3">
              <span>
                {payrollLineLabel(line)}
                {workDetail(line) && <span className="block text-muted-foreground">{workDetail(line)}</span>}
              </span>
              <span className="shrink-0 tabular-nums">{signedMoney(line.amount)}</span>
            </li>
          ))}
        </ul>
        {links.size > 0 && (
          <div className="flex flex-wrap gap-x-3 border-t pt-1.5">
            {[...links].map(([href, link]) => (
              <Link key={href} className="text-primary underline" href={href}>
                {SOURCE_LABELS[link.source]}
                {sources.filter((source) => source === link.source).length > 1 &&
                  ` ${link.month.slice(5)}/${link.month.slice(0, 4)}`}
              </Link>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
