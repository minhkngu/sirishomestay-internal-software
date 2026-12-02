import { describe, expect, it } from 'vitest'
import { purchaseStatus, summarizePurchase } from '@/modules/purchasing/domain/purchase-state'

describe('tổng hợp mua hàng', () => {
  it('cộng cọc và thanh toán, tính còn thiếu', () => {
    expect(
      summarizePurchase(12_000_000, [
        { purchaseKind: 'deposit', amount: 5_000_000 },
        { purchaseKind: 'payment', amount: 3_000_000 },
      ]),
    ).toEqual({ deposit: 5_000_000, paid: 3_000_000, spent: 8_000_000, remaining: 4_000_000, overBudget: false })
  })
  it('chi vượt dự kiến thì báo vượt và còn thiếu bằng 0', () => {
    const s = summarizePurchase(12_000_000, [{ purchaseKind: 'payment', amount: 13_000_000 }])
    expect(s.overBudget).toBe(true)
    expect(s.remaining).toBe(0)
  })
  it('trạng thái: đã đặt, đã nhận chưa xếp hết, đã xếp đủ hoặc vật tư', () => {
    expect(purchaseStatus('ordered', 'room_asset', 0, 0)).toBe('ordered')
    expect(purchaseStatus('received', 'room_asset', 2, 1)).toBe('received')
    expect(purchaseStatus('received', 'room_asset', 2, 2)).toBe('allocated')
    expect(purchaseStatus('received', 'stock', 0, 0)).toBe('allocated')
  })
})
