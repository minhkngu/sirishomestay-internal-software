import { describe, expect, it } from 'vitest'
import { addDays } from '@/domain/dates'
import { localTimeToIso } from '@/domain/hr-schedule'
import {
  buildTimesheet,
  type Timesheet,
  type TimesheetInput,
  type TimesheetRecord,
  type TimesheetRow,
} from '@/modules/hr-attendance/domain/timesheet'

const at = (day: string, time: string) => `${day}T${time}:00+07:00`
const shift = (day: string, start = '08:00', end = '16:00', id = `s-${day}-${start}`) => ({
  id,
  employeeId: 'b',
  startsAt: at(day, start),
  endsAt: at(end <= start ? addDays(day, 1) : day, end),
})
const record = (employeeId: string, day: string, kind: string, extra: Partial<TimesheetRecord> = {}) => ({
  id: `r-${employeeId}-${day}-${kind}-${extra.shiftId ?? ''}`,
  employeeId,
  shiftId: null,
  day,
  kind,
  plannedStart: null,
  plannedEnd: null,
  actualStart: null,
  actualEnd: null,
  unpaidBreaks: [],
  ...extra,
})
const worked = (s: ReturnType<typeof shift>, day: string, actualStart = s.startsAt) =>
  record('b', day, 'shift', {
    shiftId: s.id,
    plannedStart: s.startsAt,
    plannedEnd: s.endsAt,
    actualStart,
    actualEnd: s.endsAt,
  })

const november = Array.from({ length: 30 }, (_, i) => addDays('2026-11-01', i))
const shifts = november
  .filter((day) => [1, 3, 5, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()))
  .map((day) => (day === '2026-11-27' ? shift(day, '22:00', '06:00') : shift(day)))
const input: TimesheetInput = {
  month: '2026-11',
  today: '2026-12-02',
  employees: [
    { id: 'a', fullName: 'Mẫu A', group: 'housekeeping', startDate: '2026-01-01', endDate: null },
    { id: 'b', fullName: 'Mẫu B', group: 'customer_service', startDate: '2026-01-01', endDate: null },
  ],
  shifts,
  records: [
    record('a', '2026-11-10', 'unpaid_leave'),
    record('a', '2026-11-17', 'paid_leave'),
    record('a', '2026-11-19', 'overtime', {
      actualStart: at('2026-11-19', '17:00'),
      actualEnd: at('2026-11-19', '19:00'),
    }),
    ...shifts.map((s) => {
      const day = s.startsAt.slice(0, 10)
      return worked(s, day, day === '2026-11-04' ? at(day, '08:15') : s.startsAt)
    }),
  ],
  leaves: [],
  workWeekdays: [{ employeeId: 'a', effectiveDate: '2026-01-01', weekdays: [1, 2, 3, 4, 5, 6] }],
}
const row = (sheet: Timesheet, id: string) => sheet.rows.find((r) => r.employeeId === id)!
const cell = (r: TimesheetRow, day: string) => r.cells.find((c) => c.day === day)!

