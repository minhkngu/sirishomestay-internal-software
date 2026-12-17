import { describe, expect, it } from 'vitest'
import {
  isoWeekday,
  movedFrom,
  movedLabel,
  scheduleHorizon,
  weeklyDates,
  weeklyLabel,
} from '@/modules/short-term/domain/recurring-cleaning'

describe('lịch dọn định kỳ', () => {
  it('thứ trong tuần: 1 = T2 … 7 = CN', () => {
    expect(isoWeekday('2026-12-14')).toBe(1)
    expect(isoWeekday('2026-12-15')).toBe(2)
    expect(isoWeekday('2026-12-20')).toBe(7)
  })

  it('liệt kê ngày theo thứ, gồm cả hai đầu', () => {
    expect(weeklyDates([2], '2026-12-14', '2026-12-29')).toEqual(['2026-12-15', '2026-12-22', '2026-12-29'])
    expect(weeklyDates([2, 5], '2026-12-15', '2026-12-18')).toEqual(['2026-12-15', '2026-12-18'])
    expect(weeklyDates([2], '2026-12-16', '2026-12-15')).toEqual([])
  })

  it('sinh trước 60 ngày, xem xa hơn thì theo tháng đang xem, tối đa 12 tháng', () => {
    expect(scheduleHorizon('2026-12-14')).toBe('2027-02-12')
    expect(scheduleHorizon('2026-12-14', '2026-12-31')).toBe('2027-02-12')
    expect(scheduleHorizon('2026-12-14', '2027-04-11')).toBe('2027-04-11')
    expect(scheduleHorizon('2026-12-14', '2030-01-01')).toBe('2027-12-14')
  })

  it('chỉ tính là dời khi khác ngày gốc', () => {
    expect(movedFrom({ plannedDate: '2026-12-22', scheduledDate: '2026-12-23' })).toBe('2026-12-22')
    expect(movedFrom({ plannedDate: '2026-12-22', scheduledDate: '2026-12-22' })).toBeNull()
    expect(movedFrom({ plannedDate: null, scheduledDate: '2026-12-22' })).toBeNull()
    expect(movedLabel('2026-12-22')).toBe('Dời ngày (từ T3 22/12)')
  })

  it('nhãn thứ hằng tuần', () => {
    expect(weeklyLabel([5, 2])).toBe('T3, T6 hằng tuần')
  })
})
