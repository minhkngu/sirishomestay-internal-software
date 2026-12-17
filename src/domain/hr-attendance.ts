import { VN_TIME_ZONE } from '@/domain/dates'
import { dayBounds } from './hr-schedule'

export type AttendanceCalculationInput = {
  plannedStart: string
  plannedEnd: string
  actualStart: string
  actualEnd: string
  unpaidBreaks?: { start: string; end: string }[]
}
export type PaidSegment = { start: string; end: string; day: string; minutes: number; isNight: boolean }
export function roundAbsentMinutes(minutes: number): number {
  return Math.ceil(Math.max(0, minutes) / 30) * 30
}
const dayOf = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
/** Trừ thiếu công ở từng đầu ca, hợp khoảng nghỉ, rồi tách tại 00:00, 06:00 và 22:00. */
export function getPaidSegments(input: AttendanceCalculationInput): PaidSegment[] {
  const ps = Date.parse(input.plannedStart),
    pe = Date.parse(input.plannedEnd)
  const as = Date.parse(input.actualStart),
    ae = Date.parse(input.actualEnd)
  if (![ps, pe, as, ae].every(Number.isFinite) || pe <= ps || ae <= as) return []
  const start = ps + roundAbsentMinutes(Math.max(0, as - ps) / 60000) * 60000
  const end = pe - roundAbsentMinutes(Math.max(0, pe - ae) / 60000) * 60000
  if (end <= start) return []
  const breaks = (input.unpaidBreaks ?? [])
    .map((v) => [Math.max(start, Date.parse(v.start)), Math.min(end, Date.parse(v.end))] as const)
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((a, b) => a[0] - b[0])
  const boundaries = new Set<number>([start, end])
  for (const [a, b] of breaks) {
    boundaries.add(a)
    boundaries.add(b)
  }
  let day = dayOf(new Date(start))
  while (true) {
    const [midnight, next] = dayBounds(day)
    for (const point of [
      midnight.getTime(),
      midnight.getTime() + 6 * 3600000,
      midnight.getTime() + 22 * 3600000,
      next.getTime(),
    ])
      if (point > start && point < end) boundaries.add(point)
    if (next.getTime() >= end) break
    day = dayOf(next)
  }
  const points = [...boundaries].sort((a, b) => a - b)
  const result: PaidSegment[] = []
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i],
      b = points[i + 1]
    if (breaks.some(([x, y]) => x < b && y > a)) continue
    const date = new Date(a),
      segmentDay = dayOf(date),
      [midnight] = dayBounds(segmentDay)
    const hour = (a - midnight.getTime()) / 3600000
    result.push({
      start: date.toISOString(),
      end: new Date(b).toISOString(),
      day: segmentDay,
      minutes: (b - a) / 60000,
      isNight: hour < 6 || hour >= 22,
    })
  }
  return result
}
