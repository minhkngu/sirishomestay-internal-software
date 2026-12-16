import { addDays, daysInMonth } from '@/domain/dates'
import { dayBounds } from '@/domain/hr-schedule'
import { DEFAULT_SOCIAL_INSURANCE_RATE } from '@/domain/hr-insurance'
import { getPaidSegments, roundAbsentMinutes } from '@/domain/hr-attendance'

type Terms = {
  employeeId: string
  effectiveDate: string
  hourlyRate: string | null
  shiftHourlyRates?: Record<string, string>
  monthlySalary: string | null
  overtimeRate: string | null
  fixedAllowance: string | null
  socialInsurance?: string | null
  insuranceSalary?: string | null
  /** Tỷ lệ BHXH (%); kỳ chốt cũ không có thì là mặc định. */
  socialInsuranceRate?: string | null
  fixedAllowances?: { name: string; amount: string }[]
  allowanceNote?: string
  weeklySchedule: Record<
    string,
    { start: string; end: string; breakMinutes: number; breakStart?: string } | null
  > | null
  /** Có giá trị: buồng phòng được nghỉ số ngày này mỗi tháng, ngày nào cũng được. */
  monthlyDaysOff?: number | null
}
type Employee = { id: string; fullName: string; group: string; startDate: string; endDate: string | null }
type Shift = {
  id: string
  employeeId: string
  startsAt: Date | string
  endsAt: Date | string
  deletedAt: Date | string | null
  templateId?: string | null
}
type Attendance = {
  id: string
  employeeId: string
  shiftId: string | null
  day: string
  kind: string
  noNotice?: boolean
  plannedStart: Date | string | null
  plannedEnd: Date | string | null
  actualStart: Date | string | null
  actualEnd: Date | string | null
  unpaidBreaks: { start: string; end: string }[]
  plannedBreaks?: { start: string; end: string }[]
  paidMinutes?: number | null
}
type ShiftWindow = { id: string; startTime: string; endTime: string }
type Adjustment = {
  id: string
  employeeId: string
  day: string
  kind: 'allowance' | 'violation' | 'bonus'
  ruleAmountSnapshot?: string | null
  amount: string
  description: string
}
type Advance = { id: string; employeeId: string; paidOn: string; startMonth: string; remaining: string }
export type PayrollInput = {
  month: string
  employees: Employee[]
  terms: Terms[]
  shifts: Shift[]
  /** Khung giờ các ca mẫu, để tính giờ làm thêm theo giá của ca trùng giờ. */
  shiftTemplates?: ShiftWindow[]
  attendance: Attendance[]
  holidays: { day: string; multiplier: string }[]
  adjustments: Adjustment[]
  advances: Advance[]
}
export type PayrollLine = {
  kind: string
  amount: number
  description: string
  sourceId?: string
  effectiveDate?: string
  /** Ngày đã đưa khoản ứng; kỳ chốt cũ không có. */
  paidOn?: string
  minutes?: number
  /** Ngày ghi khoản (vi phạm, thưởng, điều chỉnh), bổ sung từ bằng chứng khi hiển thị. */
  day?: string
  /** Giờ vào/ra thực tế được bổ sung từ bằng chứng chấm công khi hiển thị. */
  actualStart?: string
  actualEnd?: string
  /** Giờ ca dự kiến, để phiếu lương ghi đi trễ, về sớm. */
  plannedStart?: string
  plannedEnd?: string
  /** Đơn giá thực tế đã dùng để tính từng dòng tăng ca, lưu cùng kỳ chốt. */
  hourlyRate?: string
  hourlyRateApproximate?: boolean
  multiplier?: string
  /** Tỷ lệ % của khoản tính theo lương căn cứ. */
  percent?: string
  calculationBasis?: string
  calculationDivisor?: number
}
export type EmployeePayroll = {
  employeeId: string
  fullName: string
  lines: PayrollLine[]
  gross: number
  payable: number
  advanceRecoveries: { advanceId: string; amount: number }[]
  missing: string[]
  leaveSummary?: { allowance: number | null; actualDays: number; countedDays: number }
  /** Buồng phòng: ngày lễ có ghi nghỉ nên không hưởng hệ số. */
  holidayLeaveDays?: string[]
}
export type PayrollDraft = {
  evidence?: Omit<PayrollInput, 'employees'>
  month: string
  employees: EmployeePayroll[]
  missing: string[]
  total: number
}

