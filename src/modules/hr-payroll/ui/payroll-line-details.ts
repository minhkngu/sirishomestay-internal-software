import { VN_TIME_ZONE } from '@/domain/dates'
import { DEFAULT_SOCIAL_INSURANCE_RATE } from '@/domain/hr-insurance'
import type { PayrollLine } from '../domain/payroll'

const number = (value: string | number) => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
const time = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value))
const date = (value: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))

const duration = (total: number) => {
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return (
    [hours ? `${number(hours)} giờ` : '', minutes ? `${number(minutes)} phút` : ''].filter(Boolean).join(' ') ||
    '0 phút'
  )
}

/** Gộp tăng ca trên phiếu lương: mỗi ngày một dòng, đơn giá chung chỉ ghi một lần. */
export function summarizeOvertime(lines: PayrollLine[]) {
  const days = new Map<string, { day: string; rate: string; minutes: number; amount: number }>()
  for (const line of lines) {
    const rate =
      line.hourlyRate != null
        ? `${line.hourlyRateApproximate ? '≈ ' : ''}${Math.round(Number(line.hourlyRate)).toLocaleString('vi-VN')} ₫/giờ`
        : ''
    const key = `${line.description}|${rate}`
    const day = days.get(key) ?? { day: line.description.replace(/^Tăng ca /, ''), rate, minutes: 0, amount: 0 }
    day.minutes += line.minutes ?? 0
    day.amount += line.amount
    days.set(key, day)
  }
  const rows = [...days.values()]
  const rates = new Set(rows.map((row) => row.rate))
  const sharedRate = rates.size === 1 ? [...rates][0] : ''
  const minutes = rows.reduce((sum, row) => sum + row.minutes, 0)
  return {
    duration: minutes ? duration(minutes) : '',
    note: sharedRate ? `Đơn giá ${sharedRate}` : '',
    rows: rows.map((row) => ({
      label: row.minutes ? `${row.day} · ${duration(row.minutes)}` : row.day,
      amount: row.amount,
      detail: sharedRate ? '' : row.rate,
    })),
  }
}

/** Gộp ca làm trên phiếu lương: mỗi ca một dòng "ngày · giờ vào–ra · số giờ", đơn giá chung chỉ ghi một lần. */
export function summarizeShifts(lines: PayrollLine[]) {
  const rows = lines.map((line) => {
    const day = line.description
      .replace(/^Ca /, '')
      .replace(/(\d{4})-(\d{2})-(\d{2})/, '$3/$2')
      .replace(/(\d{2}\/\d{2})\/\d{4}/, '$1')
      .replace('(giờ đêm)', '(đêm)')
    const hours = line.actualStart && line.actualEnd ? `${time(line.actualStart)}–${time(line.actualEnd)}` : ''
    return {
      label: [day, hours, line.minutes != null ? duration(line.minutes) : ''].filter(Boolean).join(' · '),
      amount: line.amount,
      rate: line.hourlyRate != null ? `${line.hourlyRateApproximate ? '≈ ' : ''}${number(line.hourlyRate)} ₫/giờ` : '',
    }
  })
  const rates = new Set(rows.map((row) => row.rate))
  const sharedRate = rates.size === 1 ? [...rates][0] : ''
  const minutes = lines.reduce((sum, line) => sum + (line.minutes ?? 0), 0)
  return {
    duration: minutes ? duration(minutes) : '',
    note: sharedRate ? `Đơn giá ${sharedRate}` : '',
    rows: rows.map(({ label, amount, rate }) => ({ label, amount, detail: sharedRate ? '' : rate })),
  }
}

/** Chi tiết chỉ ghi các thành phần có thật trong dòng lương, không suy diễn số liệu kỳ cũ. */
export function payrollLineDetails(line: PayrollLine, options?: { concise?: boolean }): string[] {
  const details: string[] = []
  if (line.actualStart && line.actualEnd) {
    const overnight = date(line.actualStart) !== date(line.actualEnd) ? ' (qua ngày)' : ''
    details.push(`Ca thực tế ${time(line.actualStart)}–${time(line.actualEnd)}${overnight}`)
  }
  if (line.minutes != null) {
    const rate =
      line.hourlyRate != null ? ` × ${line.hourlyRateApproximate ? '≈ ' : ''}${number(line.hourlyRate)} ₫/giờ` : ''
    const multiplier = line.multiplier && line.kind !== 'unused_leave' ? ` × hệ số ${number(line.multiplier)}` : ''
    const prefix = line.kind === 'no_notice_penalty' ? 'Ca dự kiến' : 'Giờ tính lương'
    details.push(
      `${options?.concise && line.kind === 'overtime' ? '' : `${prefix}: `}${duration(line.minutes)}${rate}${multiplier}`,
    )
  }
  if (
    line.calculationBasis &&
    line.calculationDivisor &&
    !(options?.concise && line.kind === 'overtime' && line.hourlyRate != null)
  ) {
    const days = line.kind === 'extra_leave' || line.kind === 'unused_leave' || line.kind === 'unpaid_leave'
    const unit = days ? 'ngày' : 'phút công chuẩn'
    const quantity =
      days && line.multiplier
        ? ` × ${number(line.multiplier)} ngày`
        : !days && line.minutes != null
          ? ` × ${number(line.minutes)} phút`
          : ''
    const multiplier = !days && line.multiplier ? ` × hệ số ${number(line.multiplier)}` : ''
    details.push(
      `${number(line.calculationBasis)} ₫ ÷ ${number(line.calculationDivisor)} ${unit}${quantity}${multiplier}`,
    )
  } else if (line.kind === 'social_insurance' && line.calculationBasis) {
    details.push(
      `Lương căn cứ ${number(line.calculationBasis)} ₫ × ${number(line.percent ?? DEFAULT_SOCIAL_INSURANCE_RATE)}%`,
    )
  }
  return details
}
