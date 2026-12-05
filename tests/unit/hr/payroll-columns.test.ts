import { describe, expect, it } from 'vitest'
import { calculateMonthlyPayroll } from '@/modules/hr-payroll/domain/payroll'
import { toPayrollColumns } from '@/modules/hr-payroll/domain/payroll-columns'
import { payrollSource, payrollSourceHref } from '@/modules/hr-payroll/domain/payroll-source'

const lines = (amounts: Record<string, number>) => Object.entries(amounts).map(([kind, amount]) => ({ kind, amount }))
const total = (columns: Record<string, number>) => Object.values(columns).reduce((sum, value) => sum + value, 0)

describe('cột bảng lương', () => {
  it('gom đúng hai dòng mẫu', () => {
    const a = toPayrollColumns(
      lines({
        base: 7500000,
        fixed_allowance: 500000,
        overtime: 80000,
        unpaid_leave: -300000,
        advance: -1000000,
      }),
    )
    const b = toPayrollColumns(
      lines({ shift: 5420000, paid_leave: 320000, allowance: 200000, violation: -50000, advance: -500000 }),
    )
    expect(a).toEqual({
      work: 7500000,
      allowance: 500000,
      overtime: 80000,
      bonus: 0,
      adjustment: 0,
      deduction: -300000,
      insurance: 0,
      reimbursement: 0,
      advance: -1000000,
    })
    expect(b).toEqual({
      work: 5740000,
      allowance: 0,
      overtime: 0,
      bonus: 0,
      adjustment: 200000,
      deduction: -50000,
      insurance: 0,
      reimbursement: 0,
      advance: -500000,
    })
    expect(total(a)).toBe(6780000)
    expect(total(b)).toBe(5390000)
  })

  it('điều chỉnh trừ nằm ở cột điều chỉnh và giảm số còn trả', () => {
    const payroll = calculateMonthlyPayroll({
      month: '2026-12',
      employees: [{ id: 'a', fullName: 'An', group: 'customer_service', startDate: '2026-01-01', endDate: null }],
      terms: [],
      shifts: [],
      attendance: [],
      holidays: [],
      adjustments: [
        { id: 'x', employeeId: 'a', day: '2026-12-01', kind: 'allowance', amount: '400000.00', description: 'Cộng' },
        { id: 'y', employeeId: 'a', day: '2026-12-02', kind: 'allowance', amount: '-100000.00', description: 'Trừ' },
      ],
      advances: [],
    })
    expect(toPayrollColumns(payroll.employees[0].lines).adjustment).toBe(300000)
    expect(payroll.employees[0].payable).toBe(300000)
  })
  it('hiển thị BHXH thành cột riêng và trừ vào tổng', () => {
    const columns = toPayrollColumns(lines({ base: 1000000, social_insurance: -150000 }))
    expect(columns.insurance).toBe(-150000)
    expect(columns.deduction).toBe(0)
    expect(total(columns)).toBe(850000)
  })

  it('thưởng ghi tay nằm ở cột thưởng và cộng vào số còn trả', () => {
    const payroll = calculateMonthlyPayroll({
      month: '2026-12',
      employees: [{ id: 'a', fullName: 'An', group: 'customer_service', startDate: '2026-01-01', endDate: null }],
      terms: [],
      shifts: [],
      attendance: [],
      holidays: [],
      adjustments: [
        { id: 'x', employeeId: 'a', day: '2026-12-01', kind: 'bonus', amount: '200000.00', description: 'Thưởng' },
      ],
      advances: [],
    })
    expect(toPayrollColumns(payroll.employees[0].lines).bonus).toBe(200000)
    expect(payroll.employees[0].payable).toBe(200000)
  })

  it('loại dòng chưa xếp cột phải báo lỗi', () => {
    expect(() => toPayrollColumns([{ kind: 'moi', amount: 1 }])).toThrow('moi')
  })

  it('tổng cột bằng số còn trả của bảng lương đã tính', () => {
    const payroll = calculateMonthlyPayroll({
      month: '2026-12',
      employees: [{ id: 'a', fullName: 'An', group: 'customer_service', startDate: '2026-01-01', endDate: null }],
      terms: [],
      shifts: [],
      attendance: [],
      holidays: [],
      adjustments: [
        { id: 'x', employeeId: 'a', day: '2026-12-01', kind: 'allowance', amount: '400000', description: 'Phụ cấp' },
        { id: 'y', employeeId: 'a', day: '2026-12-02', kind: 'violation', amount: '50000', description: 'Vi phạm' },
      ],
      advances: [{ id: '1', employeeId: 'a', paidOn: '2026-12-01', startMonth: '2026-12', remaining: '100000' }],
    })
    for (const employee of payroll.employees) expect(total(toPayrollColumns(employee.lines))).toBe(employee.payable)
  })
})

