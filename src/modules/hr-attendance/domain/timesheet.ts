/** Dựng dữ liệu bảng công tháng. Hàm thuần: giao diện chỉ vẽ lại những gì trả về ở đây. */
import { addDays, daysInMonth, VN_TIME_ZONE } from '@/domain/dates'
import { getPaidSegments } from '@/domain/hr-attendance'
import { dayBounds } from '@/domain/hr-schedule'

export type TimesheetRecord = {
  id: string
  employeeId: string
  shiftId: string | null
  day: string
  kind: string
  plannedStart: Date | string | null
  plannedEnd: Date | string | null
  actualStart: Date | string | null
  actualEnd: Date | string | null
  unpaidBreaks: { start: string; end: string }[]
}
export type TimesheetInput = {
  month: string
  today: string
  employees: { id: string; fullName: string; group: string; startDate: string; endDate: string | null }[]
  shifts: { id: string; employeeId: string; startsAt: string; endsAt: string }[]
  /** null: người xem không có quyền xem công. */
  records: TimesheetRecord[] | null
  /** Chỉ dùng khi records = null. */
  leaves: { employeeId: string; day: string }[]
  /** Thứ làm việc của buồng phòng theo ngày hiệu lực, 0 là Chủ nhật. */
  workWeekdays: { employeeId: string; effectiveDate: string; weekdays: number[] }[]
}
export type TimesheetStatus = 'outside' | 'off' | 'default' | 'planned' | 'recorded' | 'missing' | 'leave'
export type TimesheetShift = { id: string; start: string; end: string; overnight: boolean }
export type TimesheetCell = {
  day: string
  status: TimesheetStatus
  shifts: TimesheetShift[]
  leave: 'paid' | 'unpaid' | 'unknown' | null
  lateOrEarly: boolean
  late: boolean
  early: boolean
  /** Giờ tính lương của công theo ca trong ngày (đã làm tròn trễ, sớm theo 30 phút). */
  paidMinutes: number
  overtimeMinutes: number
  marks: ('holiday' | 'variance')[]
  /** Ngày ngoài thời gian làm việc nhưng còn ca hoặc công ghi từ trước: vẫn phải mở được để sửa, xoá. */
  stray: boolean
  /** Giờ kết thúc của ca hôm trước kéo sang ngày này. */
  continuesUntil: string | null
}
export type TimesheetRow = {
  employeeId: string
  fullName: string
  group: string
  cells: TimesheetCell[]
  totals: {
    shiftCount: number
    paidMinutes: number
    workedMinutes: number
    lateDays: number
    earlyDays: number
    leaveDays: number
    overtimeMinutes: number
    missingCount: number
  }
}
export type Timesheet = {
  days: string[]
  rows: TimesheetRow[]
  workingPerDay: number[]
  summary: { workingToday: number | null; missingShifts: number; leaveDays: number; paidMinutes: number }
}

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: VN_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: VN_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export const dayVN = (value: Date | string) => dayFormat.format(new Date(value))
export const timeVN = (value: Date | string) => timeFormat.format(new Date(value))

const WORKING: TimesheetStatus[] = ['default', 'planned', 'recorded', 'missing']
const WORK_KINDS = ['overtime', 'holiday_work', 'variance']
/** Ca đã đủ công: có bản ghi nghỉ, hoặc bản ghi theo ca đủ giờ vào ra. */
export function isShiftSettled(
  records: Pick<TimesheetRecord, 'shiftId' | 'kind' | 'actualStart' | 'actualEnd'>[],
  shiftId: string,
): boolean {
  return records.some(
    (r) =>
      r.shiftId === shiftId &&
      (r.kind === 'paid_leave' ||
        r.kind === 'unpaid_leave' ||
        (r.kind === 'shift' && !!r.actualStart && !!r.actualEnd)),
  )
}
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const millis = (value: Date | string) => new Date(value).getTime()

/** Thời lượng từ giờ vào đến giờ ra, trừ phần nghỉ giữa ca nằm trong khoảng đó. */
function workedMinutes(record: TimesheetRecord): number {
  if (!record.actualStart || !record.actualEnd) return 0
  const start = millis(record.actualStart),
    end = millis(record.actualEnd)
  const breaks = record.unpaidBreaks.map((v) =>
    Math.max(0, Math.min(end, millis(v.end)) - Math.max(start, millis(v.start))),
  )
  return Math.max(0, end - start - sum(breaks)) / 60000
}

const isLate = ({ kind, plannedStart, actualStart }: TimesheetRecord) =>
  kind === 'shift' && !!plannedStart && !!actualStart && millis(actualStart) > millis(plannedStart)
const isEarly = ({ kind, plannedEnd, actualEnd }: TimesheetRecord) =>
  kind === 'shift' && !!plannedEnd && !!actualEnd && millis(actualEnd) < millis(plannedEnd)

/** Các đoạn được tính lương của một bản ghi công theo ca. */
function paidSegments({ kind, plannedStart, plannedEnd, actualStart, actualEnd, unpaidBreaks }: TimesheetRecord) {
  if (kind !== 'shift' || !plannedStart || !plannedEnd || !actualStart || !actualEnd) return []
  return getPaidSegments({
    plannedStart: new Date(plannedStart).toISOString(),
    plannedEnd: new Date(plannedEnd).toISOString(),
    actualStart: new Date(actualStart).toISOString(),
    actualEnd: new Date(actualEnd).toISOString(),
    unpaidBreaks,
  })
}

const paidMinutesInMonth = (records: TimesheetRecord[], month: string) =>
  sum(
    records
      .flatMap(paidSegments)
      .filter((segment) => segment.day.startsWith(month))
      .map((segment) => segment.minutes),
  )

