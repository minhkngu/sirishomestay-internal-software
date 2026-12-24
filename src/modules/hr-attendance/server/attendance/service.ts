import { and, asc, eq, gt, gte, inArray, isNull, lt, ne, or } from 'drizzle-orm'
import { hrAdjustments, hrAttendance, hrEmployees, hrEmploymentTerms, hrHolidays, hrShifts } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanView,
  assertGlobalSettings,
  canView,
  ForbiddenError,
  NotFoundError,
  type AccessContext,
} from '@/domain/access'
import { addDays, addMonths, VN_TIME_ZONE, formatDateVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'
import { dayBounds } from '@/domain/hr-schedule'
import { attendanceLabel } from '@/domain/hr-labels'
import { lockPayroll } from '@/modules/hr-core'
import { getMyEmployeeId } from '@/modules/hr'
import { saveShift, type ShiftView } from '@/modules/hr-schedule'
import { attendanceSchema, generateSchema, holidaySchema, termsSchema } from './schemas'
import { z } from 'zod'

export type EmploymentTerms = typeof hrEmploymentTerms.$inferSelect
export type Holiday = typeof hrHolidays.$inferSelect
export type AttendanceRecord = typeof hrAttendance.$inferSelect

/** Ngày giờ Việt Nam trong thông báo xung đột. */
const formatMoment = (date: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(date)
    .replace(', ', ' ')

const monthlyEntrySchema = z.object({
  employeeId: z.string().uuid(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  days: z
    .array(
      z.object({
        day: z.iso.date(),
        expectedShift: z
          .object({
            id: z.string().uuid(),
            startsAt: z.string(),
            endsAt: z.string(),
            note: z.string(),
            templateId: z.string().uuid().nullable().optional(),
          })
          .nullable(),
        expectedAttendance: z.object({ id: z.string().uuid(), updatedAt: z.string() }).nullable(),
        shift: z
          .object({ startsAt: z.string(), endsAt: z.string(), templateId: z.string().uuid().nullable().optional() })
          .nullable(),
        attendance: z.object({ actualStart: z.string().nullable(), actualEnd: z.string().nullable() }).nullable(),
      }),
    )
    .min(1)
    .max(31),
})

/** Ghi nhiều ngày trong cùng giao dịch, dùng lại các kiểm tra của từng service. */
export async function saveMonthlyTimesheet(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(monthlyEntrySchema, input)
  if (data.days.some((entry) => entry.shift)) assertCan(ctx, 'hr_schedule')
  if (data.days.some((entry) => entry.attendance)) assertCan(ctx, 'hr_attendance')
  if (
    new Set(data.days.map((entry) => entry.day)).size !== data.days.length ||
    data.days.some((entry) => !entry.day.startsWith(data.month))
  )
    throw new ValidationError('Ngày không thuộc tháng hoặc bị lặp')
  await db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [employee] = await tx.select().from(hrEmployees).where(eq(hrEmployees.id, data.employeeId)).for('update')
    if (!employee || employee.group !== 'customer_service')
      throw new ValidationError('Chọn nhân viên chăm sóc khách hàng')
    for (const entry of data.days) {
      try {
        const [start, end] = dayBounds(entry.day)
        const shifts = await tx
          .select()
          .from(hrShifts)
          .where(
            and(
              eq(hrShifts.employeeId, data.employeeId),
              isNull(hrShifts.deletedAt),
              gte(hrShifts.startsAt, start),
              lt(hrShifts.startsAt, end),
            ),
          )
        if (shifts.length > 1) throw new ValidationError('Ngày có nhiều ca; hãy điều chỉnh từng ca trước')
        const current = shifts[0]
        const leave = await tx
          .select({ id: hrAttendance.id })
          .from(hrAttendance)
          .where(
            and(
              eq(hrAttendance.employeeId, data.employeeId),
              eq(hrAttendance.day, entry.day),
              inArray(hrAttendance.kind, ['paid_leave', 'unpaid_leave']),
            ),
          )
        if (leave.length) throw new ValidationError('Ngày này đã ghi nghỉ; hãy sửa tại Ngày nghỉ')
        const expected = entry.expectedShift
        if (
          (current?.id ?? null) !== (expected?.id ?? null) ||
          (current &&
            expected &&
            (current.startsAt.toISOString() !== expected.startsAt ||
              current.endsAt.toISOString() !== expected.endsAt ||
              current.note !== expected.note ||
              (expected.templateId !== undefined && current.templateId !== expected.templateId)))
        )
          throw new ValidationError('Lịch đã thay đổi, hãy tải lại trang')
        let shiftId = current?.id
        if (entry.shift) {
          assertCan(ctx, 'hr_schedule')
          const proposedStart = new Date(entry.shift.startsAt)
          if (!Number.isFinite(proposedStart.getTime()) || proposedStart < start || proposedStart >= end)
            throw new ValidationError('Giờ bắt đầu phải thuộc ngày đã chọn')
          const saved = await saveShift(tx as unknown as DB, ctx, {
            id: shiftId,
            employeeId: data.employeeId,
            ...entry.shift,
            note: current?.note ?? '',
          })
          shiftId = saved.id
        }
        if (entry.attendance) {
          assertCan(ctx, 'hr_attendance')
          if (!shiftId) throw new ValidationError('Cần có ca dự kiến trước khi ghi công')
          const existing = await tx
            .select()
            .from(hrAttendance)
            .where(
              and(
                eq(hrAttendance.employeeId, data.employeeId),
                eq(hrAttendance.day, entry.day),
                eq(hrAttendance.shiftId, shiftId),
              ),
            )
          if (
            existing.length > 1 ||
            (existing[0]?.id ?? null) !== (entry.expectedAttendance?.id ?? null) ||
            (existing[0] &&
              entry.expectedAttendance &&
              existing[0].updatedAt.toISOString() !== entry.expectedAttendance.updatedAt)
          )
            throw new ValidationError('Chấm công đã thay đổi, hãy tải lại trang')
          const before = existing[0]
          if (before && before.kind !== 'shift')
            throw new ValidationError('Ngày này đã ghi nghỉ; hãy sửa tại Ngày nghỉ')
          await saveAttendance(tx as unknown as DB, ctx, {
            id: before?.id,
            employeeId: data.employeeId,
            day: entry.day,
            shiftId,
            kind: 'shift',
            actualStart: entry.attendance.actualStart,
            actualEnd: entry.attendance.actualEnd,
            unpaidBreaks: before?.unpaidBreaks ?? [],
            note: before?.note ?? '',
          })
        }
      } catch (error) {
        if (error instanceof ValidationError) throw new ValidationError(`${entry.day}: ${error.message}`)
        throw error
      }
    }
  })
}
export function resolveTerms(versions: EmploymentTerms[], day: string): EmploymentTerms | undefined {
  return versions
    .filter((v) => v.effectiveDate <= day)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0]
}
export async function listEmploymentTerms(db: DB, ctx: AccessContext, employeeId: string): Promise<EmploymentTerms[]> {
  assertCanView(ctx, 'hr')
  return db
    .select()
    .from(hrEmploymentTerms)
    .where(eq(hrEmploymentTerms.employeeId, employeeId))
    .orderBy(asc(hrEmploymentTerms.effectiveDate))
}
export async function saveEmploymentTerms(db: DB, ctx: AccessContext, input: unknown): Promise<EmploymentTerms> {
  assertCan(ctx, 'hr')
  const { id: _id, ...data } = parseInput(termsSchema, input)
  void _id
  if (data.fixedAllowances.length) {
    const cents = data.fixedAllowances.reduce((total, item) => {
      const [whole, fraction = ''] = item.amount.split('.')
      return total + BigInt(whole) * BigInt(100) + BigInt((fraction + '00').slice(0, 2))
    }, BigInt(0))
    data.fixedAllowance = `${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, '0')}`
    data.allowanceNote = data.fixedAllowances
      .map((item) => item.name)
      .join(', ')
      .slice(0, 500)
  }
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [employee] = await tx.select().from(hrEmployees).where(eq(hrEmployees.id, data.employeeId)).for('update')
    if (!employee) throw new NotFoundError()
    const [next] = await tx
      .select({ effectiveDate: hrEmploymentTerms.effectiveDate })
      .from(hrEmploymentTerms)
      .where(
        and(eq(hrEmploymentTerms.employeeId, data.employeeId), gt(hrEmploymentTerms.effectiveDate, data.effectiveDate)),
      )
      .orderBy(asc(hrEmploymentTerms.effectiveDate))
      .limit(1)
    await lockPayroll(
      tx,
      data.effectiveDate.slice(0, 7),
      next ? addDays(next.effectiveDate, -1).slice(0, 7) : undefined,
    )
    if (employee.group === 'customer_service' && !data.hourlyRate) throw new ValidationError('Nhập đơn giá giờ')
    if (employee.group === 'housekeeping' && (!data.monthlySalary || !data.weeklySchedule))
      throw new ValidationError('Nhập lương tháng và lịch chuẩn')
    // Làm đủ bảy ngày thì ngày nghỉ phải lấy từ số ngày nghỉ mỗi tháng.
    if (
      employee.group === 'housekeeping' &&
      data.monthlyDaysOff === null &&
      Object.values(data.weeklySchedule ?? {}).filter(Boolean).length === 7
    )
      throw new ValidationError('Nhập số ngày nghỉ mỗi tháng')
    const [before] = await tx
      .select()
      .from(hrEmploymentTerms)
      .where(
        and(eq(hrEmploymentTerms.employeeId, data.employeeId), eq(hrEmploymentTerms.effectiveDate, data.effectiveDate)),
      )
    const [row] = await tx
      .insert(hrEmploymentTerms)
      .values(data)
      .onConflictDoUpdate({ target: [hrEmploymentTerms.employeeId, hrEmploymentTerms.effectiveDate], set: data })
      .returning()
    await recordAudit(tx, ctx, {
      action: before ? 'update' : 'create',
      entity: 'hr_terms',
      entityId: row.id,
      summary: 'Lưu mức lương và lịch chuẩn',
      before,
      after: row,
    })
    return row
  })
}
export async function listHolidays(db: DB, ctx: AccessContext): Promise<Holiday[]> {
  assertCanView(ctx, 'settings')
  return db.select().from(hrHolidays).orderBy(asc(hrHolidays.day))
}
export async function saveHoliday(db: DB, ctx: AccessContext, input: unknown): Promise<Holiday> {
  assertGlobalSettings(ctx)
  const { previousDay, ...data } = parseInput(holidaySchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = previousDay ? await tx.select().from(hrHolidays).where(eq(hrHolidays.day, previousDay)) : []
    if (previousDay && !before) throw new NotFoundError()
    // Thêm mới hay đổi ngày đều không được ghi đè ngày lễ đã có.
    if (data.day !== previousDay) {
      const [taken] = await tx.select().from(hrHolidays).where(eq(hrHolidays.day, data.day))
      if (taken) throw new ValidationError(`Ngày này đã có ngày lễ "${taken.name}"`)
    }
    const [row] = previousDay
      ? await tx.update(hrHolidays).set(data).where(eq(hrHolidays.day, previousDay)).returning()
      : await tx.insert(hrHolidays).values(data).returning()
    await recordAudit(tx, ctx, {
      action: previousDay ? 'update' : 'create',
      entity: 'hr_holiday',
      summary: `Lưu ngày lễ ${data.day}`,
      before,
      after: row,
    })
    return row
  })
}
export async function listAttendanceMonth(db: DB, ctx: AccessContext, month: string): Promise<AttendanceRecord[]> {
  assertCanView(ctx, 'hr_attendance')
  return listAttendanceRows(db, month)
}
async function listAttendanceRows(db: DB, month: string, employeeId?: string): Promise<AttendanceRecord[]> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ValidationError('Tháng không hợp lệ')
  const [start] = dayBounds(`${month}-01`)
  const [end] = dayBounds(addMonths(`${month}-01`, 1))
  return db
    .select()
    .from(hrAttendance)
    .where(
      and(
        employeeId ? eq(hrAttendance.employeeId, employeeId) : undefined,
        or(
          and(gte(hrAttendance.day, `${month}-01`), lt(hrAttendance.day, addMonths(`${month}-01`, 1))),
          and(lt(hrAttendance.plannedStart, end), gt(hrAttendance.plannedEnd, start)),
          and(lt(hrAttendance.actualStart, end), gt(hrAttendance.actualEnd, start)),
        ),
      ),
    )
    .orderBy(asc(hrAttendance.day))
}
/** Thông tin tối thiểu để người có quyền lịch thấy ai nghỉ, không tiết lộ loại công. */
export async function listScheduleLeaves(db: DB, ctx: AccessContext, month: string) {
  assertCanView(ctx, 'hr_schedule')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ValidationError('Tháng không hợp lệ')
  return db
    .select({
      id: hrAttendance.id,
      employeeId: hrAttendance.employeeId,
      day: hrAttendance.day,
      name: hrEmployees.fullName,
    })
    .from(hrAttendance)
    .innerJoin(hrEmployees, eq(hrEmployees.id, hrAttendance.employeeId))
    .where(
      and(
        gte(hrAttendance.day, `${month}-01`),
        lt(hrAttendance.day, addMonths(`${month}-01`, 1)),
        or(eq(hrAttendance.kind, 'paid_leave'), eq(hrAttendance.kind, 'unpaid_leave')),
      ),
    )
    .orderBy(asc(hrAttendance.day))
}
/** Thứ làm việc của buồng phòng để dựng bảng công; không trả lương, giờ hay phụ cấp. */
export async function listWorkWeekdays(db: DB, ctx: AccessContext, month: string) {
  if (!canView(ctx, 'hr_schedule') && !canView(ctx, 'hr_attendance')) throw new ForbiddenError()
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ValidationError('Tháng không hợp lệ')
  const rows = await db
    .select({
      employeeId: hrEmploymentTerms.employeeId,
      effectiveDate: hrEmploymentTerms.effectiveDate,
      weeklySchedule: hrEmploymentTerms.weeklySchedule,
    })
    .from(hrEmploymentTerms)
    .innerJoin(hrEmployees, eq(hrEmployees.id, hrEmploymentTerms.employeeId))
    .where(and(eq(hrEmployees.group, 'housekeeping'), lt(hrEmploymentTerms.effectiveDate, addMonths(`${month}-01`, 1))))
    .orderBy(asc(hrEmploymentTerms.effectiveDate))
  return rows.map(({ employeeId, effectiveDate, weeklySchedule }) => ({
    employeeId,
    effectiveDate,
    weekdays: Object.entries(weeklySchedule ?? {})
      .filter(([, entry]) => entry !== null)
      .map(([weekday]) => Number(weekday)),
  }))
}
/** Dữ liệu cá nhân chỉ được xác định từ phiên đăng nhập. */
export async function listMyAttendanceMonth(db: DB, ctx: AccessContext, month: string) {
  const employeeId = await getMyEmployeeId(db, ctx)
  if (!employeeId) return []
  return (await listAttendanceRows(db, month, employeeId)).map(
    ({ id, day, kind, noNotice, actualStart, actualEnd, paidMinutes, note }) => ({
      id,
      day,
      kind,
      noNotice,
      actualStart,
      actualEnd,
      paidMinutes,
      note,
    }),
  )
}
/** Bản ghi công đầy đủ của chính người đăng nhập, dùng chung giao diện với trang quản lý. */
export async function listMyAttendanceRecords(db: DB, ctx: AccessContext, month: string): Promise<AttendanceRecord[]> {
  const employeeId = await getMyEmployeeId(db, ctx)
  return employeeId ? listAttendanceRows(db, month, employeeId) : []
}
export async function listAttendanceForPayroll(db: DB, ctx: AccessContext, month: string) {
  assertCanView(ctx, 'hr_payroll')
  return (await listAttendanceRows(db, month)).map(({ id, employeeId, day, kind }) => ({ id, employeeId, day, kind }))
}
export async function saveAttendance(db: DB, ctx: AccessContext, input: unknown): Promise<AttendanceRecord> {
  assertCan(ctx, 'hr_attendance')
  const { id, actualStart, actualEnd, allowNoShift, ...data } = parseInput(attendanceSchema, input)
  const actualFrom = actualStart ? new Date(actualStart) : null,
    actualTo = actualEnd ? new Date(actualEnd) : null
  if (data.kind === 'shift' && !data.shiftId && !allowNoShift) throw new ValidationError('Chọn ca dự kiến để chấm công')
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [employee] = await tx.select().from(hrEmployees).where(eq(hrEmployees.id, data.employeeId)).for('update')
    if (!employee) throw new NotFoundError()
    // Mức phạt CSKH tính theo số giờ của ca bị nghỉ.
    if (employee.group === 'customer_service' && data.noNotice && !data.shiftId)
      throw new ValidationError('Chọn ca bị nghỉ không báo trước')
    if (employee.group === 'housekeeping' && data.kind === 'holiday_work')
      throw new ValidationError('Ngày lễ của buồng phòng được tính tự động; đi trễ, về sớm thì ghi lệch giờ')
    if (employee.group === 'customer_service' && data.kind === 'variance')
      throw new ValidationError('CSKH ghi lệch giờ trực tiếp trên công theo ca')
    if (
      employee.group === 'customer_service' &&
      data.shiftId &&
      !['shift', 'paid_leave', 'unpaid_leave'].includes(data.kind)
    )
      throw new ValidationError('Loại công này không liên kết ca CSKH')
    if (data.day < employee.startDate || (employee.endDate && data.day > employee.endDate))
      throw new ValidationError('Ngày chấm công ngoài thời gian làm việc')
    const dayOf = (date: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: VN_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(date)
    if (
      (actualFrom && dayOf(actualFrom) < employee.startDate) ||
      (actualTo && employee.endDate && dayOf(new Date(actualTo.getTime() - 1)) > employee.endDate)
    )
      throw new ValidationError('Giờ chấm công ngoài thời gian làm việc')
    const [before] = id ? await tx.select().from(hrAttendance).where(eq(hrAttendance.id, id)).for('update') : []
    if (id && !before) throw new NotFoundError()
    if (before && before.kind !== data.kind) throw new ValidationError('Không thể đổi loại của bản ghi công')
    // Buồng phòng không có nghỉ có lương. Bản ghi cũ (nếu còn) vẫn sửa được, chỉ chặn thêm mới.
    if (!before && employee.group === 'housekeeping' && data.kind === 'paid_leave')
      throw new ValidationError('Buồng phòng không có nghỉ có lương; hãy ghi nghỉ không lương')
    if (before && (before.employeeId !== data.employeeId || before.day !== data.day || before.shiftId !== data.shiftId))
      throw new ValidationError('Không thể đổi nhân viên, ngày hoặc ca của bản ghi công')
    const [shift] = data.shiftId
      ? await tx
          .select()
          .from(hrShifts)
          .where(and(eq(hrShifts.id, data.shiftId), eq(hrShifts.employeeId, data.employeeId)))
      : []
    if (data.shiftId && (!shift || (!before && shift.deletedAt)))
      throw new ValidationError('Ca không tồn tại hoặc đã xóa')
    if (shift && !before && dayOf(shift.startsAt) !== data.day)
      throw new ValidationError('Ngày chấm công phải là ngày bắt đầu ca')
    const exclusiveEnd = (value: Date | null | undefined) => (value ? new Date(value.getTime() - 1) : null)
    const affectedDates = [
      before?.plannedStart,
      exclusiveEnd(before?.plannedEnd),
      before?.actualStart,
      exclusiveEnd(before?.actualEnd),
      shift?.startsAt,
      exclusiveEnd(shift?.endsAt),
      actualFrom,
      exclusiveEnd(actualTo),
    ].filter((v): v is Date => !!v)
    const months = [
      data.day.slice(0, 7),
      ...affectedDates.map((date) =>
        new Intl.DateTimeFormat('en-CA', { timeZone: VN_TIME_ZONE, year: 'numeric', month: '2-digit' }).format(date),
      ),
    ].sort()
    await lockPayroll(tx, months[0], months[months.length - 1])
    if (actualFrom && actualTo) {
      const [clash] = await tx
        .select({
          id: hrAttendance.id,
          kind: hrAttendance.kind,
          actualStart: hrAttendance.actualStart,
          actualEnd: hrAttendance.actualEnd,
        })
        .from(hrAttendance)
        .where(
          and(
            eq(hrAttendance.employeeId, data.employeeId),
            lt(hrAttendance.actualStart, actualTo),
            gt(hrAttendance.actualEnd, actualFrom),
            id ? ne(hrAttendance.id, id) : undefined,
          ),
        )
        .limit(1)
      if (clash && clash.actualStart && clash.actualEnd) {
        throw new ValidationError(
          `Giờ thực tế trùng với ${attendanceLabel(clash, employee.group)} ${formatMoment(clash.actualStart)} – ${formatMoment(clash.actualEnd)}. Hãy kiểm tra bản ghi đó.`,
        )
      }
    }
    const leaveKinds = ['unpaid_leave', 'paid_leave']
    const workKinds = ['shift', 'variance', 'overtime', 'holiday_work']
    if (leaveKinds.includes(data.kind) || workKinds.includes(data.kind)) {
      const existing = await tx
        .select()
        .from(hrAttendance)
        .where(and(eq(hrAttendance.employeeId, data.employeeId), id ? ne(hrAttendance.id, id) : undefined))
      const isWholeDayLeave = leaveKinds.includes(data.kind) && data.shiftId === null
      if (
        isWholeDayLeave &&
        existing.some((row) => row.day === data.day && row.shiftId === null && leaveKinds.includes(row.kind))
      )
        throw new ValidationError('Nhân viên đã có ngày nghỉ cả ngày này')
      const intersectsDay = (
        day: string,
        from: Date | null | undefined,
        to: Date | null | undefined,
        fallback: string,
      ) => {
        if (!from || !to) return day === fallback
        const [start, end] = dayBounds(day)
        return from < end && to > start
      }
      const conflict = existing.find((row) => {
        if (workKinds.includes(data.kind) && leaveKinds.includes(row.kind) && row.shiftId === null) {
          return intersectsDay(row.day, actualFrom ?? shift?.startsAt, actualTo ?? shift?.endsAt, data.day)
        }
        if (isWholeDayLeave && workKinds.includes(row.kind)) {
          return intersectsDay(data.day, row.actualStart ?? row.plannedStart, row.actualEnd ?? row.plannedEnd, row.day)
        }
        return false
      })
      if (conflict) {
        const from = conflict.actualStart ?? conflict.plannedStart
        const to = conflict.actualEnd ?? conflict.plannedEnd
        const when = from && to ? `${formatMoment(from)} – ${formatMoment(to)}` : formatDateVN(conflict.day)
        throw new ValidationError(
          `Ngày nghỉ cả ngày xung đột với ${attendanceLabel(conflict, employee.group)} ${when}. Hãy sửa bản ghi đó trước.`,
        )
      }
    }
    let plannedStart = before?.plannedStart ?? shift?.startsAt
    let plannedEnd = before?.plannedEnd ?? shift?.endsAt
    if (employee.group === 'housekeeping' && data.kind === 'variance' && !plannedStart) {
      const versions = await tx.select().from(hrEmploymentTerms).where(eq(hrEmploymentTerms.employeeId, employee.id))
      const schedule = resolveTerms(versions, data.day)?.weeklySchedule?.[
        String(new Date(`${data.day}T00:00:00Z`).getUTCDay())
      ]
      if (!schedule) throw new ValidationError('Thiếu lịch chuẩn có hiệu lực vào ngày chấm công')
      const [midnight] = dayBounds(data.day)
      const minutes = (value: string) => {
        const [hours, mins] = value.split(':').map(Number)
        return hours * 60 + mins
      }
      const start = minutes(schedule.start),
        end = minutes(schedule.end)
      plannedStart = new Date(midnight.getTime() + start * 60000)
      plannedEnd = new Date(midnight.getTime() + (end <= start ? end + 1440 : end) * 60000)
    }
    let plannedBreaks = before?.plannedBreaks ?? []
    if (employee.group === 'housekeeping' && data.kind === 'variance' && !before) {
      const versions = await tx.select().from(hrEmploymentTerms).where(eq(hrEmploymentTerms.employeeId, employee.id))
      const schedule = resolveTerms(versions, data.day)?.weeklySchedule?.[
        String(new Date(`${data.day}T00:00:00Z`).getUTCDay())
      ]
      if (!schedule) throw new ValidationError('Thiếu lịch chuẩn có hiệu lực vào ngày chấm công')
      if (schedule.breakMinutes > 0 && !schedule.breakStart)
        throw new ValidationError('Bổ sung giờ bắt đầu nghỉ trong lịch chuẩn trước khi ghi lệch giờ')
      if (schedule.breakMinutes > 0 && schedule.breakStart) {
        const [midnight] = dayBounds(data.day)
        const minutes = (value: string) => {
          const [hours, mins] = value.split(':').map(Number)
          return hours * 60 + mins
        }
        const time = minutes(schedule.breakStart),
          start = minutes(schedule.start)
        const breakStart = new Date(midnight.getTime() + (time < start ? time + 1440 : time) * 60000)
        plannedBreaks = [
          {
            start: breakStart.toISOString(),
            end: new Date(breakStart.getTime() + schedule.breakMinutes * 60000).toISOString(),
          },
        ]
      }
    }
    const values = {
      ...data,
      plannedBreaks,
      actualStart: actualFrom,
      actualEnd: actualTo,
      plannedStart,
      plannedEnd,
      createdBy: before?.createdBy ?? ctx.userId,
    }
    const [row] = id
      ? await tx
          .update(hrAttendance)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(hrAttendance.id, id))
          .returning()
      : await tx.insert(hrAttendance).values(values).returning()
    await recordAudit(tx, ctx, {
      action: id ? 'update' : 'create',
      entity: 'hr_attendance',
      entityId: row.id,
      summary: 'Lưu chấm công',
      before,
      after: row,
    })
    return row
  })
}
/** Xóa bản ghi nhập nhầm, giữ nhật ký và bảo vệ kỳ lương đã chốt. */
export async function deleteAttendance(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCan(ctx, 'hr_attendance')
  await db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [row] = await tx.select().from(hrAttendance).where(eq(hrAttendance.id, id)).for('update')
    if (!row) throw new NotFoundError()
    const monthOf = (date: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: VN_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
      }).format(date)
    const dates = [
      row.plannedStart,
      row.plannedEnd && new Date(row.plannedEnd.getTime() - 1),
      row.actualStart,
      row.actualEnd && new Date(row.actualEnd.getTime() - 1),
    ].filter((date): date is Date => !!date)
    const months = [row.day.slice(0, 7), ...dates.map(monthOf)].sort()
    await lockPayroll(tx, months[0], months[months.length - 1])
    const [linked] = await tx
      .select({ id: hrAdjustments.id })
      .from(hrAdjustments)
      .where(eq(hrAdjustments.attendanceId, id))
      .limit(1)
    if (linked) throw new ValidationError('Bản ghi đã liên kết khoản điều chỉnh, không thể xóa')
    await tx.delete(hrAttendance).where(eq(hrAttendance.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'hr_attendance',
      entityId: id,
      summary: 'Xóa bản ghi chấm công nhập nhầm',
      before: row,
    })
  })
}
export async function generateHousekeepingShifts(db: DB, ctx: AccessContext, input: unknown): Promise<ShiftView[]> {
  assertCan(ctx, 'hr_schedule')
  const { employeeId, weekStart } = parseInput(generateSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [employee] = await tx.select().from(hrEmployees).where(eq(hrEmployees.id, employeeId))
    if (!employee || employee.group !== 'housekeeping') throw new ValidationError('Chọn nhân viên buồng phòng')
    const versions = await tx.select().from(hrEmploymentTerms).where(eq(hrEmploymentTerms.employeeId, employeeId))
    const created: ShiftView[] = []
    for (let i = 0; i < 7; i++) {
      const day = addDays(weekStart, i)
      if (day < employee.startDate || (employee.endDate && day > employee.endDate)) continue
      const entry = resolveTerms(versions, day)?.weeklySchedule?.[String(new Date(`${day}T00:00:00Z`).getUTCDay())]
      if (!entry) continue
      const [start] = dayBounds(day),
        [end] = dayBounds(addDays(day, entry.end <= entry.start ? 1 : 0))
      const minutes = (v: string) => {
        const [h, m] = v.split(':').map(Number)
        return (h * 60 + m) * 60000
      }
      const startsAt = new Date(start.getTime() + minutes(entry.start)),
        endsAt = new Date(end.getTime() + minutes(entry.end))
      const [dayStart, dayEnd] = dayBounds(day)
      const [existing] = await tx
        .select({ id: hrShifts.id })
        .from(hrShifts)
        .where(
          and(
            eq(hrShifts.employeeId, employeeId),
            isNull(hrShifts.deletedAt),
            or(
              and(gte(hrShifts.startsAt, dayStart), lt(hrShifts.startsAt, dayEnd)),
              and(lt(hrShifts.startsAt, endsAt), gt(hrShifts.endsAt, startsAt)),
            ),
          ),
        )
        .limit(1)
      if (existing) continue
      try {
        created.push(
          await saveShift(tx as unknown as DB, ctx, {
            employeeId,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
          }),
        )
      } catch (error) {
        if (!(error instanceof ValidationError) || error.message !== 'Nhân viên đã có ca trùng thời gian') throw error
      }
    }
    return created
  })
}