describe('trang gốc của dòng lương', () => {
  it('dẫn đúng trang; thưởng và điều chỉnh không có liên kết, tăng ca về trang Tăng ca', () => {
    expect(payrollSourceHref(payrollSource('base')!, 'a', '2026-12')).toBe('/hr/a')
    expect(payrollSourceHref(payrollSource('violation')!, 'a', '2026-12')).toBe('/hr/violations?month=2026-12')
    expect(payrollSourceHref(payrollSource('advance')!, 'a', '2026-11')).toBe('/hr/advances?month=2026-11')
    expect(payrollSourceHref(payrollSource('overtime')!, 'a', '2026-12')).toBe('/hr/overtime?month=2026-12')
    expect(payrollSource('bonus')).toBeNull()
    expect(payrollSource('allowance')).toBeNull()
  })
})

describe('buồng phòng theo số ngày nghỉ mỗi tháng', () => {
  const day = { start: '08:00', end: '17:00', breakMinutes: 60 }
  const calculate = (offDays: number, noNotice = false) =>
    calculateMonthlyPayroll({
      month: '2026-11',
      employees: [{ id: 'a', fullName: 'An', group: 'housekeeping', startDate: '2026-01-01', endDate: null }],
      terms: [
        {
          employeeId: 'a',
          effectiveDate: '2026-01-01',
          hourlyRate: null,
          monthlySalary: '7800000',
          overtimeRate: null,
          fixedAllowance: null,
          monthlyDaysOff: 4,
          weeklySchedule: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), day])),
        },
      ],
      shifts: [],
      attendance: Array.from({ length: offDays }, (_, i) => ({
        id: `l${i}`,
        employeeId: 'a',
        shiftId: null,
        day: `2026-11-${String(i + 2).padStart(2, '0')}`,
        kind: 'unpaid_leave',
        noNotice,
        plannedStart: null,
        plannedEnd: null,
        actualStart: null,
        actualEnd: null,
        unpaidBreaks: [],
      })),
      holidays: [],
      adjustments: [],
      advances: [],
    }).employees[0]

  it('nghỉ không báo trước tính là hai ngày nghỉ', () => {
    expect(calculate(3, true).payable).toBe(7200000)
  })

  it('nghỉ ít thì cộng, nghỉ quá thì trừ, tất cả ở cột lương công', () => {
    for (const [off, expected] of [
      [2, 8400000],
      [4, 7800000],
      [6, 7200000],
    ]) {
      const employee = calculate(off)
      expect(employee.payable).toBe(expected)
      expect(toPayrollColumns(employee.lines)).toMatchObject({ work: expected, deduction: 0 })
    }
  })
})

describe('nghỉ không báo trước', () => {
  it('CSKH mất ca đó và bị phạt hai lần lương của ca, vào cột Trừ', () => {
    const [employee] = calculateMonthlyPayroll({
      month: '2026-11',
      employees: [{ id: 'b', fullName: 'Bình', group: 'customer_service', startDate: '2026-01-01', endDate: null }],
      terms: [
        {
          employeeId: 'b',
          effectiveDate: '2026-01-01',
          hourlyRate: '40000',
          monthlySalary: null,
          overtimeRate: null,
          fixedAllowance: null,
          weeklySchedule: null,
        },
      ],
      shifts: [],
      attendance: [
        {
          id: 'x',
          employeeId: 'b',
          shiftId: 's',
          day: '2026-11-02',
          kind: 'unpaid_leave',
          noNotice: true,
          plannedStart: '2026-11-02T08:00:00+07:00',
          plannedEnd: '2026-11-02T16:00:00+07:00',
          actualStart: null,
          actualEnd: null,
          unpaidBreaks: [],
        },
      ],
      holidays: [],
      adjustments: [],
      advances: [],
    }).employees
    expect(toPayrollColumns(employee.lines)).toMatchObject({ work: 0, deduction: -640000 })
  })
})

describe('diễn giải phụ cấp', () => {
  it('nằm trong dòng phụ cấp cố định của bảng lương', () => {
    const day = { start: '08:00', end: '17:00', breakMinutes: 60 }
    const payroll = calculateMonthlyPayroll({
      month: '2026-12',
      employees: [{ id: 'a', fullName: 'An', group: 'housekeeping', startDate: '2026-01-01', endDate: null }],
      terms: [
        {
          employeeId: 'a',
          effectiveDate: '2026-01-01',
          hourlyRate: null,
          monthlySalary: '7500000',
          overtimeRate: null,
          fixedAllowance: '500000',
          allowanceNote: 'Xăng xe',
          weeklySchedule: Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), day])),
        },
      ],
      shifts: [],
      attendance: [],
      holidays: [],
      adjustments: [],
      advances: [],
    })
    expect(payroll.employees[0].lines.find((line) => line.kind === 'fixed_allowance')?.description).toBe(
      'Phụ cấp cố định: Xăng xe',
    )
  })
})
