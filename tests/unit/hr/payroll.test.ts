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
  it('cộng các phụ cấp cố định riêng của nhân viên CSKH', () => {
    const input: PayrollInput = {
      ...initial,
      terms: [
        {
          ...terms('2026-01-01', '40000'),
          fixedAllowance: '500000',
          fixedAllowances: [
            { name: 'Ăn trưa', amount: '300000' },
            { name: 'Xăng xe', amount: '200000' },
          ],
        },
      ],
    }
    const result = calculateMonthlyPayroll(input).employees[0]
    expect(
      result.lines.filter((line) => line.kind === 'fixed_allowance').map((line) => [line.description, line.amount]),
    ).toEqual([
      ['Ăn trưa', 300000],
      ['Xăng xe', 200000],
    ])
    expect(result.payable).toBe(500000)
  })
  it('chia tiền lẻ giữa nhiều phụ cấp mà không tạo khoản âm', () => {
    const fixedAllowances = Array.from({ length: 50 }, (_, i) => ({ name: `Khoản ${i}`, amount: '2' }))
    const input: PayrollInput = {
      ...initial,
      employees: [{ ...employee, startDate: '2026-12-20' }],
      terms: [{ ...terms('2026-01-01', '40000'), fixedAllowance: '100', fixedAllowances }],
    }
    const lines = calculateMonthlyPayroll(input).employees[0].lines.filter((line) => line.kind === 'fixed_allowance')
    expect(lines.every((line) => line.amount >= 0)).toBe(true)
    expect(lines.reduce((sum, line) => sum + line.amount, 0)).toBe(39)
  })
  it('trừ BHXH theo mức hiệu lực cuối tháng và chỉ áp dụng khi nhân viên còn làm trong tháng', () => {
    const input: PayrollInput = {
      ...initial,
      terms: [{ ...terms('2026-01-01', '40000'), socialInsurance: '350000' }],
      adjustments: [
        { id: 'bonus', employeeId: 'a', day: '2026-12-01', kind: 'bonus', amount: '1000000', description: 'Thưởng' },
      ],
    }
    const result = calculateMonthlyPayroll(input).employees[0]
    expect(result.lines).toContainEqual(expect.objectContaining({ kind: 'social_insurance', amount: -350000 }))
    expect(result.payable).toBe(650000)
    expect(
      calculateMonthlyPayroll({
        ...input,
        employees: [{ ...employee, endDate: '2026-11-30' }],
      }).employees[0].lines.some((line) => line.kind === 'social_insurance'),
    ).toBe(false)
  })
  it('tính BHXH bằng 8% lương căn cứ và không cộng khoản nhập cũ', () => {
    const input: PayrollInput = {
      ...initial,
      terms: [{ ...terms('2026-01-01', '40000'), insuranceSalary: '5000000', socialInsurance: '350000' }],
    }
    const lines = calculateMonthlyPayroll(input).employees[0].lines.filter((line) => line.kind === 'social_insurance')
    expect(lines).toHaveLength(1)
    expect(lines[0].amount).toBe(-400000)
  })
  it('tính đơn giá riêng của mẫu ca theo giờ thực tế và dùng đơn giá mặc định khi chưa đặt', () => {
    const shift = {
      id: 's',
      employeeId: 'a',
      startsAt: '2026-12-03T08:00:00+07:00',
      endsAt: '2026-12-03T17:00:00+07:00',
      deletedAt: null,
      templateId: 'morning',
    }
    const record = {
      id: 'r',
      employeeId: 'a',
      shiftId: 's',
      day: '2026-12-03',
      kind: 'shift',
      plannedStart: shift.startsAt,
      plannedEnd: shift.endsAt,
      actualStart: '2026-12-03T09:00:00+07:00',
      actualEnd: shift.endsAt,
      unpaidBreaks: [],
    }
    const input: PayrollInput = {
      ...initial,
      shifts: [shift],
      attendance: [record],
      terms: [{ ...terms('2026-01-01', '40000'), shiftHourlyRates: { morning: '50000' } }],
    }
    expect(calculateMonthlyPayroll(input).employees[0].payable).toBe(400000)
    expect(calculateMonthlyPayroll({ ...input, terms: [terms('2026-01-01', '40000')] }).employees[0].payable).toBe(
      320000,
    )
  })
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
  it('liệt kê từng khoản phụ cấp và giữ tổng đã tính', () => {
    const schedule = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [String(i), { start: '08:00', end: '17:00', breakMinutes: 60 }]),
    )
    const input: PayrollInput = {
      ...initial,
      employees: [{ ...employee, group: 'housekeeping' }],
      terms: [
        {
          ...terms('2026-01-01', '0'),
          monthlySalary: '7500000',
          weeklySchedule: schedule,
          monthlyDaysOff: 4,
          fixedAllowance: '500000',
          fixedAllowances: [
            { name: 'Ăn trưa', amount: '300000' },
            { name: 'Xăng xe', amount: '200000' },
          ],
        },
      ],
    }
    const allowance = calculateMonthlyPayroll(input).employees[0].lines.filter(
      (line) => line.kind === 'fixed_allowance',
    )
    expect(allowance.map((line) => [line.description, line.amount])).toEqual([
      ['Ăn trưa', 300000],
      ['Xăng xe', 200000],
    ])
  })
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

