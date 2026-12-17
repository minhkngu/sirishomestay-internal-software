import { and, asc, gte, inArray, isNull, lt } from 'drizzle-orm'
import { hrAttendance, hrEmployees, hrShifts } from '@/db'
import { can } from '@/domain/access'
import { addDays, formatDateVN } from '@/domain/dates'
import { registerReminderProvider } from '@/modules/platform'

/** Số ngày gần nhất (không kể hôm nay) được rà ca chưa chấm công. */
const LOOKBACK_DAYS = 3

const dayStart = (day: string) => new Date(`${day}T00:00:00+07:00`)

/** Ca đã xếp trong mấy ngày qua mà chưa có bản ghi chấm công. */
registerReminderProvider('hr-attendance', async (db, ctx, today) => {
  if (!can(ctx, 'hr_attendance')) return []
  const shifts = await db
    .select({ id: hrShifts.id, employeeId: hrShifts.employeeId, startsAt: hrShifts.startsAt })
    .from(hrShifts)
    .where(
      and(
        isNull(hrShifts.deletedAt),
        gte(hrShifts.startsAt, dayStart(addDays(today, -LOOKBACK_DAYS))),
        lt(hrShifts.startsAt, dayStart(today)),
      ),
    )
    .orderBy(asc(hrShifts.startsAt))
  if (shifts.length === 0) return []
  const recorded = new Set(
    (
      await db
        .select({ shiftId: hrAttendance.shiftId })
        .from(hrAttendance)
        .where(
          inArray(
            hrAttendance.shiftId,
            shifts.map((s) => s.id),
          ),
        )
    ).map((r) => r.shiftId),
  )
  const missing = shifts.filter((s) => !recorded.has(s.id))
  if (missing.length === 0) return []
  const names = new Map(
    (
      await db
        .select({ id: hrEmployees.id, name: hrEmployees.fullName })
        .from(hrEmployees)
        .where(inArray(hrEmployees.id, [...new Set(missing.map((s) => s.employeeId))]))
    ).map((e) => [e.id, e.name]),
  )
  const vnDay = (d: Date) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10)
  return [
    {
      kind: 'attendance_missing',
      title: 'Ca chưa chấm công',
      href: '/hr/timesheet',
      items: missing.map((s) => {
        const day = vnDay(s.startsAt)
        return {
          label: names.get(s.employeeId) ?? 'Nhân viên',
          sub: `Ca ngày ${formatDateVN(day)} chưa có giờ vào–ra`,
          href: `/hr/timesheet?month=${day.slice(0, 7)}`,
          severity: day < addDays(today, -1) ? ('danger' as const) : ('warning' as const),
          roomId: null,
        }
      }),
    },
  ]
})
