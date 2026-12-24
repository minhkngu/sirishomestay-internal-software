import { describe, expect, it } from 'vitest'
import { dayHref } from '@/modules/hr-attendance/domain/day-href'

describe('đường tới ngày công', () => {
  const record = { employeeId: 'e1', day: '2026-11-05' }
  it('quản lý mở đúng nhân viên và ngày; trang cá nhân không đưa mã nhân viên lên URL', () => {
    expect(dayHref(false, record)).toBe('/hr/timesheet?month=2026-11&employee=e1&day=2026-11-05')
    expect(dayHref(true, record)).toBe('/my-schedule?month=2026-11&day=2026-11-05')
  })
})
