import { describe, expect, it } from 'vitest'
import { shiftTemplateName, templateDateTimes } from '@/modules/hr-schedule/domain/shift-template'

describe('khung giờ mẫu ca', () => {
  it('tạo tên theo giờ hợp lệ, kể cả ca đêm và 24:00', () => {
    expect(shiftTemplateName('08:00', '17:00')).toBe('Ca 08:00–17:00')
    expect(shiftTemplateName('22:00', '06:00')).toBe('Ca 22:00–06:00')
    expect(shiftTemplateName('16:00', '24:00')).toBe('Ca 16:00–24:00')
    expect(shiftTemplateName('25:00', '17:00')).toBe('')
    expect(shiftTemplateName('08:00', '24:30')).toBe('')
  })
  it('điền giờ ca đêm qua ngày và ca kết thúc lúc 24:00', () => {
    expect(templateDateTimes('2026-12-03', { startTime: '22:00', endTime: '06:00' })).toEqual({
      start: '2026-12-03T22:00',
      end: '2026-12-04T06:00',
    })
    expect(templateDateTimes('2026-12-03', { startTime: '16:00', endTime: '24:00' })).toEqual({
      start: '2026-12-03T16:00',
      end: '2026-12-03T24:00',
    })
  })
})