describe('buồng phòng chưa có mức lương', () => {
  it('chưa có mức lương nào thì không tính và không báo thiếu từng ngày', () => {
    const input: PayrollInput = {
      ...initial,
      employees: [{ ...employee, group: 'housekeeping' }],
      terms: [],
    }
    const result = calculateMonthlyPayroll(input)
    expect(result.employees[0].missing).toEqual([])
    expect(result.missing).toEqual([])
    expect(result.employees[0].payable).toBe(0)
  })
  it('đã có mức lương nhưng thiếu ở một số ngày thì vẫn báo thiếu', () => {
    const input: PayrollInput = {
      ...initial,
      employees: [{ ...employee, group: 'housekeeping' }],
      terms: [{ ...terms('2026-12-20', '0'), monthlySalary: '9000000', weeklySchedule: null }],
    }
    const missing = calculateMonthlyPayroll(input).employees[0].missing
    expect(missing).toContain('Thiếu mức lương ngày 2026-12-10')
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

describe('đơn giá tăng ca buồng phòng theo tháng', () => {
  const schedule = Object.fromEntries(
    Array.from({ length: 7 }, (_, i) => [String(i), { start: '08:00', end: '17:00', breakMinutes: 60 }]),
  )
  const overtime = (start: string, end: string) => ({
    id: 'extra',
    employeeId: 'a',
    shiftId: null,
    day: start.slice(0, 10),
    kind: 'overtime',
    plannedStart: null,
    plannedEnd: null,
    actualStart: start,
    actualEnd: end,
    unpaidBreaks: [],
  })
  const input: PayrollInput = {
    ...initial,
    employees: [{ ...employee, group: 'housekeeping' }],
    terms: [
      {
        ...terms('2026-01-01', '0'),
        hourlyRate: null,
        monthlySalary: '7500000',
        overtimeRate: '99999',
        monthlyDaysOff: 4,
        weeklySchedule: schedule,
      },
    ],
    attendance: [overtime('2026-12-02T18:00:00+07:00', '2026-12-02T20:00:00+07:00')],
  }
  it('phân biệt ngày nghỉ thực tế với số ngày tính do không báo trước', () => {
    const leave = {
      ...overtime('2026-12-03T08:00:00+07:00', '2026-12-03T17:00:00+07:00'),
      kind: 'unpaid_leave',
      noNotice: true,
    }
    const result = calculateMonthlyPayroll({ ...input, attendance: [leave] }).employees[0]
    expect(result.leaveSummary).toEqual({ allowance: 4, actualDays: 1, countedDays: 2 })
  })
  it('tự tính công lễ theo lịch chuẩn và không tính khi nhân viên nghỉ', () => {
    const holiday = { day: '2026-12-03', multiplier: '2' }
    const withHoliday = { ...input, attendance: [], holidays: [holiday] }
    const result = calculateMonthlyPayroll(withHoliday).employees[0]
    expect(result.lines.filter((line) => line.kind === 'holiday')).toEqual([
      expect.objectContaining({
        description: 'Làm ngày lễ 2026-12-03 (lịch chuẩn)',
        amount: 483871,
        minutes: 480,
        multiplier: '2',
      }),
    ])
    const leave = { ...overtime('2026-12-03T08:00:00+07:00', '2026-12-03T17:00:00+07:00'), kind: 'unpaid_leave' }
    const absent = calculateMonthlyPayroll({ ...withHoliday, attendance: [leave] }).employees[0]
    expect(absent.lines.some((line) => line.kind === 'holiday')).toBe(false)
    expect(absent.holidayLeaveDays).toEqual(['2026-12-03'])
  })
  it('bỏ qua bản ghi làm lễ thủ công cũ, vẫn tính theo lịch chuẩn', () => {
    const holiday = { day: '2026-12-03', multiplier: '2' }
    const manual = { ...overtime('2026-12-03T08:00:00+07:00', '2026-12-03T12:00:00+07:00'), kind: 'holiday_work' }
    const result = calculateMonthlyPayroll({ ...input, holidays: [holiday], attendance: [manual] }).employees[0]
    expect(result.lines.filter((line) => line.kind === 'holiday')).toEqual([
      expect.objectContaining({ amount: 483871, minutes: 480, description: 'Làm ngày lễ 2026-12-03 (lịch chuẩn)' }),
    ])
  })
  it('ca qua đêm chỉ nhân hệ số phần giờ thuộc ngày lễ', () => {
    const night = { start: '22:00', end: '06:00', breakMinutes: 0 }
    const result = calculateMonthlyPayroll({
      ...input,
      terms: input.terms.map((term) => ({
        ...term,
        weeklySchedule: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), night])),
      })),
      attendance: [],
      holidays: [{ day: '2026-12-03', multiplier: '2' }],
    }).employees[0]
    expect(result.lines.filter((line) => line.kind === 'holiday').map((line) => line.minutes)).toEqual([360, 120])
    expect(result.missing).toEqual([])
  })
  it('tính công lễ theo giờ thực tế nếu có ghi lệch giờ', () => {
    const holiday = { day: '2026-12-03', multiplier: '2' }
    const variance = {
      ...overtime('2026-12-03T09:00:00+07:00', '2026-12-03T17:00:00+07:00'),
      kind: 'variance',
      plannedStart: '2026-12-03T08:00:00+07:00',
      plannedEnd: '2026-12-03T17:00:00+07:00',
      plannedBreaks: [{ start: '2026-12-03T12:00:00+07:00', end: '2026-12-03T13:00:00+07:00' }],
    }
    const result = calculateMonthlyPayroll({ ...input, holidays: [holiday], attendance: [variance] }).employees[0]
    expect(result.lines.find((line) => line.kind === 'holiday')).toMatchObject({ minutes: 420, amount: 423387 })
  })
  it('chia lương tháng cho số ngày của tháng và giờ làm sau nghỉ giữa ca', () => {
    const line = calculateMonthlyPayroll(input).employees[0].lines.find((item) => item.kind === 'overtime')
    expect(line).toMatchObject({ amount: 60484, minutes: 120, hourlyRate: '30241.94' })
  })
  it('tính từng tháng với số ngày tháng khác nhau', () => {
    const line = calculateMonthlyPayroll({
      ...input,
      month: '2027-02',
      attendance: [overtime('2027-02-02T18:00:00+07:00', '2027-02-02T20:00:00+07:00')],
    }).employees[0].lines.find((item) => item.kind === 'overtime')
    expect(line).toMatchObject({ amount: 66964, hourlyRate: '33482.14' })
  })
  it('dùng đúng số ngày cho tháng 29 và 30 ngày', () => {
    for (const [month, amount] of [
      ['2028-02', 64655],
      ['2027-04', 62500],
    ] as const) {
      const date = `${month}-02`
      const line = calculateMonthlyPayroll({
        ...input,
        month,
        attendance: [overtime(`${date}T18:00:00+07:00`, `${date}T20:00:00+07:00`)],
      }).employees[0].lines.find((item) => item.kind === 'overtime')
      expect(line?.amount).toBe(amount)
    }
  })
  it('ca qua tháng tách theo số ngày và mức lương có hiệu lực', () => {
    const overnight = overtime('2026-12-31T23:00:00+07:00', '2027-01-01T01:00:00+07:00')
    const changed = { ...input.terms[0], effectiveDate: '2027-01-01', monthlySalary: '8100000' }
    const data = { ...input, terms: [...input.terms, changed], attendance: [overnight] }
    const december = calculateMonthlyPayroll(data).employees[0].lines.filter((item) => item.kind === 'overtime')
    const january = calculateMonthlyPayroll({ ...data, month: '2027-01' }).employees[0].lines.filter(
      (item) => item.kind === 'overtime',
    )
    expect(december.map((line) => line.amount)).toEqual([30242])
    expect(january.map((line) => line.amount)).toEqual([32661])
  })
  it('lịch cũ dùng số ngày công theo lịch tuần, không dùng đơn giá cũ', () => {
    const weekdays = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [
        String(i),
        i === 0 || i === 6 ? null : { start: '08:00', end: '17:00', breakMinutes: 60 },
      ]),
    )
    const line = calculateMonthlyPayroll({
      ...input,
      terms: [{ ...input.terms[0], monthlyDaysOff: null, weeklySchedule: weekdays }],
    }).employees[0].lines.find((item) => item.kind === 'overtime')
    expect(line).toMatchObject({ amount: 81522, minutes: 120 })
  })
  it('lịch cũ tăng ca ngày nghỉ vẫn dùng số giờ chuẩn nhất quán trong tuần', () => {
    const weekdays = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [
        String(i),
        i === 0 || i === 6 ? null : { start: '08:00', end: '17:00', breakMinutes: 60 },
      ]),
    )
    const line = calculateMonthlyPayroll({
      ...input,
      terms: [{ ...input.terms[0], monthlyDaysOff: null, weeklySchedule: weekdays }],
      attendance: [overtime('2026-12-06T18:00:00+07:00', '2026-12-06T20:00:00+07:00')],
    }).employees[0].lines.find((item) => item.kind === 'overtime')
    expect(line).toMatchObject({ amount: 81522 })
  })
  it('thiếu lịch chuẩn không tự lấy đơn giá tăng ca cũ', () => {
    const payroll = calculateMonthlyPayroll({ ...input, terms: [{ ...input.terms[0], weeklySchedule: null }] })
    expect(payroll.employees[0].lines.filter((item) => item.kind === 'overtime')).toHaveLength(0)
    expect(payroll.missing.length).toBeGreaterThan(0)
  })
})

