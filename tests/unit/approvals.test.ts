import { describe, expect, it } from 'vitest'
import { approvalViews, type ApprovalItem } from '@/domain/approvals'

const item = (id: string, over: Partial<ApprovalItem> = {}): ApprovalItem => ({
  key: `payment:${id}`,
  kind: 'payment',
  id,
  href: `/payments/${id}`,
  mine: false,
  canWithdraw: false,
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
  it('Cần tôi duyệt chỉ có đơn làm được ngay; đơn mình gửi và đơn chỉ theo dõi tách riêng, cũ nhất trước', () => {
    const views = approvalViews([
      item('a', { createdAt: '2026-12-03T00:00:00.000Z' }),
      item('b', { createdAt: '2026-12-05T00:00:00.000Z', action: 'approve' }),
      item('c', { createdAt: '2026-12-02T00:00:00.000Z', action: 'approve', mine: true }),
      item('d', { createdAt: '2026-12-04T00:00:00.000Z', mine: true }),
      item('e', { state: 'done', decidedAt: '2026-12-06T00:00:00.000Z', mine: true }),
    ])
    expect(views.todo.map((r) => r.id)).toEqual(['c', 'b'])
    expect(views.sent.map((r) => r.id)).toEqual(['c', 'd'])
    expect(views.watching.map((r) => r.id)).toEqual(['a'])
    expect(views.history.map((r) => r.id)).toEqual(['e'])
  })

  it('Lịch sử: chỉ đơn đã xong hoặc bị từ chối, mới quyết định nhất trước', () => {
    const { history } = approvalViews([
      item('a', { state: 'done', decidedAt: '2026-12-02T00:00:00.000Z' }),
      item('b', { state: 'rejected', decidedAt: '2026-12-04T00:00:00.000Z' }),
      item('c'),
      item('d', { state: 'done', decidedAt: '2026-12-03T00:00:00.000Z' }),
    ])
    expect(history.map((r) => r.id)).toEqual(['b', 'd', 'a'])
  })

  it('đơn bị từ chối cần sửa gửi lại đứng riêng, không lẫn vào đơn chờ duyệt, vẫn còn trong Lịch sử', () => {
    const views = approvalViews([
      item('a', { state: 'rejected', action: 'resubmit', decidedAt: '2026-12-02T00:00:00.000Z' }),
      item('b', { state: 'rejected', decidedAt: '2026-12-03T00:00:00.000Z' }),
    ])
    expect(views.rejected.map((r) => r.id)).toEqual(['a'])
    expect(views.todo).toEqual([])
    expect(views.history.map((r) => r.id)).toEqual(['b', 'a'])
  })
})
