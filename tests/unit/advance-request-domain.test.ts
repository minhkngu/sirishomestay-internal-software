import { describe, expect, it } from 'vitest'
import type { AccessContext, Permission } from '@/domain/access'
import { canDecideAdvance, receivesAdvanceNotice } from '@/modules/hr-payroll/domain/advance-approvers'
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
  it('người có quyền Duyệt ứng lương duyệt được', () => {
    expect(canDecideAdvance(ctx(['hr_advance_approve']), request)).toBe(true)
  })

  it('quyền Duyệt chi không đủ để duyệt ứng lương, và người không có quyền nào thì không duyệt được', () => {
    expect(canDecideAdvance(ctx(['payments_approve']), request)).toBe(false)
    expect(canDecideAdvance(ctx([]), request)).toBe(false)
  })

  it('quản trị viên duyệt được, không phụ thuộc danh sách nhận tin', () => {
    expect(canDecideAdvance(ctx([], { isAdmin: true }), request)).toBe(true)
  })

  it('không tự duyệt yêu cầu của mình, trừ quản trị viên', () => {
    const own = { createdBy: 'approver' }
    expect(canDecideAdvance(ctx(['hr_advance_approve']), own)).toBe(false)
    expect(canDecideAdvance(ctx([], { isAdmin: true }), own)).toBe(true)
  })
})

describe('receivesAdvanceNotice', () => {
  it('chưa chọn ai thì mọi người duyệt được nhận tin; đã chọn thì chỉ người được chọn', () => {
    expect(receivesAdvanceNotice('approver', null)).toBe(true)
    expect(receivesAdvanceNotice('approver', new Set(['other']))).toBe(false)
    expect(receivesAdvanceNotice('approver', new Set(['approver']))).toBe(true)
  })
})