describe('tỷ lệ BHXH chỉnh được', () => {
  const run = (socialInsuranceRate?: string) =>
    calculateMonthlyPayroll({
      ...initial,
      terms: [{ ...terms('2026-01-01', '40000'), insuranceSalary: '5000000', socialInsuranceRate }],
    }).employees[0].lines.find((line) => line.kind === 'social_insurance')
  it('mặc định 8% khi mức lương không ghi tỷ lệ', () => {
    expect(run()).toMatchObject({ amount: -400000, percent: '8' })
  })
  it('tính theo tỷ lệ của mức lương', () => {
    expect(run('10.50')).toMatchObject({ amount: -525000, percent: '10.5', description: 'BHXH (10.5% lương căn cứ)' })
  })
})

describe('tăng ca CSKH theo giá của ca trùng giờ', () => {
  const overtime = (start: string, end: string, hourlyRate: string | null = null) =>
    calculateMonthlyPayroll({
      month: '2026-12',
      employees: [{ id: 'a', fullName: 'An', group: 'customer_service', startDate: '2026-01-01', endDate: null }],
      terms: [
        {
          employeeId: 'a',
          effectiveDate: '2026-01-01',
          hourlyRate,
          shiftHourlyRates: { ngay: '44000', dem: '35000' },
          monthlySalary: null,
          overtimeRate: null,
          fixedAllowance: null,
          weeklySchedule: null,
        },
      ],
      shifts: [],
      shiftTemplates: [
        { id: 'ngay', startTime: '09:00', endTime: '18:00' },
        { id: 'dem', startTime: '18:00', endTime: '03:00' },
      ],
      attendance: [
        {
          id: 'ot',
          employeeId: 'a',
          shiftId: null,
          day: '2026-12-10',
          kind: 'overtime',
          plannedStart: null,
          plannedEnd: null,
          actualStart: `2026-12-10T${start}:00+07:00`,
          actualEnd: `2026-12-10T${end}:00+07:00`,
          unpaidBreaks: [],
        },
      ],
      holidays: [],
      adjustments: [],
      advances: [],
    })
      .employees[0].lines.filter((line) => line.kind === 'overtime')
      .map((line) => [line.hourlyRate, line.minutes, line.amount])

  it('cắt tại giờ đổi ca', () => {
    expect(overtime('17:00', '19:00')).toEqual([
      ['44000', 60, 44000],
      ['35000', 60, 35000],
    ])
  })

  it('giờ ngoài mọi khung dùng đơn giá mặc định, không có thì theo ca vừa qua', () => {
    expect(overtime('04:00', '05:00', '30000')).toEqual([['30000', 60, 30000]])
    expect(overtime('04:00', '05:00')).toEqual([['35000', 60, 35000]])
  })
})
