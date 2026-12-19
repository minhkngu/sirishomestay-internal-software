import { describe, it, expect } from 'vitest'
import {
  todayVN,
  dayVN,
  parseFlexibleDate,
  formatDateVN,
  addDays,
  addMonths,
  diffDays,
  daysInMonth,
} from '@/domain/dates'

describe('dates', () => {
  it('todayVN theo múi giờ Việt Nam', () => {
    expect(todayVN(new Date('2026-11-15T23:30:00Z'))).toBe('2026-11-16')
    expect(todayVN(new Date('2026-11-15T16:59:00Z'))).toBe('2026-11-15')
  })
  it('dayVN tính ngày theo giờ Việt Nam, không theo UTC', () => {
    // 03:00 sáng 20/12 giờ Việt Nam là 20:00 ngày 19/12 theo UTC
    expect(dayVN(new Date('2026-12-19T20:00:00Z'))).toBe('2026-12-20')
    expect(dayVN('2026-12-19T20:00:00.000Z')).toBe('2026-12-20')
    expect(dayVN('2026-12-20T16:59:00.000Z')).toBe('2026-12-20')
  })
  it('parseFlexibleDate hiểu d/m/yyyy, yyyy-mm-dd, số Excel, Date', () => {
    expect(parseFlexibleDate('05/03/2027')).toBe('2027-03-05')
    expect(parseFlexibleDate('5/3/2027')).toBe('2027-03-05')
    expect(parseFlexibleDate('2027-03-05')).toBe('2027-03-05')
    expect(parseFlexibleDate(46451)).toBe('2027-03-05')
    expect(parseFlexibleDate(new Date(Date.UTC(2027, 2, 5)))).toBe('2027-03-05')
  })
  it('parseFlexibleDate trả null với ngày sai hoặc rỗng', () => {
    expect(parseFlexibleDate('31/02/2027')).toBeNull()
    expect(parseFlexibleDate('')).toBeNull()
    expect(parseFlexibleDate(null)).toBeNull()
    expect(parseFlexibleDate('abc')).toBeNull()
  })
  it('formatDateVN', () => {
    expect(formatDateVN('2027-03-05')).toBe('05/03/2027')
    expect(formatDateVN(null)).toBe('')
  })
  it('addDays qua tháng và năm', () => {
    expect(addDays('2026-11-16', 30)).toBe('2026-12-16')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-11-16', -6)).toBe('2026-11-10')
  })
  it('addMonths giữ ngày, kẹp về cuối tháng khi tháng đích ngắn hơn', () => {
    expect(addMonths('2026-11-16', 12)).toBe('2027-11-16')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28')
  })
  it('diffDays đếm số ngày từ a đến b (có thể âm)', () => {
    expect(diffDays('2026-11-16', '2026-12-16')).toBe(30)
    expect(diffDays('2026-11-16', '2026-11-10')).toBe(-6)
    expect(diffDays('2028-02-28', '2028-03-01')).toBe(2)
  })
  it('daysInMonth xử lý năm nhuận', () => {
    expect(daysInMonth('2028-02')).toBe(29)
    expect(daysInMonth('2027-02')).toBe(28)
    expect(daysInMonth('2026-10')).toBe(31)
    expect(daysInMonth('2026-11')).toBe(30)
  })
})
