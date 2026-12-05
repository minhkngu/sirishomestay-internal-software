import { describe, expect, it } from 'vitest'
import { payrollLineDetails } from '@/modules/hr-payroll/ui/payroll-line-details'

describe('diễn giải khoản lương', () => {
  it('ghi giờ thực tế, thời lượng, đơn giá và hệ số ngày lễ', () => {
    expect(payrollLineDetails({
      kind: 'holiday', description: 'Ca', amount: 640000, minutes: 480,
      actualStart: '2026-11-20T01:00:00Z', actualEnd: '2026-11-20T09:00:00Z',
      hourlyRate: '40000', multiplier: '2',
    })).toEqual(['Ca thực tế 08:00–16:00', 'Giờ tính lương: 8 giờ × 40.000 ₫/giờ × hệ số 2'])
  })
  it('phân biệt ca dự kiến bị phạt và đơn giá tăng ca xấp xỉ', () => {
    expect(payrollLineDetails({ kind: 'no_notice_penalty', amount: -640000, description: '', minutes: 480, hourlyRate: '40000', multiplier: '2' }))
      .toEqual(['Ca dự kiến: 8 giờ × 40.000 ₫/giờ × hệ số 2'])
    expect(payrollLineDetails({ kind: 'overtime', amount: 1, description: '', minutes: 1, hourlyRate: '34722.22', hourlyRateApproximate: true }))
      .toEqual(['Giờ tính lương: 1 phút × ≈ 34.722,22 ₫/giờ'])
    expect(payrollLineDetails({ kind: 'overtime', amount: 59524, description: '', minutes: 120, hourlyRate: '29761.90', hourlyRateApproximate: true, calculationBasis: '7500000', calculationDivisor: 15120 }, { concise: true }))
      .toEqual(['2 giờ × ≈ 29.761,9 ₫/giờ'])
  })
  it('ghi căn cứ tính nghỉ vượt và BHXH', () => {
    expect(payrollLineDetails({ kind: 'extra_leave', amount: -1, description: '', calculationBasis: '7500000', calculationDivisor: 27 }))
      .toEqual(['7.500.000 ₫ ÷ 27 ngày công chuẩn'])
    expect(payrollLineDetails({ kind: 'social_insurance', amount: -400000, description: '', calculationBasis: '5000000' }))
      .toEqual(['Lương căn cứ 5.000.000 ₫ × 8%'])
  })
})
