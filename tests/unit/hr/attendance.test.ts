import { describe, expect, it } from 'vitest'
import { getPaidSegments, roundAbsentMinutes } from '@/domain/hr-attendance'

describe('tính phút công', () => {
  it('làm tròn riêng từng đầu ca', () => {
    expect([0, 1, 15, 20, 30, 31, 60, 61].map(roundAbsentMinutes)).toEqual([0, 30, 30, 30, 30, 60, 60, 90])
  })
  it('cắt thiếu công rồi chia qua nửa đêm', () => {
    const segments = getPaidSegments({
      plannedStart: '2026-12-31T22:00:00+07:00',
      plannedEnd: '2027-01-01T06:00:00+07:00',
      actualStart: '2026-12-31T22:15:00+07:00',
      actualEnd: '2027-01-01T05:40:00+07:00',
    })
    expect(segments.reduce((sum, segment) => sum + segment.minutes, 0)).toBe(420)
    expect(segments.filter((s) => s.day === '2026-12-31').reduce((sum, s) => sum + s.minutes, 0)).toBe(90)
    expect(segments.filter((s) => s.day === '2027-01-01').reduce((sum, s) => sum + s.minutes, 0)).toBe(330)
  })
  it('không trừ hai lần các khoảng nghỉ giao nhau hoặc phần thiếu ở đầu ca', () => {
    const segments = getPaidSegments({
      plannedStart: '2026-12-31T22:00:00+07:00',
      plannedEnd: '2027-01-01T06:00:00+07:00',
      actualStart: '2026-12-31T22:15:00+07:00',
      actualEnd: '2027-01-01T05:40:00+07:00',
      unpaidBreaks: [
        { start: '2026-12-31T22:00:00+07:00', end: '2026-12-31T22:40:00+07:00' },
        { start: '2026-12-31T22:35:00+07:00', end: '2026-12-31T22:50:00+07:00' },
      ],
    })
    expect(segments.reduce((sum, segment) => sum + segment.minutes, 0)).toBe(400)
  })
})
