import { describe, expect, it } from 'vitest'
import { calculateMonthlyPayroll, type PayrollInput } from '@/modules/hr-payroll/domain/payroll'
const employee = { id: 'a', fullName: 'An', group: 'customer_service', startDate: '2026-01-01', endDate: null }
const terms = (effectiveDate: string, hourlyRate: string) => ({
  employeeId: 'a',
  effectiveDate,
  hourlyRate,
  monthlySalary: null,
  overtimeRate: null,
  fixedAllowance: null,
  weeklySchedule: null,
})
const initial: PayrollInput = {
  month: '2026-12',
  employees: [employee],
  terms: [terms('2026-01-01', '40000')],
  shifts: [],
  attendance: [],
  holidays: [],
  adjustments: [],
  advances: [],
}
describe('bảng lương thuần', () => {
  it('phân bổ ca qua mốc đơn giá và tháng theo phút', () => {
    const input: PayrollInput = {
      ...initial,
      month: '2027-01',
      terms: [terms('2026-01-01', '40000'), terms('2027-01-01', '45000')],
      attendance: [
        {
          id: 'x',
          employeeId: 'a',
          shiftId: 's',
          day: '2026-12-31',
          kind: 'shift',
          plannedStart: '2026-12-31T22:00:00+07:00',
          plannedEnd: '2027-01-01T06:00:00+07:00',
          actualStart: '2026-12-31T22:00:00+07:00',
          actualEnd: '2027-01-01T06:00:00+07:00',
          unpaidBreaks: [],
        },
      ],
    }
    expect(calculateMonthlyPayroll(input).employees[0].payable).toBe(270000)
    expect(calculateMonthlyPayroll({ ...input, month: '2026-12' }).employees[0].payable).toBe(80000)
  })
  it('thu hồi các khoản ứng theo thứ tự và không vượt phần phải trả', () => {
    const input: PayrollInput = {
      ...initial,
      employees: [employee],
      adjustments: [
        { id: 'x', employeeId: 'a', day: '2026-12-01', kind: 'allowance', amount: '400000', description: 'Phụ cấp' },
      ],
      advances: [
        { id: '1', employeeId: 'a', paidOn: '2026-12-01', startMonth: '2026-12', remaining: '300000' },
        { id: '2', employeeId: 'a', paidOn: '2026-12-02', startMonth: '2026-12', remaining: '250000' },
      ],
    }
    expect(calculateMonthlyPayroll(input).employees[0].advanceRecoveries).toEqual([
      { advanceId: '1', amount: 300000 },
      { advanceId: '2', amount: 100000 },
    ])
  })
})

describe('lương tháng và lễ', () => {
  it('nghỉ không lương một ngày trong tháng 25 công trừ 300.000', () => {
    const weeklySchedule = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [
        String(i),
        i === 0 ? null : { start: '08:00', end: '17:00', breakMinutes: 60 },
      ]),
    )
    const input: PayrollInput = {
      ...initial,
      month: '2028-02',
      employees: [{ ...employee, group: 'housekeeping', startDate: '2028-02-01' }],
      terms: [
        {
          employeeId: 'a',
          effectiveDate: '2028-02-01',
          hourlyRate: null,
          monthlySalary: '7500000',
          overtimeRate: '50000',
          fixedAllowance: null,
          weeklySchedule,
        },
      ],
      attendance: [
        {
          id: 'leave',
          employeeId: 'a',
          shiftId: null,
          day: '2028-02-01',
          kind: 'unpaid_leave',
          plannedStart: null,
          plannedEnd: null,
          actualStart: null,
          actualEnd: null,
          unpaidBreaks: [],
        },
      ],
    }
    expect(calculateMonthlyPayroll(input).employees[0].payable).toBe(7200000)
    const sundayLeave = { ...input, attendance: input.attendance.map((item) => ({ ...item, day: '2028-02-06' })) }
    expect(calculateMonthlyPayroll(sundayLeave).employees[0].payable).toBe(7200000)
  })
  it('330 phút ở mức 40.000 và hệ số lễ ba lần thành 660.000', () => {
    const input: PayrollInput = {
      ...initial,
      month: '2027-01',
      holidays: [{ day: '2027-01-01', multiplier: '3' }],
      attendance: [
        {
          id: 'x',
          employeeId: 'a',
          shiftId: 's',
          day: '2026-12-31',
          kind: 'shift',
          plannedStart: '2026-12-31T22:00:00+07:00',
          plannedEnd: '2027-01-01T06:00:00+07:00',
          actualStart: '2026-12-31T22:15:00+07:00',
          actualEnd: '2027-01-01T05:40:00+07:00',
          unpaidBreaks: [],
        },
      ],
    }
    expect(calculateMonthlyPayroll(input).employees[0].payable).toBe(660000)
  })
})

describe('thay lịch chuẩn', () => {
  it('đổi lịch trong tháng, cùng mức lương và làm đủ vẫn giữ nguyên lương tháng', () => {
    const sixDays = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [
        String(i),
        i === 0 ? null : { start: '08:00', end: '17:00', breakMinutes: 60 },
      ]),
    )
    const fiveDays = { ...sixDays, '6': null }
    const base = {
      employeeId: 'a',
      hourlyRate: null,
      monthlySalary: '7500000',
      overtimeRate: '50000',
      fixedAllowance: null,
    }
    const input: PayrollInput = {
      ...initial,
      month: '2028-02',
      employees: [{ ...employee, group: 'housekeeping', startDate: '2028-02-01' }],
      terms: [
        { ...base, effectiveDate: '2028-02-01', weeklySchedule: sixDays },
        { ...base, effectiveDate: '2028-02-15', weeklySchedule: fiveDays },
      ],
    }
    const payroll = calculateMonthlyPayroll(input)
    expect(payroll.missing).toEqual([])
    expect(payroll.employees[0].payable).toBe(7500000)
  })
  it('chặn kỳ có ca CSKH thiếu giờ ra', () => {
    const input: PayrollInput = {
      ...initial,
      shifts: [
        {
          id: 's',
          employeeId: 'a',
          startsAt: '2026-12-01T08:00:00+07:00',
          endsAt: '2026-12-01T17:00:00+07:00',
          deletedAt: null,
        },
      ],
      attendance: [
        {
          id: 'x',
          employeeId: 'a',
          shiftId: 's',
          day: '2026-12-01',
          kind: 'shift',
          plannedStart: '2026-12-01T08:00:00+07:00',
          plannedEnd: '2026-12-01T17:00:00+07:00',
          actualStart: '2026-12-01T08:00:00+07:00',
          actualEnd: null,
          unpaidBreaks: [],
        },
      ],
    }
    expect(calculateMonthlyPayroll(input).missing).toHaveLength(1)
  })
})
