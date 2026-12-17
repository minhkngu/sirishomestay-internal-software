import { describe, expect, it } from 'vitest'
import { buildPayslip } from '@/modules/hr-payroll/ui/payslip-model'
import type { EmployeePayroll } from '@/modules/hr-payroll/domain/payroll'

const link = '[https://vi.du/a?c=1](https://vi.du/a?c=1)'
const violation = (day: string) => ({
  kind: 'violation' as const,
  day,
  amount: -30000,
  description: `gửi thiếu tin nhắn × 1 lần: (hầm lune)  ${link}`,
})
const employee = {
  employeeId: 'a',
  fullName: 'An',
  missing: [],
  gross: 940000,
  payable: 940000,
  lines: [
    { kind: 'shift', description: 'Ca', amount: 1000000, minutes: 480 },
    violation('2026-11-20'),
    violation('2026-11-19'),
  ],
} as unknown as EmployeePayroll

describe('phiếu lương tổng hợp', () => {
  it('bỏ mục trống, gộp vi phạm trùng nội dung và bỏ đường dẫn', () => {
    const { sections } = buildPayslip(employee, 'summary')
    expect(sections.map((section) => section.key)).toEqual(['work', 'deduction'])
    expect(sections[0].rows).toEqual([])
    expect(sections[1].rows).toEqual([
      { label: 'Gửi thiếu tin nhắn (hầm lune) × 2 lần', details: '19–20/11', amount: -60000 },
    ])
  })

  it('bản đầy đủ giữ nguyên từng khoản', () => {
    const { sections } = buildPayslip(employee, 'full')
    expect(sections.find((section) => section.key === 'deduction')?.rows).toHaveLength(2)
    expect(sections.map((section) => section.key)).toContain('bonus')
  })
})
