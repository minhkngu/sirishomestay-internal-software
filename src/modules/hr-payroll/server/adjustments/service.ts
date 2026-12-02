import { asc, eq } from 'drizzle-orm'
import { hrAdjustments, hrAttendance, hrEmployees, hrSalaryAdvances, hrViolationRules } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, NotFoundError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'
import { lockPayroll } from '@/modules/hr-core'
import { advanceSchema, allowanceSchema, ruleSchema, violationSchema } from './schemas'

export async function listAdjustments(db: DB, ctx: AccessContext) {
  assertCanView(ctx, 'hr_payroll')
  const [rules, adjustments, advances] = await Promise.all([
    db.select().from(hrViolationRules).orderBy(asc(hrViolationRules.name)),
    db.select().from(hrAdjustments).orderBy(asc(hrAdjustments.day)),
    db.select().from(hrSalaryAdvances).orderBy(asc(hrSalaryAdvances.paidOn)),
  ])
  return { rules, adjustments, advances }
}
export async function listViolationRules(db: DB, ctx: AccessContext) {
  assertCanView(ctx, 'settings')
  return db.select().from(hrViolationRules).orderBy(asc(hrViolationRules.name))
}
export async function saveViolationRule(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'settings')
  const { id, ...data } = parseInput(ruleSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = id ? await tx.select().from(hrViolationRules).where(eq(hrViolationRules.id, id)) : []
    if (id && !before) throw new NotFoundError()
    const [row] = id
      ? await tx.update(hrViolationRules).set(data).where(eq(hrViolationRules.id, id)).returning()
      : await tx.insert(hrViolationRules).values(data).returning()
    await recordAudit(tx, ctx, {
      action: id ? 'update' : 'create',
      entity: 'hr_violation_rule',
      entityId: row.id,
      summary: 'Lưu quy chuẩn vi phạm',
      before,
      after: row,
    })
    return row
  })
}
export async function recordViolation(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const data = parseInput(violationSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx, data.day.slice(0, 7), data.day.slice(0, 7))
    const [employee] = await tx.select().from(hrEmployees).where(eq(hrEmployees.id, data.employeeId)).for('update')
    if (!employee) throw new NotFoundError()
    const [rule] = await tx.select().from(hrViolationRules).where(eq(hrViolationRules.id, data.ruleId))
    if (!rule || !rule.active) throw new ValidationError('Quy chuẩn không còn sử dụng')
    if (data.attendanceId) {
      const [attendance] = await tx.select().from(hrAttendance).where(eq(hrAttendance.id, data.attendanceId))
      if (!attendance || attendance.employeeId !== data.employeeId || attendance.day !== data.day)
        throw new ValidationError('Bản ghi công không phù hợp')
      if (
        !['shift', 'variance'].includes(attendance.kind) ||
        !attendance.plannedStart ||
        !attendance.plannedEnd ||
        !attendance.actualStart ||
        !attendance.actualEnd ||
        (attendance.actualStart <= attendance.plannedStart && attendance.actualEnd >= attendance.plannedEnd)
      )
        throw new ValidationError('Bản ghi không có thiếu công đã xác định')
      // Thiếu phút đã được tính trong công: chỉ lưu sự kiện, không trừ tiền lần nữa.
    }
    const [row] = await tx
      .insert(hrAdjustments)
      .values({
        employeeId: data.employeeId,
        day: data.day,
        kind: 'violation',
        amount: data.attendanceId ? '0' : rule.amount,
        description: `${rule.code} — ${rule.name}${data.note ? `: ${data.note}` : ''}`,
        ruleId: rule.id,
        ruleAmountSnapshot: rule.amount,
        attendanceId: data.attendanceId,
        createdBy: ctx.userId,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'hr_adjustment',
      entityId: row.id,
      summary: 'Ghi nhận vi phạm',
      after: row,
    })
    return row
  })
}
export async function recordAllowance(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const data = parseInput(allowanceSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx, data.day.slice(0, 7), data.day.slice(0, 7))
    const [row] = await tx
      .insert(hrAdjustments)
      .values({ ...data, kind: 'allowance', createdBy: ctx.userId })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'hr_adjustment',
      entityId: row.id,
      summary: 'Ghi phụ cấp phát sinh',
      after: row,
    })
    return row
  })
}
export async function recordSalaryAdvance(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const data = parseInput(advanceSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx, data.startMonth)
    const [row] = await tx
      .insert(hrSalaryAdvances)
      .values({ ...data, createdBy: ctx.userId })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'hr_advance',
      entityId: row.id,
      summary: 'Ghi khoản ứng lương',
      after: row,
    })
    return row
  })
}
