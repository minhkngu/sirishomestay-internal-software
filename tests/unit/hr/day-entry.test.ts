import { describe, expect, it } from 'vitest'
import { buildDayEntry } from '@/modules/hr-attendance/ui/day-entry'

const empty = { start: '08:00', end: '16:00', actualStart: '', actualEnd: '' }

describe('dữ liệu lưu giờ công một ngày', () => {
  it('không đổi gì thì không gửi', () => {
    expect(buildDayEntry({ day: '2026-11-11', value: empty, initial: empty, templateId: '' })).toBeNull()
  })
  it('chỉ nhập giờ vào ra thì không đổi ca', () => {
    const entry = buildDayEntry({
      day: '2026-11-11',
      value: { ...empty, actualStart: '08:05', actualEnd: '16:00' },
      initial: empty,
      templateId: '',
    })
    expect(entry?.shift).toBeNull()
    expect(Date.parse(entry!.attendance!.actualStart!)).toBe(Date.parse('2026-11-11T08:05:00+07:00'))
    expect(Date.parse(entry!.attendance!.actualEnd!)).toBe(Date.parse('2026-11-11T16:00:00+07:00'))
  })
})
