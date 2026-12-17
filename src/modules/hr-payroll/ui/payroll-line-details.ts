import { VN_TIME_ZONE } from '@/domain/dates'
import { DEFAULT_SOCIAL_INSURANCE_RATE } from '@/domain/hr-insurance'
import type { PayrollLine } from '../domain/payroll'
import { compactDays } from '../domain/payroll-missing'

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

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']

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

/**
 * Gộp ca làm trên phiếu lương: mỗi ca một dòng "ngày · giờ vào–ra · số giờ", đơn giá chung chỉ ghi một lần.
 * Ca qua đêm hoặc qua mốc giờ đêm được tính thành nhiều đoạn theo ngày, nhưng phiếu vẫn ghi một dòng cho cả ca.
 */
export function summarizeShifts(lines: PayrollLine[]) {
  const shortDay = (description: string) =>
    description
      .replace(/^Ca /, '')
      .replace(/(\d{4})-(\d{2})-(\d{2})/, '$3/$2')
      .replace(/(\d{2}\/\d{2})\/\d{4}/, '$1')
      .replace('(giờ đêm)', '(đêm)')
  // Các đoạn cùng một bản ghi chấm công thuộc cùng một ca; dòng không có mã nguồn đứng riêng.
  const shifts = new Map<string, PayrollLine[]>()
  lines.forEach((line, index) => {
    const key = line.sourceId ?? `dong-${index}`
    shifts.set(key, [...(shifts.get(key) ?? []), line])
  })
  const rows = [...shifts.values()].map((parts) => {
    const first = parts[0]
    const hours = first.actualStart && first.actualEnd ? `${time(first.actualStart)}–${time(first.actualEnd)}` : ''
    const minutes = parts.some((part) => part.minutes != null)
      ? parts.reduce((sum, part) => sum + (part.minutes ?? 0), 0)
      : null
    const split = parts.length > 1
    // Ca bị tách đoạn: ghi ngày bắt đầu ca, báo ca qua ngày và có giờ đêm thay vì liệt kê từng đoạn.
    const overnight =
      split && first.actualStart && first.actualEnd && date(first.actualStart) !== date(first.actualEnd)
        ? ' (qua ngày)'
        : ''
    const night = split && parts.some((part) => part.description.includes('(giờ đêm)')) ? ' (gồm giờ đêm)' : ''
    const day = split ? shortDay(first.description).replace(' (đêm)', '') : shortDay(first.description)
    const crossesDay = first.actualStart && first.actualEnd ? date(first.actualStart) !== date(first.actualEnd) : false
    const isNight = parts.some((part) => part.description.includes('(giờ đêm)')) || crossesDay
    const startDay = first.actualStart ? date(first.actualStart) : ''
    const weekday = startDay ? WEEKDAYS[new Date(`${startDay}T00:00:00Z`).getUTCDay()] : ''
    return {
      sortKey: first.actualStart ?? '',
      night: isNight,
      title: startDay ? `${weekday} ${startDay.slice(8)}/${startDay.slice(5, 7)}` : '',
      shiftRange: hours,
      late:
        first.actualStart && first.plannedStart
          ? Math.max(0, Math.round((Date.parse(first.actualStart) - Date.parse(first.plannedStart)) / 60000))
          : 0,
      early:
        first.actualEnd && first.plannedEnd
          ? Math.max(0, Math.round((Date.parse(first.plannedEnd) - Date.parse(first.actualEnd)) / 60000))
          : 0,
      shiftDuration: minutes != null ? duration(minutes) : '',
      label: [day, `${hours}${overnight}`.trim(), minutes != null ? `${duration(minutes)}${night}` : '']
        .filter(Boolean)
        .join(' · '),
      amount: parts.reduce((sum, part) => sum + part.amount, 0),
      holiday: first.kind === 'holiday' && first.multiplier ? `×${Number(first.multiplier)}` : '',
      shiftRate:
        first.hourlyRate != null ? `${first.hourlyRateApproximate ? '≈ ' : ''}${number(first.hourlyRate)}` : '',
      rate:
        first.hourlyRate != null ? `${first.hourlyRateApproximate ? '≈ ' : ''}${number(first.hourlyRate)} ₫/giờ` : '',
    }
  })
  const rates = new Set(rows.map((row) => row.rate))
  const sharedRate = rates.size === 1 ? [...rates][0] : ''
  const minutes = lines.reduce((sum, line) => sum + (line.minutes ?? 0), 0)
  return {
    duration: minutes ? duration(minutes) : '',
    note: sharedRate ? `Đơn giá ${sharedRate}` : '',
    rows: [...rows]
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .map(({ label, amount, rate, night, title, shiftRange, shiftDuration, shiftRate, holiday, late, early }) => ({
        label,
        amount,
        detail: sharedRate ? '' : rate,
        night,
        title,
        shiftRange,
        shiftDuration,
        shiftRate,
        holiday,
        late,
        early,
      })),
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

/** Ghi chú nhập từ nơi khác hay kèm đường dẫn dài; bản gửi nhân viên bỏ đi cho dễ đọc. */
export const withoutLinks = (text: string) =>
  text
    .replace(/\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Gộp vi phạm cùng nội dung thành một dòng: tổng số lần, các ngày và tổng tiền. */
export function summarizeViolations(lines: PayrollLine[]) {
  const groups = new Map<string, { times: number; days: Set<string>; amount: number }>()
  for (const line of lines) {
    const text = withoutLinks(line.description)
    const times = /×\s*(\d+)\s*lần/.exec(text)
    const name = text
      .replace(/\s*×\s*\d+\s*lần/, '')
      .replace(/\s*:\s*(?=\(|$)/, ' ')
      .trim()
    const group = groups.get(name) ?? { times: 0, days: new Set<string>(), amount: 0 }
    groups.set(name, group)
    group.times += times ? Number(times[1]) : 1
    group.amount += line.amount
    if (line.day) group.days.add(line.day)
  }
  return [...groups].map(([name, group]) => {
    const title = name.charAt(0).toUpperCase() + name.slice(1)
    return {
      label: group.times > 1 ? `${title} × ${group.times} lần` : title,
      details: compactDays([...group.days].sort()),
      amount: group.amount,
    }
  })
}