export async function deleteHoliday(db: DB, ctx: AccessContext, day: string): Promise<void> {
  assertGlobalSettings(ctx)
  await db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = await tx.select().from(hrHolidays).where(eq(hrHolidays.day, day))
    if (!before) throw new NotFoundError()
    await lockPayroll(tx, day.slice(0, 7), day.slice(0, 7))
    await tx.delete(hrHolidays).where(eq(hrHolidays.day, day))
    await recordAudit(tx, ctx, { action: 'delete', entity: 'hr_holiday', summary: `Xoá ngày lễ ${day}`, before })
  })
}

/** Chỉ xoá được khi các kỳ mà mức lương này đang áp dụng đều còn mở. */
export async function deleteEmploymentTerms(db: DB, ctx: AccessContext, id: string) {
  assertCan(ctx, 'hr')
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = await tx.select().from(hrEmploymentTerms).where(eq(hrEmploymentTerms.id, id))
    if (!before) throw new NotFoundError()
    const [next] = await tx
      .select({ effectiveDate: hrEmploymentTerms.effectiveDate })
      .from(hrEmploymentTerms)
      .where(
        and(
          eq(hrEmploymentTerms.employeeId, before.employeeId),
          gt(hrEmploymentTerms.effectiveDate, before.effectiveDate),
        ),
      )
      .orderBy(asc(hrEmploymentTerms.effectiveDate))
      .limit(1)
    await lockPayroll(
      tx,
      before.effectiveDate.slice(0, 7),
      next ? addDays(next.effectiveDate, -1).slice(0, 7) : undefined,
    )
    await tx.delete(hrEmploymentTerms).where(eq(hrEmploymentTerms.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'hr_employment_terms',
      entityId: id,
      summary: 'Xoá mức lương',
      before,
    })
    return { employeeId: before.employeeId }
  })
}
