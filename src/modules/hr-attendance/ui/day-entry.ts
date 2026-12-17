import { addDays } from '@/domain/dates'
import { localTimeToIso } from '@/domain/hr-schedule'
import type { ShiftView } from '@/modules/hr-schedule'
import { dayVN } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'

export type Times = { start: string; end: string; actualStart: string; actualEnd: string }

/** Một ngày gửi cho `saveMonthlyTimesheetAction`; `null` khi không có gì đổi. */
export function buildDayEntry({
  day,
  value,
  initial,
  shift,
  attendance,
  templateId,
}: {
  day: string
  value: Times
  initial: Times
  shift?: ShiftView
  attendance?: AttendanceRecord
  templateId: string
}) {
  const shiftChanged =
    value.start !== initial.start || value.end !== initial.end || templateId !== (shift?.templateId ?? '')
  const actualChanged = value.actualStart !== initial.actualStart || value.actualEnd !== initial.actualEnd
  if (!shiftChanged && !actualChanged) return null
  if (shiftChanged && (!value.start || !value.end)) throw new Error(`${day}: nhập đủ giờ bắt đầu và kết thúc ca`)
  const timestamp = (date: string, time: string, isEnd = false) => {
    try {
      return localTimeToIso(date, time, isEnd)
    } catch {
      throw new Error(`${day}: nhập giờ theo dạng 00:00–23:59; giờ kết thúc có thể là 24:00`)
    }
  }
  const nextIf = (time: string, start: string) => (time <= start ? addDays(day, 1) : day)
  const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  const startDay =
    value.actualStart && value.start && minuteOfDay(value.actualStart) - minuteOfDay(value.start) < -720
      ? addDays(day, 1)
      : day
  const actualStart = value.actualStart
    ? attendance?.actualStart && value.actualStart === initial.actualStart
      ? new Date(attendance.actualStart).toISOString()
      : timestamp(startDay, value.actualStart)
    : null
  const actualStartDay = actualStart ? dayVN(actualStart) : day
  const endDay =
    value.actualEnd && (value.actualStart || value.start) && value.actualEnd <= (value.actualStart || value.start)
      ? addDays(actualStartDay, 1)
      : actualStartDay
  return {
    day,
    expectedShift: shift
      ? {
          id: shift.id,
          startsAt: new Date(shift.startsAt).toISOString(),
          endsAt: new Date(shift.endsAt).toISOString(),
          note: shift.note,
          templateId: shift.templateId ?? null,
        }
      : null,
    expectedAttendance: attendance
      ? { id: attendance.id, updatedAt: new Date(attendance.updatedAt).toISOString() }
      : null,
    shift: shiftChanged
      ? {
          startsAt: timestamp(day, value.start),
          endsAt: timestamp(nextIf(value.end, value.start), value.end, true),
          templateId: templateId || null,
        }
      : null,
    attendance: actualChanged
      ? {
          actualStart,
          actualEnd: value.actualEnd
            ? attendance?.actualEnd && value.actualEnd === initial.actualEnd
              ? new Date(attendance.actualEnd).toISOString()
              : timestamp(endDay, value.actualEnd, true)
            : null,
        }
      : null,
  }
}
