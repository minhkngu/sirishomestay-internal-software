import { addDays, addMonths } from '@/domain/dates'
import { HOUSEKEEPING_HORIZON_DAYS, HOUSEKEEPING_HORIZON_MONTHS, WEEKDAY_SHORT_LABELS } from './constants'

/** Thứ trong tuần của ngày `YYYY-MM-DD`: 1 = Thứ Hai … 7 = Chủ nhật. */
export function isoWeekday(date: string): number {
  return ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1
}

/** Các ngày rơi vào những thứ đã chọn, từ `from` đến `until` (gồm cả hai đầu). */
export function weeklyDates(weekdays: number[], from: string, until: string): string[] {
  const dates: string[] = []
  for (let d = from; d <= until; d = addDays(d, 1)) {
    if (weekdays.includes(isoWeekday(d))) dates.push(d)
  }
  return dates
}

/** Ngày cuối cần sinh buổi: ít nhất 60 ngày tới, theo tháng đang xem nhưng không quá 12 tháng. */
export function scheduleHorizon(today: string, viewedUntil?: string): string {
  const min = addDays(today, HOUSEKEEPING_HORIZON_DAYS)
  if (!viewedUntil || viewedUntil <= min) return min
  const max = addMonths(today, HOUSEKEEPING_HORIZON_MONTHS)
  return viewedUntil < max ? viewedUntil : max
}

/** Ngày gốc của buổi dọn đã bị dời; `null` nếu chưa dời. */
export function movedFrom(task: { plannedDate: string | null; scheduledDate: string }): string | null {
  return task.plannedDate && task.plannedDate !== task.scheduledDate ? task.plannedDate : null
}

export function movedLabel(plannedDate: string): string {
  const [, m, d] = plannedDate.split('-')
  return `Dời ngày (từ ${WEEKDAY_SHORT_LABELS[isoWeekday(plannedDate) - 1]} ${d}/${m})`
}

export function weeklyLabel(weekdays: number[]): string {
  const names = [...weekdays].sort((a, b) => a - b).map((n) => WEEKDAY_SHORT_LABELS[n - 1])
  return `${names.join(', ')} hằng tuần`
}
