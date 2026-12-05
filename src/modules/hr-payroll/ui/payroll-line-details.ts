import type { PayrollLine } from '../domain/payroll'

const number = (value: string | number) => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
const time = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(value))
const date = (value: string) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(value))

/** Chi tiết chỉ ghi các thành phần có thật trong dòng lương, không suy diễn số liệu kỳ cũ. */
export function payrollLineDetails(line: PayrollLine, options?: { concise?: boolean }): string[] {
  const details: string[] = []
  if (line.actualStart && line.actualEnd) {
    const overnight = date(line.actualStart) !== date(line.actualEnd) ? ' (qua ngày)' : ''
    details.push(`Ca thực tế ${time(line.actualStart)}–${time(line.actualEnd)}${overnight}`)
  }
  if (line.minutes != null) {
    const wholeHours = Math.floor(line.minutes / 60)
    const minutes = line.minutes % 60
    const duration = [wholeHours ? `${number(wholeHours)} giờ` : '', minutes ? `${number(minutes)} phút` : ''].filter(Boolean).join(' ') || '0 phút'
    const rate = line.hourlyRate != null ? ` × ${line.hourlyRateApproximate ? '≈ ' : ''}${number(line.hourlyRate)} ₫/giờ` : ''
    const multiplier = line.multiplier && line.kind !== 'unused_leave' ? ` × hệ số ${number(line.multiplier)}` : ''
    const prefix = line.kind === 'no_notice_penalty' ? 'Ca dự kiến' : 'Giờ tính lương'
    details.push(`${options?.concise && line.kind === 'overtime' ? '' : `${prefix}: `}${duration}${rate}${multiplier}`)
  }
  if (line.calculationBasis && line.calculationDivisor && !(options?.concise && line.kind === 'overtime' && line.hourlyRate != null)) {
    const days = line.kind === 'extra_leave' || line.kind === 'unused_leave' || line.kind === 'unpaid_leave'
    const unit = days ? 'ngày công chuẩn' : 'phút công chuẩn'
    const quantity = days && line.multiplier ? ` × ${number(line.multiplier)} ngày` : !days && line.minutes != null ? ` × ${number(line.minutes)} phút` : ''
    const multiplier = !days && line.multiplier ? ` × hệ số ${number(line.multiplier)}` : ''
    details.push(`${number(line.calculationBasis)} ₫ ÷ ${number(line.calculationDivisor)} ${unit}${quantity}${multiplier}`)
  } else if (line.kind === 'social_insurance' && line.calculationBasis) {
    details.push(`Lương căn cứ ${number(line.calculationBasis)} ₫ × 8%`)
  }
  return details
}
