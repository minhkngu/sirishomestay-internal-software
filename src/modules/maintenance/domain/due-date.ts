import { addDays, addMonths, diffDays } from '@/domain/dates'
import type { IntervalUnit, ScheduleMode } from '@/domain/maintenance'

export type { IntervalUnit, ScheduleMode }
export type Interval = { value: number; unit: IntervalUnit }
export type DueStatus = 'overdue' | 'soon' | 'ok'

export const INTERVAL_UNIT_LABELS: Record<IntervalUnit, string> = {
  day: 'ngày',
  week: 'tuần',
  month: 'tháng',
  year: 'năm',
}

export const SCHEDULE_MODE_LABELS: Record<ScheduleMode, string> = {
  from_completion: 'Tính từ ngày làm xong',
  fixed: 'Lịch cố định',
}

/** Cộng `times` chu kỳ vào một ngày; tháng đích ngắn hơn thì lấy ngày cuối tháng. */
export function addInterval(date: string, interval: Interval, times = 1): string {
  const n = interval.value * times
  switch (interval.unit) {
    case 'day':
      return addDays(date, n)
    case 'week':
      return addDays(date, n * 7)
    case 'month':
      return addMonths(date, n)
    case 'year':
      return addMonths(date, n * 12)
  }
}

/** Hạn kế tiếp của một việc định kỳ, từ các ngày đã làm (thứ tự bất kỳ). */
export function nextDueOn(
  job: { interval: Interval; scheduleMode: ScheduleMode; anchorDate: string },
  doneDates: string[],
): string {
  const done = [...doneDates].sort()
  if (job.scheduleMode === 'from_completion') {
    const last = done[done.length - 1]
    return last ? addInterval(last, job.interval) : job.anchorDate
  }
  // Lịch cố định: lưới anchor + k × chu kỳ. Tính từ anchor mỗi lần để ngày cuối tháng không trôi.
  const grid = (k: number) => addInterval(job.anchorDate, job.interval, k)
  let k = 0
  for (const d of done) {
    const pending = grid(k)
    if (d > pending) {
      // Làm trễ: mốc đang chờ coi như xong, các mốc đã trôi bị bỏ qua, không dồn nợ.
      let next = k + 1
      while (grid(next) <= d) next++
      k = next
    } else if (k === 0 || d > grid(k - 1)) {
      // Làm đúng hạn hoặc sớm: phủ mốc đang chờ.
      k += 1
    }
    // Ngược lại: mốc này đã được phủ bởi lần làm trước, bỏ qua.
  }
  return grid(k)
}

export function dueStatus(nextDue: string, today: string, soonDays = 7): DueStatus {
  const left = diffDays(today, nextDue)
  if (left < 0) return 'overdue'
  return left <= soonDays ? 'soon' : 'ok'
}

/**
 * Việc nhiều phòng cộng dồn: một đợt chỉ xong khi mọi phòng đã được tích, tính theo ngày của lần ghi cuối đợt.
 * Việc một phòng hoặc cả toà: mỗi lần ghi là một đợt xong. `logs` xếp từ cũ đến mới.
 */
export function cycleState(jobRoomIds: string[], logs: { doneOn: string; roomIds: string[] }[]) {
  if (!jobRoomIds.length) return { completedOn: logs.map((l) => l.doneOn), doneRoomIds: [] as string[] }
  const completedOn: string[] = []
  const done = new Set<string>()
  for (const l of logs) {
    for (const id of l.roomIds) if (jobRoomIds.includes(id)) done.add(id)
    if (jobRoomIds.every((id) => done.has(id))) {
      completedOn.push(l.doneOn)
      done.clear()
    }
  }
  return { completedOn, doneRoomIds: [...done] }
}
