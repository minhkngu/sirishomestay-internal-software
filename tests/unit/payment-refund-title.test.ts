import { describe, expect, it } from 'vitest'
import { expenseCategoryOf, groupOf, refundContent, refundTitle } from '@/modules/payments/domain/payment-request'

describe('hoàn tiền khách', () => {
  it('ghép lý do vào nội dung và tách lại khi mở phiếu để sửa', () => {
    const title = refundTitle('misdirected', 'Phòng 301, khách Nam')
    expect(title).toBe('Hoàn tiền khách (Chuyển nhầm): Phòng 301, khách Nam')
    expect(refundContent('misdirected', title)).toBe('Phòng 301, khách Nam')
  })

  it('nội dung không có phần lý do thì giữ nguyên', () => {
    expect(refundContent('overpaid', 'Phòng 301')).toBe('Phòng 301')
  })

  it('đổi lý do thì không tách nhầm phần của lý do khác', () => {
    const title = refundTitle('damage_deposit', 'Phòng 202')
    expect(refundContent('overpaid', title)).toBe(title)
  })

  it('nhóm và nhóm Thu chi của hai loại mới', () => {
    expect(groupOf('manual_refund')).toBe('refund')
    expect(groupOf('manual_other')).toBe('other')
    expect(expenseCategoryOf('manual_refund')).toBe('other')
    expect(expenseCategoryOf('manual_other')).toBe('other')
    expect(expenseCategoryOf('manual_advance')).toBe('other')
    expect(expenseCategoryOf('manual_repair')).toBe('repair')
    expect(expenseCategoryOf('incident')).toBe('repair')
  })
})
