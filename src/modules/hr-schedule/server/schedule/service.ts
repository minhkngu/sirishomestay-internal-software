import { and, asc, eq, gt, gte, inArray, isNull, lt, lte, ne } from 'drizzle-orm'
import { hrAttendance, hrEmployees, hrShifts, hrShiftTemplates } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, NotFoundError, type AccessContext } from '@/domain/access'
import { addDays, daysInMonth, VN_TIME_ZONE } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'
import { dayBounds } from '@/domain/hr-schedule'
import { getMyEmployeeId } from '@/modules/hr'
import { lockPayroll } from '@/modules/hr-core'
import { daySchema, moveShiftSchema, shiftSchema } from './schemas'

const monthOf = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: VN_TIME_ZONE, year: 'numeric', month: '2-digit' }).format(d)

export type ShiftView = {
  id: string
  employeeId: string
  employeeName: string
  templateId?: string | null
  startsAt: string
  endsAt: string
  note: string
}
export type MyShiftView = Omit<ShiftView, 'employeeId' | 'employeeName'>

async function listShifts(db: DB, weekStart: string, employeeId?: string, days = 7): Promise<ShiftView[]> {
  const day = parseInput(daySchema, weekStart)
  const [start] = dayBounds(day)
  const [end] = dayBounds(addDays(day, days))
  const rows = await db
    .select({ shift: hrShifts, employeeName: hrEmployees.fullName })
    .from(hrShifts)
    .innerJoin(hrEmployees, eq(hrEmployees.id, hrShifts.employeeId))
    .where(
      and(
        isNull(hrShifts.deletedAt),
        lt(hrShifts.startsAt, end),
        gt(hrShifts.endsAt, start),
        employeeId ? eq(hrShifts.employeeId, employeeId) : undefined,
      ),
    )
    .orderBy(asc(hrShifts.startsAt), asc(hrShifts.id))
  return rows.map(({ shift, employeeName }) => ({
    id: shift.id,
    employeeId: shift.employeeId,
    employeeName,
    templateId: shift.templateId,
    startsAt: shift.startsAt.toISOString(),
    endsAt: shift.endsAt.toISOString(),
    note: shift.note,
  }))
}
export async function listWeekShifts(db: DB, ctx: AccessContext, weekStart: string): Promise<ShiftView[]> {
  assertCanView(ctx, 'hr_schedule')
  return listShifts(db, weekStart)
}
export async function listMyWeekShifts(db: DB, ctx: AccessContext, weekStart: string): Promise<MyShiftView[]> {
  const id = await getMyEmployeeId(db, ctx)
  if (!id) return []
  return (await listShifts(db, weekStart, id)).map(({ id: shiftId, startsAt, endsAt, note }) => ({
    id: shiftId,
    startsAt,
    endsAt,
    note,
  }))
}
export async function listMonthShifts(db: DB, ctx: AccessContext, month: string): Promise<ShiftView[]> {
  assertCanView(ctx, 'hr_schedule')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ValidationError('Tháng không hợp lệ')
  return listShifts(db, `${month}-01`, undefined, daysInMonth(month))
}
/** Dữ liệu ca dùng cho nhập công, không cấp quyền quản lý lịch. */
export async function listAttendanceMonthShifts(db: DB, ctx: AccessContext, month: string): Promise<ShiftView[]> {
  assertCanView(ctx, 'hr_attendance')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ValidationError('Tháng không hợp lệ')
  return listShifts(db, `${month}-01`, undefined, daysInMonth(month))
}
export async function listMyMonthShifts(db: DB, ctx: AccessContext, month: string): Promise<MyShiftView[]> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ValidationError('Tháng không hợp lệ')
  const employeeId = await getMyEmployeeId(db, ctx)
  if (!employeeId) return []
  return (await listShifts(db, `${month}-01`, employeeId, daysInMonth(month))).map(
    ({ id, startsAt, endsAt, note }) => ({ id, startsAt, endsAt, note }),
  )
}
export async function saveShift(db: DB, ctx: AccessContext, input: unknown): Promise<ShiftView> {
  assertCan(ctx, 'hr_schedule')
  const { id, startsAt, endsAt, ...data } = parseInput(shiftSchema, input)
  const start = new Date(startsAt),
    end = new Date(endsAt)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = id ? await tx.select().from(hrShifts).where(eq(hrShifts.id, id)).for('update') : []
    if (id && (!before || before.deletedAt)) throw new NotFoundError()
    // Ca đã chấm công vẫn đổi được giờ trong ngày; giờ dự kiến của bản ghi công đổi theo.
    let records: (typeof hrAttendance.$inferSelect)[] = []
    if (
      before &&
      (before.employeeId !== data.employeeId ||
        before.startsAt.getTime() !== start.getTime() ||
        before.endsAt.getTime() !== end.getTime())
    ) {
      records = await tx.select().from(hrAttendance).where(eq(hrAttendance.shiftId, before.id)).for('update')
      if (
        records.length &&
        (before.employeeId !== data.employeeId ||
          dayBounds(records[0].day)[0] > start ||
          dayBounds(records[0].day)[1] <= start)
      )
        throw new ValidationError('Ca đã có chấm công; không thể đổi nhân viên hoặc ngày của ca')
    }
    const months = [
      monthOf(start),
      monthOf(new Date(end.getTime() - 1)),
      ...(before ? [monthOf(before.startsAt), monthOf(new Date(before.endsAt.getTime() - 1))] : []),
    ].sort()
    await lockPayroll(tx, months[0], months[months.length - 1])
    const ids = [...new Set([data.employeeId, ...(before ? [before.employeeId] : [])])].sort()
    const employees = await tx
      .select()
      .from(hrEmployees)
      .where(inArray(hrEmployees.id, ids))
      .orderBy(asc(hrEmployees.id))
      .for('update')
    const employee = employees.find((e) => e.id === data.employeeId)
    if (!employee) throw new NotFoundError('Không tìm thấy nhân viên')
    const dayOf = (value: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: VN_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(value)
    if (
      dayOf(start) < employee.startDate ||
      (employee.endDate && dayOf(new Date(end.getTime() - 1)) > employee.endDate)
    )
      throw new ValidationError('Ca ngoài thời gian làm việc')
    if (
      !before ||
      before.employeeId !== data.employeeId ||
      before.startsAt.getTime() !== start.getTime() ||
      before.endsAt.getTime() !== end.getTime()
    ) {
      const leaves = await tx
        .select({ day: hrAttendance.day, shiftId: hrAttendance.shiftId })
        .from(hrAttendance)
        .where(
          and(
            eq(hrAttendance.employeeId, data.employeeId),
            inArray(hrAttendance.kind, ['paid_leave', 'unpaid_leave']),
            gte(hrAttendance.day, dayOf(start)),
            lte(hrAttendance.day, dayOf(new Date(end.getTime() - 1))),
          ),
        )
      if (leaves.some((leave) => leave.day === dayOf(start) || leave.shiftId === null))
        throw new ValidationError('Ca trùng với ngày nghỉ của nhân viên')
    }
    {
      const [dayStart, dayEnd] = dayBounds(dayOf(start))
      const [sameDay] = await tx
        .select({ id: hrShifts.id })
        .from(hrShifts)
        .where(
          and(
            eq(hrShifts.employeeId, data.employeeId),
            isNull(hrShifts.deletedAt),
            gte(hrShifts.startsAt, dayStart),
            lt(hrShifts.startsAt, dayEnd),
            id ? ne(hrShifts.id, id) : undefined,
          ),
        )
        .limit(1)
      if (sameDay) throw new ValidationError('Nhân viên chỉ được có một ca mỗi ngày')
    }
    const [clash] = await tx
      .select({ id: hrShifts.id })
      .from(hrShifts)
      .where(
        and(
          eq(hrShifts.employeeId, data.employeeId),
          isNull(hrShifts.deletedAt),
          lt(hrShifts.startsAt, end),
          gt(hrShifts.endsAt, start),
          id ? ne(hrShifts.id, id) : undefined,
        ),
      )
      .limit(1)
    if (clash) throw new ValidationError('Nhân viên đã có ca trùng thời gian')
    const templateId = data.templateId === undefined ? (before?.templateId ?? null) : data.templateId
    if (templateId) {
      const [template] = await tx
        .select({ id: hrShiftTemplates.id })
        .from(hrShiftTemplates)
        .where(eq(hrShiftTemplates.id, templateId))
      if (!template) throw new ValidationError('Mẫu ca không tồn tại')
    }
    const values = { ...data, templateId, startsAt: start, endsAt: end }
    const [row] = id
      ? await tx
          .update(hrShifts)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(hrShifts.id, id))
          .returning()
      : await tx.insert(hrShifts).values(values).returning()
    for (const record of records) {
      // Giữ `updatedAt`: giờ thực tế không đổi, và form đang mở vẫn lưu tiếp được công trong cùng giao dịch.
      const [after] = await tx
        .update(hrAttendance)
        .set({ plannedStart: start, plannedEnd: end })
        .where(eq(hrAttendance.id, record.id))
        .returning()
      await recordAudit(tx, ctx, {
        action: 'update',
        entity: 'hr_attendance',
        entityId: record.id,
        summary: 'Đổi giờ dự kiến theo ca',
        before: record,
        after,
      })
    }
    await recordAudit(tx, ctx, {
      action: id ? 'update' : 'create',
      entity: 'hr_shift',
      entityId: row.id,
      summary: `${id ? 'Sửa' : 'Thêm'} ca của ${employee.fullName}`,
      before,
      after: row,
    })
    return {
      id: row.id,
      employeeId: row.employeeId,
      employeeName: employee.fullName,
      templateId: row.templateId,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      note: row.note,
    }
  })
}
/** Chuyển ca hoặc đổi nhân viên, từ chối nếu ca đã thay đổi sau khi tải lịch. */
export async function moveShift(db: DB, ctx: AccessContext, input: unknown): Promise<ShiftView> {
  assertCan(ctx, 'hr_schedule')
  const data = parseInput(moveShiftSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = await tx.select().from(hrShifts).where(eq(hrShifts.id, data.id)).for('update')
    if (!before || before.deletedAt) throw new NotFoundError()
    if (
      before.employeeId !== data.expectedEmployeeId ||
      before.startsAt.getTime() !== Date.parse(data.expectedStartsAt) ||
      before.endsAt.getTime() !== Date.parse(data.expectedEndsAt)
    )
      throw new ValidationError('Ca đã thay đổi; hãy tải lại lịch')
    const [employee] = await tx
      .select({ group: hrEmployees.group })
      .from(hrEmployees)
      .where(eq(hrEmployees.id, data.employeeId))
    if (!employee || employee.group !== 'customer_service')
      throw new ValidationError('Chọn nhân viên chăm sóc khách hàng')
    const [leave] = await tx
      .select({ id: hrAttendance.id })
      .from(hrAttendance)
      .where(
        and(
          eq(hrAttendance.employeeId, data.employeeId),
          eq(hrAttendance.day, data.day),
          inArray(hrAttendance.kind, ['paid_leave', 'unpaid_leave']),
        ),
      )
      .limit(1)
    if (leave) throw new ValidationError('Nhân viên đã có ngày nghỉ trong ngày này')
    const oldDay = new Intl.DateTimeFormat('en-CA', {
      timeZone: VN_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(before.startsAt)
    const delta = dayBounds(data.day)[0].getTime() - dayBounds(oldDay)[0].getTime()
    return saveShift(tx as unknown as DB, ctx, {
      id: before.id,
      employeeId: data.employeeId,
      startsAt: new Date(before.startsAt.getTime() + delta).toISOString(),
      endsAt: new Date(before.endsAt.getTime() + delta).toISOString(),
      note: before.note,
    })
  })
}
export async function deleteShift(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCan(ctx, 'hr_schedule')
  await db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = await tx.select().from(hrShifts).where(eq(hrShifts.id, id)).for('update')
    if (!before || before.deletedAt) throw new NotFoundError()
    await lockPayroll(tx, monthOf(before.startsAt), monthOf(new Date(before.endsAt.getTime() - 1)))
    await tx.select({ id: hrEmployees.id }).from(hrEmployees).where(eq(hrEmployees.id, before.employeeId)).for('update')
    await tx.update(hrShifts).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(hrShifts.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'hr_shift',
      entityId: id,
      summary: 'Xóa ca nhân sự',
      before,
    })
  })
}
