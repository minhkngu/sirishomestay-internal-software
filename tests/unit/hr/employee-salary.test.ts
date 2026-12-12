import { describe, expect, it } from 'vitest'
import { currentSalary } from '@/modules/hr/domain/employee-salary'

const terms = ['2026-06-01', '2026-01-01', '2027-01-01'].map((effectiveDate) => ({ effectiveDate }))

describe('mức lương đang áp dụng', () => {
  it('lấy mức mới nhất đã tới ngày, chưa tới thì lấy mức sắp áp dụng', () => {
    expect(currentSalary(terms, '2026-12-02')?.effectiveDate).toBe('2026-06-01')
    expect(currentSalary(terms, '2025-12-31')?.effectiveDate).toBe('2026-01-01')
    expect(currentSalary([], '2026-12-02')).toBeUndefined()
  })
})