type Fraction = { n: bigint; d: bigint }
function decimal(value: string | number): Fraction {
  const text = String(value),
    [whole, fraction = ''] = text.split('.')
  return { n: BigInt(whole + fraction), d: BigInt(10) ** BigInt(fraction.length) }
}
function amount(rate: string, minutes: number, multiplier = '1'): number {
  const a = decimal(rate),
    b = decimal(multiplier),
    m = decimal(minutes)
  return rounded({ n: a.n * b.n * m.n, d: a.d * b.d * m.d * BigInt(60) })
}
function rounded(value: Fraction): number {
  const sign = value.n < BigInt(0) ? -BigInt(1) : BigInt(1)
  const n = value.n * sign
  const result = Number(sign * ((n * BigInt(2) + value.d) / (BigInt(2) * value.d)))
  if (!Number.isSafeInteger(result)) throw new RangeError('Số tiền tính được vượt giới hạn an toàn')
  return result
}
/** Phân bổ tiền lẻ theo phần dư lớn nhất để từng khoản không âm và tổng khớp. */
function allocateAllowances(parts: [string, Fraction][], divisor: number, total: number) {
  const rows = parts.map(([name, value], index) => {
    const denominator = value.d * BigInt(divisor)
    return { name, index, amount: Number(value.n / denominator), remainder: value.n % denominator, denominator }
  })
  let remaining = total - rows.reduce((sum, row) => sum + row.amount, 0)
  const ranked = [...rows].sort((a, b) => {
    const difference = a.remainder * b.denominator - b.remainder * a.denominator
    return difference > BigInt(0) ? -1 : difference < BigInt(0) ? 1 : a.index - b.index
  })
  for (const row of ranked) {
    if (remaining <= 0) break
    row.amount += 1
    remaining -= 1
  }
  if (remaining !== 0) throw new Error('Dữ liệu phụ cấp không khớp tổng')
  return rows.map(({ name, amount }) => ({ kind: 'fixed_allowance', amount, description: name }))
}
function prorate(value: string, numerator: number, denominator: number): number {
  const v = decimal(value)
  return rounded({ n: v.n * BigInt(numerator), d: v.d * BigInt(denominator) })
}
const sumMoney = (values: number[]) =>
  values.reduce((total, value) => {
    const sum = total + value
    if (!Number.isSafeInteger(sum)) throw new RangeError('Tổng tiền vượt giới hạn an toàn')
    return sum
  }, 0)
const iso = (v: Date | string) => new Date(v).toISOString()
const minuteOfDay = (time: string) => {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

/**
 * Cắt một đoạn làm thêm theo khung ca: mỗi phần lấy giá của ca trùng giờ (hai ca cùng phủ thì ca vào sau),
 * ngoài mọi khung thì lấy đơn giá mặc định, không có mặc định thì lấy ca vừa kết thúc gần nhất theo giờ vào.
 */
function splitByShiftRate(
  segment: { start: string; day: string; minutes: number },
  term: Terms,
  templates: ShiftWindow[],
): { minutes: number; rate: string | null }[] {
  const windows = templates.flatMap((template) => {
    const rate = term.shiftHourlyRates?.[template.id]
    if (!rate) return []
    const start = minuteOfDay(template.startTime)
    const length = (minuteOfDay(template.endTime) - start + 1440) % 1440 || 1440
    return [{ start, length, rate }]
  })
  const from = (new Date(segment.start).getTime() - dayBounds(segment.day)[0].getTime()) / 60000
  const to = from + segment.minutes
  const edges = windows.flatMap((w) => [w.start, (w.start + w.length) % 1440]).filter((e) => e > from && e < to)
  const points = [...new Set([from, ...edges, to])].sort((a, b) => a - b)
  const pieces: { minutes: number; rate: string | null }[] = []
  for (let i = 0; i + 1 < points.length; i++) {
    const at = points[i]
    const since = (w: (typeof windows)[number]) => (at - w.start + 1440) % 1440
    const latest = [...windows].sort((a, b) => since(a) - since(b))
    const found = latest.find((w) => since(w) < w.length)?.rate ?? term.hourlyRate ?? latest[0]?.rate ?? null
    // Bằng giá mặc định thì giữ đúng chuỗi mặc định để gộp được với phần ngoài khung.
    const rate = found && term.hourlyRate && Number(found) === Number(term.hourlyRate) ? term.hourlyRate : found
    const minutes = points[i + 1] - at
    const previous = pieces.at(-1)
    if (previous && previous.rate === rate) previous.minutes += minutes
    else pieces.push({ minutes, rate })
  }
  return pieces
}

const termsFor = (terms: Terms[], employeeId: string, day: string) =>
  terms
    .filter((t) => t.employeeId === employeeId && t.effectiveDate <= day)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0]
const weekday = (day: string) => String(new Date(`${day}T00:00:00Z`).getUTCDay())
const scheduled = (term: Terms | undefined, day: string) => term?.weeklySchedule?.[weekday(day)] ?? null
const monthDays = (month: string) => Array.from({ length: daysInMonth(month) }, (_, i) => addDays(`${month}-01`, i))
type Interval = [number, number]
function mergeIntervals(intervals: Interval[]): Interval[] {
  const merged: Interval[] = []
  for (const [start, end] of intervals.filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1]
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else merged.push([start, end])
  }
  return merged
}
function subtractIntervals(intervals: Interval[], exclusions: Interval[]): Interval[] {
  let result = intervals
  for (const [cutStart, cutEnd] of exclusions)
    result = result.flatMap(([start, end]) => {
      if (cutEnd <= start || cutStart >= end) return [[start, end] as Interval]
      return [
        [start, Math.min(end, cutStart)],
        [Math.max(start, cutEnd), end],
      ].filter(([a, b]) => b > a) as Interval[]
    })
  return result
}

