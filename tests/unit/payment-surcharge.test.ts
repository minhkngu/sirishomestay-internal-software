import { describe, expect, it } from 'vitest'
import { apportion } from '@/domain/money'
import {
  paidExpenseRows,
  payableAmounts,
  requestTotal,
  type RequestData,
} from '@/modules/payments/domain/payment-request'

const data = (amounts: number[], surcharge?: number, type = 'incident') =>
  ({ lines: amounts.map((amount) => ({ type, amount, facilityId: 'f' })), surcharge }) as RequestData

describe('cộng thêm, giảm tổng phiếu chi', () => {
  it('tổng gồm phần cộng hoặc giảm', () => {
    expect(requestTotal(data([100_000, 200_000], 30_000))).toBe(330_000)
    expect(requestTotal(data([100_000, 200_000], -30_000))).toBe(270_000)
  })

  it('chia theo tỷ lệ và cộng lại đúng tổng', () => {
    expect(payableAmounts(data([100_000, 200_000], 30_000))).toEqual([110_000, 220_000])
    const parts = apportion([1, 1, 1], -1)
    expect(parts.reduce((a, b) => a + b, 0)).toBe(2)
  })

  it('mua hàng giữ nguyên từng khoản, phần cộng ghi dòng Thu chi riêng', () => {
    const bought = data([100_000], 20_000, 'purchase')
    expect(payableAmounts(bought)).toEqual([100_000])
    expect(paidExpenseRows(bought)).toEqual([{ facilityId: 'f', amount: 20_000 }])
  })

  it('dòng Thu chi để hoàn tác đúng số đã chia', () => {
    expect(paidExpenseRows(data([100_000, 200_000], 30_000)).map((r) => r.amount)).toEqual([110_000, 220_000])
  })

  it('không có phần cộng giảm thì giữ nguyên số từng khoản', () => {
    expect(payableAmounts(data([100_000, 200_000]))).toEqual([100_000, 200_000])
  })
})