export function buildTimesheet(input: TimesheetInput): Timesheet {
  const { month, today } = input
  const days = Array.from({ length: daysInMonth(month) }, (_, i) => addDays(`${month}-01`, i))
  const first = days[0],
    last = days[days.length - 1]
  const canSeeRecords = input.records !== null

  const rows = input.employees
    .filter((e) => e.startDate <= last && (!e.endDate || e.endDate >= first))
    .map((employee): TimesheetRow => {
      const isShiftBased = employee.group === 'customer_service'
      const records = (input.records ?? []).filter((r) => r.employeeId === employee.id)
      const shifts = isShiftBased
        ? input.shifts
            .filter((s) => s.employeeId === employee.id)
            .sort((a, b) => millis(a.startsAt) - millis(b.startsAt))
        : []
      const leaveDays = new Set(input.leaves.filter((v) => v.employeeId === employee.id).map((v) => v.day))
      let missingCount = 0

      const cells = days.map((day): TimesheetCell => {
        const empty: TimesheetCell = {
          day,
          status: 'outside',
          shifts: [],
          leave: null,
          lateOrEarly: false,
          late: false,
          early: false,
          paidMinutes: 0,
          overtimeMinutes: 0,
          marks: [],
          stray: false,
          continuesUntil: null,
        }
        if (day < employee.startDate || (employee.endDate && day > employee.endDate)) {
          const stray = records.some((r) => r.day === day) || shifts.some((s) => dayVN(s.startsAt) === day)
          return { ...empty, stray }
        }

        const [midnight, nextMidnight] = dayBounds(day)
        const own = records.filter((r) => r.day === day)
        const dayShifts = shifts.filter((s) => dayVN(s.startsAt) === day)
        const carried = shifts.find((s) => dayVN(s.startsAt) < day && millis(s.endsAt) > midnight.getTime())
        const leave: TimesheetCell['leave'] = !canSeeRecords
          ? leaveDays.has(day)
            ? 'unknown'
            : null
          : // Buồng phòng không chia loại nghỉ.
            employee.group === 'housekeeping' && own.some((r) => ['unpaid_leave', 'paid_leave'].includes(r.kind))
            ? 'unknown'
            : own.some((r) => r.kind === 'unpaid_leave')
              ? 'unpaid'
              : own.some((r) => r.kind === 'paid_leave')
                ? 'paid'
                : null
        // Công theo ca chưa gắn ca (nhập từ Excel khi chưa xếp ca) vẫn hiện trên lịch.
        const hasWork = own.some((r) => WORK_KINDS.includes(r.kind) || (r.kind === 'shift' && !r.shiftId))
        const cell: TimesheetCell = {
          ...empty,
          shifts: dayShifts.map((s) => ({
            id: s.id,
            start: timeVN(s.startsAt),
            end: timeVN(s.endsAt),
            overnight: millis(s.endsAt) > nextMidnight.getTime(),
          })),
          leave,
          lateOrEarly: own.some((r) => isLate(r) || isEarly(r)),
          late: own.some(isLate),
          early: own.some(isEarly),
          paidMinutes: sum(own.flatMap(paidSegments).map((segment) => segment.minutes)),
          overtimeMinutes: sum(own.filter((r) => r.kind === 'overtime').map(workedMinutes)),
          marks: [
            ...(own.some((r) => r.kind === 'holiday_work') ? (['holiday'] as const) : []),
            ...(own.some((r) => r.kind === 'variance') ? (['variance'] as const) : []),
          ],
          continuesUntil: carried ? timeVN(carried.endsAt) : null,
        }

        if (!isShiftBased) {
          cell.status = leave ? 'leave' : hasWork ? 'recorded' : 'default'
          return cell
        }

        const pending = canSeeRecords ? dayShifts.filter((shift) => !isShiftSettled(records, shift.id)) : dayShifts
        const overdue = canSeeRecords && day < today ? pending.length : 0
        missingCount += overdue
        cell.status = overdue
          ? 'missing'
          : leave
            ? 'leave'
            : dayShifts.length
              ? pending.length
                ? 'planned'
                : 'recorded'
              : hasWork
                ? 'recorded'
                : 'off'
        return cell
      })

      return {
        employeeId: employee.id,
        fullName: employee.fullName,
        group: employee.group,
        cells,
        totals: {
          shiftCount: sum(cells.map((c) => c.shifts.length)),
          paidMinutes: isShiftBased ? paidMinutesInMonth(records, month) : 0,
          workedMinutes: isShiftBased
            ? sum(records.filter((r) => r.kind === 'shift' && r.day.startsWith(month)).map(workedMinutes))
            : 0,
          lateDays: new Set(records.filter((r) => r.day.startsWith(month) && isLate(r)).map((r) => r.day)).size,
          earlyDays: new Set(records.filter((r) => r.day.startsWith(month) && isEarly(r)).map((r) => r.day)).size,
          leaveDays: cells.filter((c) => c.leave).length,
          overtimeMinutes: sum(cells.map((c) => c.overtimeMinutes)),
          missingCount,
        },
      }
    })

  const workingPerDay = days.map((_, i) => rows.filter((row) => WORKING.includes(row.cells[i].status)).length)
  const todayIndex = days.indexOf(today)
  return {
    days,
    rows,
    workingPerDay,
    summary: {
      workingToday: todayIndex < 0 ? null : workingPerDay[todayIndex],
      missingShifts: sum(rows.map((r) => r.totals.missingCount)),
      leaveDays: sum(rows.map((r) => r.totals.leaveDays)),
      paidMinutes: sum(rows.map((r) => r.totals.paidMinutes)),
    },
  }
}
