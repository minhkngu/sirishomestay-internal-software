import { describe, expect, it } from 'vitest'
import { toPayrollDisplay } from '@/modules/hr-payroll/domain/payroll-display'
import type { PayrollDraft } from '@/modules/hr-payroll/domain/payroll'

describe('dữ liệu hiển thị bảng lương', () => {
  it('giữ khoản ứng và mức vi phạm để đối soát, không gửi chi tiết công và lịch', () => {
    const draft: PayrollDraft = {
      month: '2026-12',
      total: 100,
      missing: [],
      employees: [],
      evidence: {
        month: '2026-12',
        terms: [],
        holidays: [],
        shifts: [
          { id: 'secret-shift', employeeId: 'a', startsAt: '2026-12-01', endsAt: '2026-12-02', deletedAt: null },
        ],
        attendance: [
          {
            id: 'secret-attendance',
            employeeId: 'a',
            shiftId: null,
            day: '2026-12-01',
            kind: 'unpaid_leave',
            plannedStart: null,
            plannedEnd: null,
            actualStart: null,
            actualEnd: null,
            unpaidBreaks: [],
          },
        ],
        adjustments: [
          {
            id: 'adjustment',
            employeeId: 'a',
            day: '2026-12-01',
            kind: 'violation',
            amount: '0',
            ruleAmountSnapshot: '100',
            description: 'Vi phạm',
          },
          {
            id: 'future-adjustment',
            employeeId: 'a',
            day: '2027-01-01',
            kind: 'violation',
            amount: '500',
            ruleAmountSnapshot: '500',
            description: 'Sau kỳ',
          },
        ],
        advances: [
          { id: 'advance', employeeId: 'a', paidOn: '2026-12-01', startMonth: '2026-12', remaining: '20' },
          { id: 'later-paid', employeeId: 'a', paidOn: '2027-01-01', startMonth: '2026-12', remaining: '30' },
          { id: 'later-start', employeeId: 'a', paidOn: '2026-12-01', startMonth: '2027-01', remaining: '40' },
        ],
      },
    }
    const display = toPayrollDisplay(draft)
    expect(display.payroll).not.toHaveProperty('evidence')
    expect(display.advances).toEqual([{ id: 'advance', employeeId: 'a', paidOn: '2026-12-01', remaining: '20' }])
    expect(display.violations).toEqual([{ id: 'adjustment', ruleAmountSnapshot: '100' }])
    expect(JSON.stringify(display)).not.toContain('secret-attendance')
    expect(JSON.stringify(display)).not.toContain('secret-shift')
  })

  it('đổi mã ca thành ngày và đổi định dạng ngày trong câu', () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const display = toPayrollDisplay({
      month: '2026-12',
      total: 0,
      missing: [`An: Ca ${id} chưa có chấm công`],
      employees: [],
      evidence: {
        month: '2026-12',
        terms: [],
        holidays: [],
        attendance: [],
        adjustments: [],
        advances: [],
        shifts: [
          {
            id,
            employeeId: 'a',
            startsAt: '2026-12-05T22:00:00+07:00',
            endsAt: '2026-12-06T06:00:00+07:00',
            deletedAt: null,
          },
        ],
      },
    })
    expect(display.payroll.missing).toEqual(['An: Ca ngày 05/12/2026 chưa có chấm công'])
  })
})
