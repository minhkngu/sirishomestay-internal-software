import { describe, expect, it } from 'vitest'
import { payrollLineDetails, summarizeOvertime, summarizeShifts } from '@/modules/hr-payroll/ui/payroll-line-details'

describe('diễn giải khoản lương', () => {
  it('ghi giờ thực tế, thời lượng, đơn giá và hệ số ngày lễ', () => {
    expect(
      payrollLineDetails({
        kind: 'holiday',
        description: 'Ca',
        amount: 640000,
        minutes: 480,
        actualStart: '2026-11-20T01:00:00Z',
        actualEnd: '2026-11-20T09:00:00Z',
        hourlyRate: '40000',
        multiplier: '2',
      }),
    ).toEqual(['Ca thực tế 08:00–16:00', 'Giờ tính lương: 8 giờ × 40.000 ₫/giờ × hệ số 2'])
  })
  it('phân biệt ca dự kiến bị phạt và đơn giá tăng ca xấp xỉ', () => {
    expect(
      payrollLineDetails({
        kind: 'no_notice_penalty',
        amount: -640000,
        description: '',
        minutes: 480,
        hourlyRate: '40000',
        multiplier: '2',
      }),
    ).toEqual(['Ca dự kiến: 8 giờ × 40.000 ₫/giờ × hệ số 2'])
    expect(
      payrollLineDetails({
        kind: 'overtime',
        amount: 1,
        description: '',
        minutes: 1,
        hourlyRate: '34722.22',
        hourlyRateApproximate: true,
      }),
    ).toEqual(['Giờ tính lương: 1 phút × ≈ 34.722,22 ₫/giờ'])
    expect(
      payrollLineDetails(
        {
          kind: 'overtime',
          amount: 59524,
          description: '',
          minutes: 120,
          hourlyRate: '29761.90',
          hourlyRateApproximate: true,
          calculationBasis: '7500000',
          calculationDivisor: 15120,
        },
        { concise: true },
      ),
    ).toEqual(['2 giờ × ≈ 29.761,9 ₫/giờ'])
  })
  it('ghi căn cứ tính nghỉ vượt và BHXH', () => {
    expect(
      payrollLineDetails({
        kind: 'extra_leave',
        amount: -1,
        description: '',
        calculationBasis: '7500000',
        calculationDivisor: 31,
      }),
    ).toEqual(['7.500.000 ₫ ÷ 31 ngày'])
    expect(
      payrollLineDetails({ kind: 'social_insurance', amount: -400000, description: '', calculationBasis: '5000000' }),
    ).toEqual(['Lương căn cứ 5.000.000 ₫ × 8%'])
  })
})

describe('gộp ca làm trên phiếu lương', () => {
  it('mỗi ca một dòng, đơn giá chung ghi một lần', () => {
    const shift = (description: string, minutes: number) => ({
      kind: 'shift',
      description,
      amount: minutes * 1000,
      minutes,
      hourlyRate: '60000',
      actualStart: '2026-11-04T01:15:00Z',
      actualEnd: '2026-11-04T09:00:00Z',
    })
    const result = summarizeShifts([shift('Ca 2026-11-04', 450), shift('Ca 2026-11-27 (giờ đêm)', 120)])
    expect(result.duration).toBe('9 giờ 30 phút')
    expect(result.note).toBe('Đơn giá 60.000 ₫/giờ')
    expect(result.rows.map((row) => row.label)).toEqual([
      '04/11 · 08:15–16:00 · 7 giờ 30 phút',
      '27/11 (đêm) · 08:15–16:00 · 2 giờ',
    ])
  })
})

describe('gộp tăng ca trên phiếu lương', () => {
  const part = (day: string, minutes: number, amount: number) => ({
    kind: 'overtime',
    description: `Tăng ca ${day}`,
    minutes,
    amount,
    hourlyRate: '32098.77',
    hourlyRateApproximate: true,
  })
  it('cộng các đoạn cùng ngày và ghi đơn giá chung một lần', () => {
    const result = summarizeOvertime([
      part('01/12/2026', 106, 56708),
      part('02/12/2026', 360, 192593),
      part('02/12/2026', 120, 64198),
    ])
    expect(result.note).toBe('Đơn giá ≈ 32.099 ₫/giờ')
    expect(result.duration).toBe('9 giờ 46 phút')
    expect(result.rows).toEqual([
      { label: '01/12/2026 · 1 giờ 46 phút', amount: 56708, detail: '' },
      { label: '02/12/2026 · 8 giờ', amount: 256791, detail: '' },
    ])
  })
})