describe('bảng công tháng', () => {
  it('giờ 24:00 biểu thị nửa đêm ngày sau và chỉ hợp lệ ở giờ kết thúc', () => {
    expect(localTimeToIso('2026-12-02', '24:00', true)).toBe('2026-12-02T17:00:00.000Z')
    expect(() => localTimeToIso('2026-12-02', '24:00', false)).toThrow()
    expect(() => localTimeToIso('2026-12-02', '25:00', true)).toThrow()
  })
  it('buồng phòng mặc định đi làm mọi ngày trong thời gian làm việc, chỉ ngày nghỉ đã ghi là nghỉ', () => {
    const a = row(buildTimesheet({ ...input, workWeekdays: [] }), 'a')
    expect(cell(a, '2026-11-08').status).toBe('default')
    expect(cell(a, '2026-11-10').status).toBe('leave')
    expect(cell(a, '2026-11-30').status).toBe('default')
  })
  it('đếm riêng ngày trễ, về sớm và giờ thực tế sau nghỉ giữa ca', () => {
    const s = shift('2026-11-02')
    const r = worked(s, '2026-11-02', at('2026-11-02', '08:15'))
    r.actualEnd = at('2026-11-02', '15:45')
    r.unpaidBreaks = [{ start: at('2026-11-02', '12:00'), end: at('2026-11-02', '12:30') }]
    const totals = row(buildTimesheet({ ...input, shifts: [s], records: [r] }), 'b').totals
    expect(totals).toMatchObject({ workedMinutes: 420, lateDays: 1, earlyDays: 1 })
  })
  it('công theo ca chưa gắn ca vẫn hiện trên lịch nhưng chưa tính lương', () => {
    const r = {
      ...worked(shift('2026-11-02'), '2026-11-02', at('2026-11-02', '08:15')),
      shiftId: null,
      plannedStart: null,
      plannedEnd: null,
    }
    const b = row(buildTimesheet({ ...input, shifts: [], records: [r] }), 'b')
    expect(cell(b, '2026-11-02').status).toBe('recorded')
    expect(b.totals.paidMinutes).toBe(0)
    expect(b.totals.workedMinutes).toBeGreaterThan(0)
  })
  it('dựng đúng bộ mẫu tháng 11', () => {
    const sheet = buildTimesheet(input)
    const a = row(sheet, 'a'),
      b = row(sheet, 'b')
    expect(b.totals).toMatchObject({ shiftCount: 17, paidMinutes: 8130, missingCount: 0 })
    expect(a.totals).toMatchObject({ leaveDays: 2, overtimeMinutes: 120 })
    expect(cell(b, '2026-11-04')).toMatchObject({
      status: 'recorded',
      lateOrEarly: true,
      late: true,
      paidMinutes: 450,
    })
    expect(cell(b, '2026-11-27').shifts[0]).toMatchObject({ start: '22:00', end: '06:00', overnight: true })
    expect(cell(b, '2026-11-28').continuesUntil).toBe('06:00')
    expect(cell(a, '2026-11-17')).toMatchObject({ status: 'leave', leave: 'unknown' })
    expect(sheet.workingPerDay[15]).toBe(2)
    expect(sheet.workingPerDay[16]).toBe(0)
    expect(sheet.summary.workingToday).toBeNull()
  })

  it('ca 30/11 22:00–06:00 chỉ tính 120 phút vào tháng 11 và đếm 1 ca', () => {
    const night = shift('2026-11-30', '22:00', '06:00')
    const sheet = buildTimesheet({ ...input, shifts: [night], records: [worked(night, '2026-11-30')] })
    expect(row(sheet, 'b').totals).toMatchObject({ shiftCount: 1, paidMinutes: 120 })
  })

  it('ngoài thời gian làm việc là outside và không đếm', () => {
    const sheet = buildTimesheet({
      ...input,
      employees: input.employees.map((e) => (e.id === 'b' ? { ...e, startDate: '2026-11-10' } : e)),
    })
    const b = row(sheet, 'b')
    expect(cell(b, '2026-11-09')).toMatchObject({ status: 'outside', shifts: [] })
    expect(b.totals.shiftCount).toBe(12)
    expect(cell(b, '2026-11-09').stray).toBe(true)
    expect(sheet.workingPerDay[8]).toBe(1)
  })

  it('hai ca một ngày, một ca chưa chấm là missing', () => {
    const morning = shift('2026-11-02', '08:00', '12:00')
    const evening = shift('2026-11-02', '13:00', '17:00')
    const sheet = buildTimesheet({ ...input, shifts: [morning, evening], records: [worked(morning, '2026-11-02')] })
    const b = row(sheet, 'b')
    expect(cell(b, '2026-11-02').status).toBe('missing')
    expect(b.totals.missingCount).toBe(1)
  })

  it('records null: ca là planned, nghỉ là unknown, paidMinutes 0, missingCount 0', () => {
    const sheet = buildTimesheet({ ...input, records: null, leaves: [{ employeeId: 'a', day: '2026-11-10' }] })
    const b = row(sheet, 'b')
    expect(cell(b, '2026-11-04')).toMatchObject({ status: 'planned', lateOrEarly: false, paidMinutes: 0 })
    expect(cell(row(sheet, 'a'), '2026-11-10')).toMatchObject({ status: 'leave', leave: 'unknown' })
    expect(b.totals).toMatchObject({ paidMinutes: 0, missingCount: 0 })
  })
})
