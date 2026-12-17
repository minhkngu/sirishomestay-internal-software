import { describe, expect, it } from 'vitest'
import { leaveConsequence } from '@/modules/hr-attendance/domain/leave-consequence'

describe('hậu quả ngày nghỉ', () => {
  it('thể hiện ngày nghỉ buồng phòng và mức phạt CSKH theo quyền', () => {
    expect(leaveConsequence('housekeeping', false, null, false)).toBe('Trừ 1 ngày nghỉ')
    expect(leaveConsequence('housekeeping', true, null, false)).toBe('Trừ 2 ngày nghỉ')
    expect(leaveConsequence('housekeeping', false, null, false, 'paid_leave')).toBe('Nghỉ có lương · xem bảng lương')
    expect(leaveConsequence('customer_service', false, null, true)).toBe('—')
    expect(leaveConsequence('customer_service', true, 640000, true)).toBe('Phạt 640.000 ₫')
    expect(leaveConsequence('customer_service', true, null, true)).toBe('Chưa đủ dữ liệu tính phạt')
    expect(leaveConsequence('customer_service', true, null, false)).toBe('Cần quyền xem bảng lương')
  })
})