/** Hàm thuần: tất cả dữ liệu tính và số dư ứng đều do service cung cấp. */
export function calculateMonthlyPayroll(input: PayrollInput): PayrollDraft {
  const days = monthDays(input.month),
    [periodStart] = dayBounds(days[0]),
    [, periodEnd] = dayBounds(days[days.length - 1])
  const result: EmployeePayroll[] = []
  for (const employee of input.employees) {
    const lines: PayrollLine[] = [],
      missing: string[] = []
    const activeDays = days.filter((day) => day >= employee.startDate && (!employee.endDate || day <= employee.endDate))
    const attendance = input.attendance.filter((a) => a.employeeId === employee.id)
    let leaveSummary: EmployeePayroll['leaveSummary']
    const holidayLeaveDays: string[] = []
    if (employee.group === 'housekeeping') {
      const versions = input.terms
        .filter((v) => v.employeeId === employee.id)
        .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
      // Ngày trước khi vào làm dùng lịch đầu tiên để xác định mẫu số cả tháng.
      const termForDay = (day: string) =>
        termsFor(versions, employee.id, day) ?? (day < employee.startDate ? versions[0] : undefined)
      const standardDays = days.filter((day) => scheduled(termForDay(day), day))
      // Chưa có mức lương nào thì chưa tính: không báo thiếu lịch hay thiếu lương từng ngày.
      if (versions.length && activeDays.length && standardDays.length === 0)
        missing.push('Thiếu lịch chuẩn hoặc mẫu số công chuẩn bằng 0')
      // Mức đang áp dụng ở ngày làm cuối tháng quyết định cách tính của cả tháng.
      const lastTerm = activeDays.length ? termForDay(activeDays[activeDays.length - 1]) : undefined
      const daysOff = lastTerm?.monthlyDaysOff ?? null
      const actualLeaves = activeDays.flatMap((day) => {
        const leave = attendance.find(
          (item) => item.day === day && (item.kind === 'unpaid_leave' || item.kind === 'paid_leave'),
        )
        return leave ? [leave] : []
      })
      if (activeDays.length)
        leaveSummary = {
          allowance: daysOff === null ? null : Math.round((daysOff * activeDays.length) / days.length),
          actualDays: actualLeaves.length,
          countedDays: actualLeaves.reduce((sum, leave) => sum + (leave.noNotice ? 2 : 1), 0),
        }
      /**
       * Mẫu số chia lương ra một ngày: đúng số ngày của tháng.
       * Mức cũ không có số ngày nghỉ thì chia theo số ngày làm trong lịch tuần.
       */
      const dayDivisor = daysOff === null ? standardDays.length : days.length
      const leaves: { day: string; term: Terms }[] = []
      let base: Fraction = { n: BigInt(0), d: BigInt(1) },
        fixed: Fraction = { n: BigInt(0), d: BigInt(1) }
      const add = (sum: Fraction, value: string): Fraction => {
        const x = decimal(value)
        return { n: sum.n * x.d + x.n * sum.d, d: sum.d * x.d }
      }
      const allowanceParts = new Map<string, Fraction>()
      for (const day of activeDays) {
        const term = termForDay(day),
          schedule = scheduled(term, day)
        if (!term) {
          if (versions.length) missing.push(`Thiếu mức lương ngày ${day}`)
          continue
        }
        if (!standardDays.length) continue
        if (!term.monthlySalary) {
          missing.push(`Thiếu lương tháng ngày ${day}`)
          continue
        }
        // Theo số ngày nghỉ mỗi tháng thì mọi ngày nghỉ như nhau, kể cả bản ghi nghỉ có lương cũ.
        const leave = attendance.find(
          (a) => a.day === day && (a.kind === 'unpaid_leave' || (daysOff !== null && a.kind === 'paid_leave')),
        )
        // Nghỉ không báo trước tính là hai ngày nghỉ.
        const leaveCount = leave?.noNotice ? 2 : 1
        if (leave && daysOff !== null) for (let i = 0; i < leaveCount; i++) leaves.push({ day, term })
        if (leave && daysOff === null)
          lines.push({
            kind: 'unpaid_leave',
            amount: -prorate(term.monthlySalary, leaveCount, standardDays.length),
            calculationBasis: term.monthlySalary,
            calculationDivisor: standardDays.length,
            multiplier: String(leaveCount),
            description: leave.noNotice ? `Nghỉ không báo trước ${day} (tính 2 ngày)` : `Nghỉ không lương ${day}`,
            effectiveDate: term.effectiveDate,
          })
        if (daysOff === null && !schedule) continue
        base = add(base, term.monthlySalary)
        if (term.fixedAllowance) {
          fixed = add(fixed, term.fixedAllowance)
          const parts = term.fixedAllowances?.length
            ? term.fixedAllowances
            : [
                {
                  name: term.allowanceNote ? `Phụ cấp cố định: ${term.allowanceNote}` : 'Phụ cấp cố định',
                  amount: term.fixedAllowance,
                },
              ]
          for (const part of parts)
            allowanceParts.set(
              part.name,
              add(allowanceParts.get(part.name) ?? { n: BigInt(0), d: BigInt(1) }, part.amount),
            )
        }
      }
      if (standardDays.length) {
        lines.unshift({
          kind: 'base',
          amount: rounded({ n: base.n, d: base.d * BigInt(dayDivisor) }),
          description:
            daysOff === null
              ? `Lương theo ${standardDays.length} ngày công chuẩn`
              : activeDays.length === days.length
                ? 'Lương tháng'
                : `Lương tháng (${activeDays.length}/${days.length} ngày)`,
        })
        if (fixed.n) {
          const total = rounded({ n: fixed.n, d: fixed.d * BigInt(dayDivisor) })
          lines.push(...allocateAllowances([...allowanceParts.entries()], dayDivisor, total))
        }
      }
      if (daysOff !== null && lastTerm?.monthlySalary) {
        // Vào hoặc nghỉ việc giữa tháng thì số ngày được nghỉ chia theo số ngày làm.
        const allowed = Math.round((daysOff * activeDays.length) / days.length)
        for (const { day, term } of leaves.slice(allowed))
          lines.push({
            kind: 'extra_leave',
            amount: -prorate(term.monthlySalary!, 1, dayDivisor),
            calculationBasis: term.monthlySalary!,
            calculationDivisor: dayDivisor,
            description: `Nghỉ vượt ${day}`,
            effectiveDate: term.effectiveDate,
          })
        const unused = allowed - leaves.length
        if (unused > 0)
          lines.push({
            kind: 'unused_leave',
            amount: prorate(lastTerm.monthlySalary, unused, dayDivisor),
            calculationBasis: lastTerm.monthlySalary,
            calculationDivisor: dayDivisor,
            multiplier: String(unused),
            description: `Còn ${unused} ngày nghỉ chưa dùng`,
            effectiveDate: lastTerm.effectiveDate,
          })
      }
      // Buồng phòng đi làm mặc định: ngày lễ không ghi nghỉ thì tính theo lịch chuẩn nhân hệ số.
      // Không có bước ghi công lễ thủ công; đi trễ, về sớm lấy từ bản ghi lệch giờ.
      const onLeave = (day: string) =>
        attendance.some((item) => item.day === day && ['paid_leave', 'unpaid_leave'].includes(item.kind))
      for (const holiday of input.holidays.filter((item) => activeDays.includes(item.day))) {
        if (onLeave(holiday.day)) holidayLeaveDays.push(holiday.day)
        const [holidayStart, holidayEnd] = dayBounds(holiday.day)
        // Ca qua đêm bắt đầu hôm trước cũng có phần giờ thuộc ngày lễ.
        for (const shiftDay of [addDays(holiday.day, -1), holiday.day]) {
          if (shiftDay < employee.startDate || onLeave(shiftDay)) continue
          const startsOnHoliday = shiftDay === holiday.day
          const term = termForDay(holiday.day),
            shiftTerm = termForDay(shiftDay)
          if (!term?.monthlySalary || !shiftTerm?.weeklySchedule || dayDivisor <= 0) {
            if (startsOnHoliday) missing.push(`Thiếu lương hoặc lịch chuẩn để tính ngày lễ ${holiday.day}`)
            continue
          }
          const schedule = scheduled(shiftTerm, shiftDay)
          // Lịch cũ theo thứ: ngày nghỉ cố định không có công lễ.
          if (!schedule) continue
          const toMinutes = (value: string) => {
            const [hour, minute] = value.split(':').map(Number)
            return hour * 60 + minute
          }
          const start = toMinutes(schedule.start),
            end = toMinutes(schedule.end)
          if (!startsOnHoliday && end > start) continue
          const span = (end - start + 1440) % 1440
          const standardMinutes = span - schedule.breakMinutes
          if (standardMinutes <= 0) {
            if (startsOnHoliday) missing.push(`Khung giờ chuẩn không hợp lệ ${holiday.day}`)
            continue
          }
          const shiftStart = dayBounds(shiftDay)[0].getTime() + start * 60000,
            shiftEnd = shiftStart + span * 60000
          const variance = attendance.find((item) => item.kind === 'variance' && item.day === shiftDay)
          let workedMinutes: number
          if (variance) {
            const breaks = variance.plannedBreaks?.length ? variance.plannedBreaks : variance.unpaidBreaks
            if (!variance.actualStart || !variance.actualEnd || (schedule.breakMinutes > 0 && breaks.length === 0)) {
              missing.push(`Thiếu giờ làm hoặc giờ nghỉ để tính ngày lễ ${holiday.day}`)
              continue
            }
            const plannedStart = variance.plannedStart ? iso(variance.plannedStart) : new Date(shiftStart).toISOString()
            const plannedEnd = variance.plannedEnd ? iso(variance.plannedEnd) : new Date(shiftEnd).toISOString()
            workedMinutes = getPaidSegments({
              plannedStart,
              plannedEnd,
              actualStart: iso(variance.actualStart),
              actualEnd: iso(variance.actualEnd),
              unpaidBreaks: breaks,
            })
              .filter((segment) => segment.day === holiday.day)
              .reduce((sum, segment) => sum + segment.minutes, 0)
          } else {
            // Giờ nghỉ giữa ca chia theo tỷ lệ phần ca nằm trong ngày lễ.
            const overlap =
              (Math.min(shiftEnd, holidayEnd.getTime()) - Math.max(shiftStart, holidayStart.getTime())) / 60000
            workedMinutes = Math.round((standardMinutes * Math.max(0, overlap)) / span)
          }
          if (!workedMinutes) continue
          const salary = decimal(term.monthlySalary),
            multiplier = decimal(holiday.multiplier),
            minutes = decimal(workedMinutes)
          lines.push({
            kind: 'holiday',
            amount: rounded({
              n: salary.n * multiplier.n * minutes.n,
              d: salary.d * multiplier.d * minutes.d * BigInt(dayDivisor * standardMinutes),
            }),
            description: `Làm ngày lễ ${holiday.day} (${variance ? 'giờ thực tế' : 'lịch chuẩn'})`,
            minutes: workedMinutes,
            multiplier: holiday.multiplier,
            calculationBasis: term.monthlySalary,
            calculationDivisor: dayDivisor * standardMinutes,
            effectiveDate: term.effectiveDate,
          })
        }
      }
      for (const a of attendance.filter((v) => ['overtime', 'variance'].includes(v.kind))) {
        if (!a.actualStart || !a.actualEnd) {
          if (a.day.startsWith(input.month)) missing.push(`Thiếu giờ ${a.day}`)
          continue
        }
        const actualStart = iso(a.actualStart),
          actualEnd = iso(a.actualEnd)
        if (a.kind !== 'variance' && (new Date(actualStart) >= periodEnd || new Date(actualEnd) <= periodStart))
          continue
        const originalTerms = termForDay(a.day),
          originalSchedule = scheduled(originalTerms, a.day)
        if (a.kind === 'variance') {
          if (!originalTerms?.monthlySalary || !originalSchedule || !standardDays.length) {
            const intersects =
              a.plannedStart &&
              a.plannedEnd &&
              new Date(a.plannedStart) < periodEnd &&
              new Date(a.plannedEnd) > periodStart
            if (a.day.startsWith(input.month) || intersects) missing.push(`Thiếu lịch hoặc lương ngày ${a.day}`)
            continue
          }
          const [midnight] = dayBounds(a.day)
          const toMinutes = (v: string) => {
            const [h, m] = v.split(':').map(Number)
            return h * 60 + m
          }
          const startMinutes = toMinutes(originalSchedule.start),
            endMinutes = toMinutes(originalSchedule.end)
          const plannedStart = a.plannedStart
            ? new Date(a.plannedStart)
            : new Date(midnight.getTime() + startMinutes * 60000)
          const plannedEnd = a.plannedEnd
            ? new Date(a.plannedEnd)
            : new Date(midnight.getTime() + (endMinutes <= startMinutes ? endMinutes + 1440 : endMinutes) * 60000)
          if (plannedStart >= periodEnd || plannedEnd <= periodStart) continue
          const ps = plannedStart.getTime(),
            pe = plannedEnd.getTime()
          const baseline = mergeIntervals(
            (a.plannedBreaks ?? []).map((interval) => [
              Math.max(ps, Date.parse(interval.start)),
              Math.min(pe, Date.parse(interval.end)),
            ]),
          )
          const standardMinutes = (pe - ps - baseline.reduce((sum, [start, end]) => sum + end - start, 0)) / 60000
          if (standardMinutes <= 0) {
            missing.push(`Khung giờ chuẩn không hợp lệ ${a.day}`)
            continue
          }
          const late = roundAbsentMinutes((Date.parse(actualStart) - ps) / 60000) * 60000
          const early = roundAbsentMinutes((pe - Date.parse(actualEnd)) / 60000) * 60000
          const absent: Interval[] = [
            [ps, Math.min(pe, ps + late)],
            [Math.max(ps, pe - early), pe],
          ]
          const breaks = mergeIntervals(
            a.unpaidBreaks.map((interval) => [
              Math.max(ps, Date.parse(interval.start)),
              Math.min(pe, Date.parse(interval.end)),
            ]),
          )
          const losses = mergeIntervals([
            ...subtractIntervals(absent, baseline),
            ...subtractIntervals(breaks, baseline),
          ])
          let budget = standardMinutes * 60000
          for (const [start, end] of losses) {
            const clippedEnd = Math.min(end, start + budget)
            budget -= clippedEnd - start
            if (clippedEnd <= start) break
            const from = new Date(start).toISOString(),
              to = new Date(clippedEnd).toISOString()
            const segments = getPaidSegments({ plannedStart: from, plannedEnd: to, actualStart: from, actualEnd: to })
            for (const segment of segments.filter((value) => value.day.startsWith(input.month))) {
              const term = termForDay(segment.day)
              if (!term?.monthlySalary) {
                missing.push(`Thiếu mức lương ngày ${segment.day}`)
                continue
              }
              const salary = decimal(term.monthlySalary),
                minutes = decimal(segment.minutes)
              lines.push({
                kind: 'variance',
                amount: -rounded({
                  n: salary.n * minutes.n,
                  d: salary.d * minutes.d * BigInt(dayDivisor * standardMinutes),
                }),
                description: `Thiếu công ${segment.day}`,
                calculationBasis: term.monthlySalary,
                calculationDivisor: dayDivisor * standardMinutes,
                sourceId: a.id,
                minutes: segment.minutes,
                effectiveDate: term.effectiveDate,
              })
            }
          }
          continue
        }

        const standardIntervals =
          a.kind === 'overtime'
            ? [addDays(days[0], -1), ...days].flatMap((day) => {
                const term = termForDay(day),
                  schedule = scheduled(term, day)
                if (!schedule || day < employee.startDate || (employee.endDate && day > employee.endDate)) return []
                const [midnight] = dayBounds(day)
                const minutes = (value: string) => {
                  const [hours, mins] = value.split(':').map(Number)
                  return hours * 60 + mins
                }
                const start = minutes(schedule.start),
                  end = minutes(schedule.end)
                return [
                  {
                    start: new Date(midnight.getTime() + start * 60000).toISOString(),
                    end: new Date(midnight.getTime() + (end <= start ? end + 1440 : end) * 60000).toISOString(),
                  },
                ]
              })
            : []
        const segments = getPaidSegments({
          plannedStart: actualStart,
          plannedEnd: actualEnd,
          actualStart,
          actualEnd,
          unpaidBreaks: [...a.unpaidBreaks, ...standardIntervals],
        })
        for (const segment of segments.filter((s) => s.day.startsWith(input.month))) {
          const term = termForDay(segment.day),
            holiday = input.holidays.find((h) => h.day === segment.day)
          if (!term) {
            missing.push(`Thiếu đơn giá ${segment.day}`)
            continue
          }
          if (!holiday) {
            const schedule = scheduled(term, segment.day) ?? originalSchedule
            const toMinutes = (value: string) => {
              const [hours, minutes] = value.split(':').map(Number)
              return hours * 60 + minutes
            }
            const workMinutes = (entry: NonNullable<typeof schedule>) =>
              ((toMinutes(entry.end) - toMinutes(entry.start) + 1440) % 1440) - entry.breakMinutes
            // Lịch cũ có ngày không xếp giờ: chỉ suy ra khi các ngày làm có cùng thời lượng.
            const weeklyMinutes = [
              ...new Set(
                Object.values(term.weeklySchedule ?? {})
                  .filter((entry): entry is NonNullable<typeof schedule> => entry !== null)
                  .map(workMinutes),
              ),
            ]
            const standardMinutes = schedule ? workMinutes(schedule) : weeklyMinutes.length === 1 ? weeklyMinutes[0] : 0
            const workDays = term.monthlyDaysOff == null ? standardDays.length : days.length
            if (!term.monthlySalary || standardMinutes <= 0 || workDays <= 0) {
              missing.push(`Thiếu lương hoặc lịch chuẩn để tính tăng ca ${segment.day}`)
              continue
            }
            const salary = decimal(term.monthlySalary)
            const numerator = salary.n * BigInt(segment.minutes)
            const denominator = salary.d * BigInt(workDays * standardMinutes)
            const rateCents = rounded({ n: salary.n * BigInt(6000), d: denominator })
            const hourlyRate = `${Math.floor(rateCents / 100)}.${String(rateCents % 100).padStart(2, '0')}`
            lines.push({
              kind: 'overtime',
              amount: rounded({ n: numerator, d: denominator }),
              hourlyRate,
              hourlyRateApproximate: (salary.n * BigInt(6000)) % denominator !== BigInt(0),
              calculationBasis: term.monthlySalary,
              calculationDivisor: workDays * standardMinutes,
              description: `Tăng ca ${segment.day}`,
              sourceId: a.id,
              minutes: segment.minutes,
              effectiveDate: term.effectiveDate,
            })
            continue
          }
          const schedule = scheduled(term, segment.day) ?? originalSchedule
          if (!term.monthlySalary || !schedule || !standardDays.length) {
            missing.push(`Thiếu lương hoặc lịch chuẩn ${segment.day}`)
            continue
          }
          const toMinutes = (v: string) => {
            const [h, m] = v.split(':').map(Number)
            return h * 60 + m
          }
          const standardMinutes =
            ((toMinutes(schedule.end) - toMinutes(schedule.start) + 1440) % 1440) - schedule.breakMinutes
          if (standardMinutes <= 0) {
            missing.push(`Khung giờ chuẩn không hợp lệ ${segment.day}`)
            continue
          }
          const salary = decimal(term.monthlySalary),
            mult = decimal(holiday.multiplier),
            minutes = decimal(segment.minutes)
          lines.push({
            kind: 'holiday',
            amount: rounded({
              n: salary.n * mult.n * minutes.n,
              d: salary.d * mult.d * minutes.d * BigInt(dayDivisor * standardMinutes),
            }),
            description: `Làm ngày lễ ${segment.day}`,
            multiplier: holiday.multiplier,
            calculationBasis: term.monthlySalary,
            calculationDivisor: dayDivisor * standardMinutes,
            sourceId: a.id,
            minutes: segment.minutes,
            effectiveDate: term.effectiveDate,
          })
        }
      }
    } else {
      for (const leave of attendance.filter(
        (v) => v.kind === 'paid_leave' && !v.shiftId && v.day.startsWith(input.month),
      )) {
        const term = termsFor(input.terms, employee.id, leave.day)
        if (!term?.hourlyRate || leave.paidMinutes == null) {
          missing.push(`Thiếu đơn giá hoặc số phút nghỉ hưởng lương ${leave.day}`)
          continue
        }
        lines.push({
          kind: 'paid_leave',
          amount: amount(term.hourlyRate, leave.paidMinutes),
          description: `Nghỉ hưởng lương ${leave.day}`,
          hourlyRate: term.hourlyRate,
          sourceId: leave.id,
          minutes: leave.paidMinutes,
          effectiveDate: term.effectiveDate,
        })
      }
      // Nghỉ không báo trước: ca đó không được trả, và phạt thêm hai lần lương của ca.
      for (const absent of attendance.filter((v) => v.noNotice && v.day.startsWith(input.month))) {
        const term = termsFor(input.terms, employee.id, absent.day)
        const templateId = input.shifts.find((shift) => shift.id === absent.shiftId)?.templateId
        const rate = (templateId && term?.shiftHourlyRates?.[templateId]) || term?.hourlyRate
        if (!term || !rate || !absent.plannedStart || !absent.plannedEnd) {
          missing.push(`Thiếu đơn giá hoặc ca của ngày nghỉ không báo trước ${absent.day}`)
          continue
        }
        const minutes = (new Date(absent.plannedEnd).getTime() - new Date(absent.plannedStart).getTime()) / 60000
        lines.push({
          kind: 'no_notice_penalty',
          amount: -amount(rate, minutes * 2),
          hourlyRate: rate,
          minutes,
          multiplier: '2',
          description: `Phạt nghỉ không báo trước ${absent.day}`,
          sourceId: absent.id,
          effectiveDate: term.effectiveDate,
        })
      }
      const shifts = input.shifts.filter(
        (s) =>
          s.employeeId === employee.id &&
          !s.deletedAt &&
          new Date(s.startsAt) < periodEnd &&
          new Date(s.endsAt) > periodStart,
      )
      for (const shift of shifts)
        if (!attendance.some((a) => a.shiftId === shift.id && ['shift', 'paid_leave', 'unpaid_leave'].includes(a.kind)))
          missing.push(`Ca ${shift.id} chưa có chấm công`)
      for (const a of attendance.filter(
        (v) =>
          (v.kind === 'shift' || v.kind === 'paid_leave') &&
          v.plannedStart &&
          v.plannedEnd &&
          new Date(v.plannedStart) < periodEnd &&
          new Date(v.plannedEnd) > periodStart,
      )) {
        if (a.kind === 'shift' && (!a.actualStart || !a.actualEnd)) {
          missing.push(`Ca ${a.shiftId ?? a.id} thiếu giờ vào hoặc giờ ra`)
          continue
        }
        const segments = getPaidSegments({
          plannedStart: iso(a.plannedStart!),
          plannedEnd: iso(a.plannedEnd!),
          actualStart: iso(a.actualStart ?? a.plannedStart!),
          actualEnd: iso(a.actualEnd ?? a.plannedEnd!),
          unpaidBreaks: a.unpaidBreaks,
        })
        for (const segment of segments.filter((s) => s.day.startsWith(input.month))) {
          const term = termsFor(input.terms, employee.id, segment.day)
          const templateId = shifts.find((shift) => shift.id === a.shiftId)?.templateId
          const rate = (templateId && term?.shiftHourlyRates?.[templateId]) || term?.hourlyRate
          if (!term || !rate) {
            missing.push(`Thiếu đơn giá giờ ngày ${segment.day}`)
            continue
          }
          const multiplier = input.holidays.find((h) => h.day === segment.day)?.multiplier ?? '1'
          lines.push({
            kind: multiplier === '1' ? 'shift' : 'holiday',
            amount: amount(rate, segment.minutes, multiplier),
            hourlyRate: rate,
            ...(multiplier !== '1' && { multiplier }),
            description: `Ca ${segment.day}${segment.isNight ? ' (giờ đêm)' : ''}`,
            sourceId: a.id,
            minutes: segment.minutes,
            effectiveDate: term.effectiveDate,
          })
        }
      }
      const paidShiftIntervals = attendance.flatMap((record) => {
        if (!['shift', 'paid_leave'].includes(record.kind) || !record.plannedStart || !record.plannedEnd) return []
        if (record.kind === 'shift' && (!record.actualStart || !record.actualEnd)) return []
        return getPaidSegments({
          plannedStart: iso(record.plannedStart),
          plannedEnd: iso(record.plannedEnd),
          actualStart: iso(record.actualStart ?? record.plannedStart),
          actualEnd: iso(record.actualEnd ?? record.plannedEnd),
          unpaidBreaks: record.unpaidBreaks,
        }).map((segment) => ({ start: segment.start, end: segment.end }))
      })
      for (const extra of attendance.filter((record) => ['overtime', 'holiday_work'].includes(record.kind))) {
        if (!extra.actualStart || !extra.actualEnd) {
          if (extra.day.startsWith(input.month)) missing.push(`Thiếu giờ ${extra.day}`)
          continue
        }
        const from = iso(extra.actualStart),
          to = iso(extra.actualEnd)
        if (new Date(from) >= periodEnd || new Date(to) <= periodStart) continue
        const segments = getPaidSegments({
          plannedStart: from,
          plannedEnd: to,
          actualStart: from,
          actualEnd: to,
          unpaidBreaks: [...extra.unpaidBreaks, ...paidShiftIntervals],
        })
        for (const segment of segments.filter((value) => value.day.startsWith(input.month))) {
          const term = termsFor(input.terms, employee.id, segment.day)
          const pieces = term ? splitByShiftRate(segment, term, input.shiftTemplates ?? []) : []
          if (!term || pieces.some((piece) => !piece.rate)) {
            missing.push(`Thiếu đơn giá giờ ngày ${segment.day}`)
            continue
          }
          const holiday = input.holidays.find((item) => item.day === segment.day)
          if (extra.kind === 'holiday_work' && !holiday) {
            missing.push(`Chưa cấu hình ngày lễ ${segment.day}`)
            continue
          }
          for (const piece of pieces)
            lines.push({
              kind: holiday ? 'holiday' : 'overtime',
              amount: amount(piece.rate!, piece.minutes, holiday?.multiplier ?? '1'),
              hourlyRate: piece.rate!,
              ...(holiday && { multiplier: holiday.multiplier }),
              description: `${holiday ? 'Làm ngày lễ' : 'Tăng ca'} ${segment.day}`,
              sourceId: extra.id,
              minutes: piece.minutes,
              effectiveDate: term.effectiveDate,
            })
        }
      }
    }
    if (employee.group === 'customer_service') {
      const sums = new Map<string, Fraction>()
      let total: Fraction = { n: BigInt(0), d: BigInt(1) }
      const add = (sum: Fraction, value: string): Fraction => {
        const x = decimal(value)
        return { n: sum.n * x.d + x.n * sum.d, d: sum.d * x.d }
      }
      for (const day of activeDays) {
        const term = termsFor(input.terms, employee.id, day)
        if (!term?.fixedAllowance) continue
        total = add(total, term.fixedAllowance)
        const parts = term.fixedAllowances?.length
          ? term.fixedAllowances
          : [
              {
                name: term.allowanceNote ? `Phụ cấp cố định: ${term.allowanceNote}` : 'Phụ cấp cố định',
                amount: term.fixedAllowance,
              },
            ]
        for (const part of parts)
          sums.set(part.name, add(sums.get(part.name) ?? { n: BigInt(0), d: BigInt(1) }, part.amount))
      }
      const totalAmount = rounded({ n: total.n, d: total.d * BigInt(days.length) })
      lines.push(...allocateAllowances([...sums.entries()], days.length, totalAmount))
    }
    const insuranceTerm = activeDays.length
      ? termsFor(input.terms, employee.id, activeDays[activeDays.length - 1])
      : undefined
    const insuranceBase = insuranceTerm?.insuranceSalary
    const insuranceRate = insuranceTerm?.socialInsuranceRate ?? DEFAULT_SOCIAL_INSURANCE_RATE
    const insuranceAmount =
      insuranceBase !== null && insuranceBase !== undefined
        ? (() => {
            const base = decimal(insuranceBase),
              rate = decimal(insuranceRate)
            return rounded({ n: base.n * rate.n, d: base.d * rate.d * BigInt(100) })
          })()
        : insuranceTerm?.socialInsurance
          ? rounded(decimal(insuranceTerm.socialInsurance))
          : 0
    if (insuranceTerm && insuranceAmount > 0)
      lines.push({
        kind: 'social_insurance',
        amount: -insuranceAmount,
        description: insuranceBase ? `BHXH (${Number(insuranceRate)}% lương căn cứ)` : 'BHXH',
        ...(insuranceBase && { calculationBasis: insuranceBase, percent: String(Number(insuranceRate)) }),
        effectiveDate: insuranceTerm.effectiveDate,
      })
    for (const a of input.adjustments.filter((v) => v.employeeId === employee.id && v.day.startsWith(input.month)))
      lines.push({
        kind: a.kind,
        amount: (a.kind === 'violation' ? -1 : 1) * rounded(decimal(a.amount)),
        description: a.description,
        sourceId: a.id,
      })
    const gross = sumMoney(lines.map((line) => line.amount))
    let remaining = Math.max(0, gross)
    const advanceRecoveries: EmployeePayroll['advanceRecoveries'] = []
    for (const advance of input.advances
      .filter(
        (a) =>
          a.employeeId === employee.id && a.startMonth <= input.month && a.paidOn < addDays(days[days.length - 1], 1),
      )
      .sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.id.localeCompare(b.id))) {
      const recovery = Math.min(remaining, rounded(decimal(advance.remaining)))
      if (recovery > 0) {
        advanceRecoveries.push({ advanceId: advance.id, amount: recovery })
        lines.push({
          kind: 'advance',
          amount: -recovery,
          description: 'Ứng lương',
          sourceId: advance.id,
          paidOn: advance.paidOn,
        })
        remaining -= recovery
      }
    }
    result.push({
      employeeId: employee.id,
      fullName: employee.fullName,
      ...(leaveSummary && { leaveSummary }),
      ...(holidayLeaveDays.length && { holidayLeaveDays }),
      lines,
      gross,
      payable: sumMoney(lines.map((line) => line.amount)),
      advanceRecoveries,
      missing: [...new Set(missing)],
    })
  }
  return {
    month: input.month,
    evidence: {
      month: input.month,
      terms: input.terms,
      shifts: input.shifts,
      attendance: input.attendance,
      holidays: input.holidays,
      adjustments: input.adjustments,
      advances: input.advances,
    },
    employees: result,
    missing: result.flatMap((employee) => employee.missing.map((reason) => `${employee.fullName}: ${reason}`)),
    total: sumMoney(result.map((employee) => employee.payable)),
  }
}
