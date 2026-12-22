import { describe, expect, it } from 'vitest'
import { historyOf, waitingOf, type ApprovalItem } from '@/domain/approvals'

const item = (id: string, over: Partial<ApprovalItem> = {}): ApprovalItem => ({
  key: `payment:${id}`,
  kind: 'payment',
  id,
  href: `/payments/${id}`,
  code: '',
  title: id,
  places: '',
  detail: '',
  amount: null,
  requesterName: 'An',
  createdAt: '2026-12-01T00:00:00.000Z',
  state: 'waiting',
  stateLabel: 'Chờ duyệt',
  action: null,
  decidedByName: '',
  decidedAt: null,
  reason: '',
  revision: null,
  ...over,
})

describe('trang Duyệt: chia nhóm đơn', () => {
  it('Cần xử lý: đơn làm được ngay đứng trước, rồi theo ngày gửi cũ nhất', () => {
    const rows = [
      item('a', { createdAt: '2026-12-03T00:00:00.000Z' }),
      item('b', { createdAt: '2026-12-05T00:00:00.000Z', action: 'approve' }),
      item('c', { createdAt: '2026-12-02T00:00:00.000Z', action: 'pay' }),
      item('d', { state: 'done', decidedAt: '2026-12-06T00:00:00.000Z' }),
    ]
    expect(waitingOf(rows).map((r) => r.id)).toEqual(['c', 'b', 'a'])
  })

  it('Lịch sử: chỉ đơn đã xong hoặc bị từ chối, mới quyết định nhất trước', () => {
    const rows = [
      item('a', { state: 'done', decidedAt: '2026-12-02T00:00:00.000Z' }),
      item('b', { state: 'rejected', decidedAt: '2026-12-04T00:00:00.000Z' }),
      item('c'),
      item('d', { state: 'done', decidedAt: '2026-12-03T00:00:00.000Z' }),
    ]
    expect(historyOf(rows).map((r) => r.id)).toEqual(['b', 'd', 'a'])
  })

  it('đơn đã duyệt mà người xem còn chi được thì ở Cần xử lý, không ở Lịch sử', () => {
    const awaitingPay = item('p', { action: 'pay', stateLabel: 'Chờ chi', decidedAt: '2026-12-02T00:00:00.000Z' })
    expect(waitingOf([awaitingPay])).toHaveLength(1)
    expect(historyOf([awaitingPay])).toHaveLength(0)
  })
})
