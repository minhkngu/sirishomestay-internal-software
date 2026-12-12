import { describe, expect, it } from 'vitest'
import { noticeLines, type RequestLine } from '@/modules/payments/domain/payment-request'

const payee = { name: 'Anh Năm', phone: '', bankName: '', bankAccount: '', bankAccountName: '' }
const line = (over: Partial<RequestLine>): RequestLine => ({
  type: 'incident',
  sourceId: null,
  facilityId: null,
  roomId: null,
  title: 'Sự cố: Rò nước',
  amount: 850000,
  purchaseKind: null,
  payee,
  ...over,
})

describe('tin Telegram: từng khoản của phiếu', () => {
  it('mỗi khoản có nội dung, ngày và số tiền', () => {
    const text = noticeLines(
      [
        line({ date: '2026-12-08' }),
        line({ type: 'maintenance', title: 'Bảo trì: Điều hoà', amount: 1200000, date: '2026-12-05' }),
      ],
      10,
    )
    expect(text).toBe(
      [
        '1. Sự cố: Rò nước',
        '📅 08/12/2026 · 💰 850.000 ₫',
        '2. Bảo trì: Điều hoà',
        '📅 05/12/2026 · 💰 1.200.000 ₫',
      ].join('\n'),
    )
  })

  it('bỏ ngày đã có sẵn cuối tiêu đề để không hiện hai lần', () => {
    const text = noticeLines([line({ title: 'Bảo trì: Điều hoà (05/12/2026)', date: '2026-12-05' })], 10)
    expect(text).toBe('1. Bảo trì: Điều hoà\n📅 05/12/2026 · 💰 850.000 ₫')
  })

  it('khoản chưa có ngày thì chỉ hiện số tiền, giữ nguyên tiêu đề', () => {
    expect(noticeLines([line({ title: 'Hoàn ứng: Mua vật tư (05/12/2026)' })], 10)).toBe(
      '1. Hoàn ứng: Mua vật tư (05/12/2026)\n💰 850.000 ₫',
    )
  })

  it('khoản đã điều chỉnh giá hiện giá cũ và lý do', () => {
    const adjustment = { from: 900000, reason: 'Thợ giảm giá', byName: 'An', at: '2026-12-08T00:00:00Z' }
    expect(noticeLines([line({ date: '2026-12-08', adjustment })], 10)).toContain('✏️ Giá cũ 900.000 ₫: Thợ giảm giá')
  })

  it('quá giới hạn thì ghi số khoản còn lại', () => {
    const lines = [1, 2, 3].map((n) => line({ title: `Khoản ${n}` }))
    const text = noticeLines(lines, 2)
    expect(text).toContain('2. Khoản 2')
    expect(text).not.toContain('Khoản 3')
    expect(text.endsWith('… và 1 khoản nữa')).toBe(true)
  })
})
