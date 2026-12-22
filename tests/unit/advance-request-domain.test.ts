import { describe, expect, it } from 'vitest'
import type { AccessContext, Permission } from '@/domain/access'
import { canDecideAdvance } from '@/modules/hr-payroll/domain/advance-approvers'
import {
  ADVANCE_STATUSES,
  COUNTED_ADVANCE_STATUSES,
  advanceStatusLabel,
} from '@/modules/hr-payroll/domain/advance-status'

const ctx = (permissions: Permission[], over: Partial<AccessContext> = {}): AccessContext => ({
  userId: 'approver',
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(permissions),
  facilityIds: new Set(),
  isAdmin: false,
  ...over,
})
const request = { createdBy: 'employee' }

describe('trạng thái khoản ứng', () => {
  it('nhãn từng trạng thái', () => {
    expect(advanceStatusLabel('requested')).toBe('Chờ duyệt')
    expect(advanceStatusLabel('pending')).toBe('Chờ chi')
    expect(advanceStatusLabel('paid')).toBe('Đã chi')
    expect(advanceStatusLabel('rejected')).toBe('Bị từ chối')
    expect(advanceStatusLabel('cancelled')).toBe('Đã rút')
  })

  it('chỉ chờ chi và đã chi được tính vào lương; ADVANCE_STATUSES giữ nguyên', () => {
    expect([...COUNTED_ADVANCE_STATUSES]).toEqual(['pending', 'paid'])
    expect([...ADVANCE_STATUSES]).toEqual(['pending', 'paid'])
  })
})

describe('canDecideAdvance', () => {
  it('người có quyền Duyệt chi duyệt được khi chưa chọn ai', () => {
    expect(canDecideAdvance(ctx(['payments_approve']), request, null)).toBe(true)
  })

  it('người không có quyền Duyệt chi không duyệt được', () => {
    expect(canDecideAdvance(ctx([]), request, null)).toBe(false)
  })

  it('đã chọn danh sách thì chỉ người trong danh sách duyệt được', () => {
    const ids = new Set(['other'])
    expect(canDecideAdvance(ctx(['payments_approve']), request, ids)).toBe(false)
    expect(canDecideAdvance(ctx(['payments_approve']), request, new Set(['approver']))).toBe(true)
  })

  it('quản trị viên ngoài danh sách cũng bị từ chối', () => {
    const admin = ctx(['payments_approve'], { isAdmin: true })
    expect(canDecideAdvance(admin, request, new Set(['other']))).toBe(false)
  })

  it('không tự duyệt yêu cầu của mình, trừ quản trị viên trong danh sách', () => {
    const own = { createdBy: 'approver' }
    expect(canDecideAdvance(ctx(['payments_approve']), own, null)).toBe(false)
    expect(canDecideAdvance(ctx(['payments_approve'], { isAdmin: true }), own, new Set(['approver']))).toBe(true)
  })
})
