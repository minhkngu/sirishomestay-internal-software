import { describe, expect, it } from 'vitest'
import { calculateDisbursement } from '@/modules/hr-payroll/domain/disbursement'

describe('thực chi lương', () => {
  it('tính số tiền cần chi sau khoản giữ lại và các lần đã chi', () => {
    expect(calculateDisbursement({ due: 1000000, retained: 200000, paid: 300000 })).toEqual({
      remaining: 500000,
      outstanding: 700000,
    })
  })
  it('thể hiện chi vượt để đối soát và từ chối số âm', () => {
    expect(calculateDisbursement({ due: 100, retained: 0, paid: 120 })).toEqual({ remaining: -20, outstanding: -20 })
    expect(() => calculateDisbursement({ due: 100, retained: -1, paid: 0 })).toThrow()
    expect(calculateDisbursement({ due: -100, retained: 0, paid: 0 })).toEqual({ remaining: -100, outstanding: -100 })
  })

  it('ca nghiệm thu: phải trả 10 triệu, đã trả 7 triệu, giữ lại 2 triệu thì còn xử lý 1 triệu, tổng chưa trả 3 triệu', () => {
    expect(calculateDisbursement({ due: 10_000_000, retained: 2_000_000, paid: 7_000_000 })).toEqual({
      remaining: 1_000_000,
      outstanding: 3_000_000,
    })
  })
})
