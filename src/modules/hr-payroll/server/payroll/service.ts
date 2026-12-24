import { dayBounds } from '@/domain/hr-schedule'
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm'
import {
  hrAdjustments,
  hrAdvanceRecoveries,
  hrAttendance,
  hrEmployees,
  hrEmploymentTerms,
  hrHolidays,
  hrPayrollVersions,
  hrPayrollDisbursements,
  hrSalaryAdvances,
  hrShifts,
  hrShiftTemplates,
} from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, NotFoundError, type AccessContext } from '@/domain/access'
import { addMonths } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import { COUNTED_ADVANCE_STATUSES, DEDUCTED_ADVANCE_STATUS } from '../../domain/advance-status'
import { calculateMonthlyPayroll, type PayrollDraft } from '../../domain/payroll'
import { lockPayroll } from '@/modules/hr-core'
import { getMyEmployeeId } from '@/modules/hr'
import { toPayrollDisplay } from '../../domain/payroll-display'

export type FinalizedPayroll = {
  month: string
  version: number
  status: 'finalized'
  snapshot: PayrollDraft
  finalizedAt: Date
}
const validMonth = (month: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ValidationError('Tháng không hợp lệ')
}
function cents(value: string): bigint {
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole) * BigInt(100) + BigInt((fraction + '00').slice(0, 2))
}
function fromCents(value: bigint): string {
  const safe = value < BigInt(0) ? BigInt(0) : value
  return `${safe / BigInt(100)}.${String(safe % BigInt(100)).padStart(2, '0')}`
}
export async function calculate(
  db: DB,
  month: string,
  employeeId?: string,
  /** Chỉ tính công, lịch, khoản cộng trừ đến hết ngày này (mức ứng tối đa). */
  asOf?: string,
): Promise<PayrollDraft> {
  const shiftTemplates = await db
    .select({ id: hrShiftTemplates.id, startTime: hrShiftTemplates.startTime, endTime: hrShiftTemplates.endTime })
    .from(hrShiftTemplates)
  const [employees, terms, shifts, attendance, holidays, adjustments, advances, recoveries, disbursements, finalized] =
    await Promise.all([
      db
        .select()
        .from(hrEmployees)
        .where(employeeId ? eq(hrEmployees.id, employeeId) : undefined),
      db
        .select()
        .from(hrEmploymentTerms)
        .where(employeeId ? eq(hrEmploymentTerms.employeeId, employeeId) : undefined),
      db
        .select()
        .from(hrShifts)
        .where(employeeId ? eq(hrShifts.employeeId, employeeId) : undefined),
      db
        .select()
        .from(hrAttendance)
        .where(employeeId ? eq(hrAttendance.employeeId, employeeId) : undefined),
      db.select().from(hrHolidays),
      db
        .select()
        .from(hrAdjustments)
        .where(employeeId ? eq(hrAdjustments.employeeId, employeeId) : undefined),
      db
        .select()
        .from(hrSalaryAdvances)
        .where(
          and(
            eq(hrSalaryAdvances.status, DEDUCTED_ADVANCE_STATUS),
            employeeId ? eq(hrSalaryAdvances.employeeId, employeeId) : undefined,
          ),
        ),
      db
        .select({ advanceId: hrAdvanceRecoveries.advanceId, amount: hrAdvanceRecoveries.amount })
        .from(hrAdvanceRecoveries)
        .innerJoin(hrPayrollVersions, eq(hrAdvanceRecoveries.versionId, hrPayrollVersions.id))
        .innerJoin(hrSalaryAdvances, eq(hrAdvanceRecoveries.advanceId, hrSalaryAdvances.id))
        .where(
          and(
            eq(hrPayrollVersions.status, 'finalized'),
            lt(hrPayrollVersions.month, month),
            inArray(hrSalaryAdvances.status, COUNTED_ADVANCE_STATUSES),
            employeeId ? eq(hrSalaryAdvances.employeeId, employeeId) : undefined,
          ),
        ),
      db
        .select()
        .from(hrPayrollDisbursements)
        .where(
          and(
            lt(hrPayrollDisbursements.month, addMonths(`${month}-01`, 1).slice(0, 7)),
            employeeId ? eq(hrPayrollDisbursements.employeeId, employeeId) : undefined,
          ),
        ),
      db
        .select({
          month: hrPayrollVersions.month,
          snapshot: employeeId
            ? sql<PayrollDraft>`jsonb_build_object('employees', coalesce((select jsonb_agg(item) from jsonb_array_elements(${hrPayrollVersions.snapshot}->'employees') item where item->>'employeeId' = ${employeeId}), '[]'::jsonb))`
            : hrPayrollVersions.snapshot,
        })
        .from(hrPayrollVersions)
        .where(
          and(
            eq(hrPayrollVersions.status, 'finalized'),
            lt(hrPayrollVersions.month, addMonths(`${month}-01`, 1).slice(0, 7)),
          ),
        ),
    ])
  const finalizedEmployees = new Set(
    finalized.flatMap((row) =>
      ((row.snapshot as PayrollDraft).employees ?? []).map((employee) => `${row.month}:${employee.employeeId}`),
    ),
  )
  const priorDisbursementRecoveries = disbursements
    .filter((row) => row.month < month && !finalizedEmployees.has(`${row.month}:${row.employeeId}`))
    .flatMap((row) => row.recoveries)
  const draft = calculateMonthlyPayroll({
    month,
    employees: asOf
      ? employees.map((e) => ({ ...e, endDate: e.endDate && e.endDate < asOf ? e.endDate : asOf }))
      : employees,
    terms,
    shifts: asOf ? shifts.filter((s) => s.startsAt < dayBounds(asOf)[1]) : shifts,
    shiftTemplates,
    attendance: asOf ? attendance.filter((a) => a.day <= asOf) : attendance,
    holidays,
    adjustments: (asOf ? adjustments.filter((a) => a.day <= asOf) : adjustments).filter(
      (a): a is typeof a & { kind: 'allowance' | 'violation' | 'bonus' } =>
        a.kind === 'allowance' || a.kind === 'violation' || a.kind === 'bonus',
    ),
    advances: advances.map((a) => ({
      ...a,
      remaining: fromCents(
        cents(a.amount) -
          recoveries.filter((r) => r.advanceId === a.id).reduce((sum, r) => sum + cents(r.amount), BigInt(0)) -
          priorDisbursementRecoveries
            .filter((r) => r.advanceId === a.id)
            .reduce((sum, r) => sum + cents(String(r.amount)), BigInt(0)),
      ),
    })),
  })
  const legacy = finalized.find((row) => row.month === month)?.snapshot as PayrollDraft | undefined
  // Tiền nhân viên chi hộ không phải lương: theo dõi và hoàn riêng ở quỹ tiền mặt.
  for (const employee of draft.employees) {
    const legacyEmployee = legacy?.employees.find((item) => item.employeeId === employee.employeeId)
    const saved = disbursements.find((row) => row.month === month && row.employeeId === employee.employeeId)
    const fixed = legacyEmployee?.advanceRecoveries ?? saved?.recoveries
    if (!fixed) continue
    employee.lines = employee.lines.filter((line) => line.kind !== 'advance')
    for (const recovery of fixed)
      employee.lines.push({
        kind: 'advance',
        amount: -recovery.amount,
        description: 'Ứng lương',
        sourceId: recovery.advanceId,
        paidOn: advances.find((item) => item.id === recovery.advanceId)?.paidOn,
      })
    employee.advanceRecoveries = fixed
    employee.payable = employee.lines.reduce((sum, line) => sum + line.amount, 0)
  }
  draft.total = draft.employees.reduce((sum, item) => sum + item.payable, 0)
  return draft
}
export type AdvanceLimit = { max: number; earned: number; owed: number }

/**
 * Mức ứng tối đa tính đến hôm nay: lương đã làm được trong tháng trừ khoản đã chi chưa trừ lương và khoản đang chờ chi.
 * Ngày nghỉ chưa dùng chưa tính vì chỉ chắc chắn khi hết tháng. Null khi hồ sơ chưa đủ để tính lương.
 */
export async function advanceLimit(db: DB, employeeId: string, today: string): Promise<AdvanceLimit | null> {
  const draft = await calculate(db, today.slice(0, 7), employeeId, today)
  const employee = draft.employees.find((item) => item.employeeId === employeeId)
  if (!employee) return null
  const earned = employee.lines
    .filter((line) => line.kind !== 'advance' && line.kind !== 'unused_leave')
    .reduce((sum, line) => sum + line.amount, 0)
  if (!earned && employee.missing.length) return null
  // Khoản đã duyệt đang chờ chi chưa trừ lương nhưng đã hẹn chi, nên vẫn giảm mức còn ứng được.
  const waiting = await db
    .select({ amount: hrSalaryAdvances.amount })
    .from(hrSalaryAdvances)
    .where(and(eq(hrSalaryAdvances.employeeId, employeeId), eq(hrSalaryAdvances.status, 'pending')))
  const owed =
    (draft.evidence?.advances ?? [])
      .filter((a) => a.employeeId === employeeId)
      .reduce((sum, a) => sum + Number(a.remaining), 0) + waiting.reduce((sum, a) => sum + Number(a.amount), 0)
  return { max: Math.max(0, Math.floor(earned - owed)), earned, owed }
}

export async function getPayrollMonth(
  db: DB,
  ctx: AccessContext,
  month: string,
): Promise<PayrollDraft | FinalizedPayroll> {
  assertCanView(ctx, 'hr_payroll')
  validMonth(month)
  return calculate(db, month)
}
/** Chỉ trả lương hiện tại của nhân viên liên kết với phiên đăng nhập. */
export async function getMyPayroll(db: DB, ctx: AccessContext, month: string) {
  validMonth(month)
  const employeeId = await getMyEmployeeId(db, ctx)
  if (!employeeId) return null
  const draft = await calculate(db, month, employeeId)
  const employee = draft.employees.find((item) => item.employeeId === employeeId)
  if (!employee) return null
  // Cùng dữ liệu hiển thị như trang quản lý (giờ ca thực tế, ngày vi phạm) nhưng chỉ của chính người này.
  const display = toPayrollDisplay({ ...draft, employees: [employee] })
  return {
    month,
    gross: employee.gross,
    payable: employee.payable,
    lines: employee.lines,
    employee: display.payroll.employees[0],
    // Chỉ giữ mức quy chuẩn của các khoản vi phạm nằm trong lương của chính người này.
    violations: display.violations.filter((item) => employee.lines.some((line) => line.sourceId === item.id)),
  }
}
/** Tương thích với mã gọi cũ; hiện không còn yêu cầu chốt kỳ. */
export const getMyFinalizedPayroll = getMyPayroll
export async function listPayrollVersions(db: DB, ctx: AccessContext, month: string) {
  assertCanView(ctx, 'hr_payroll')
  validMonth(month)
  return db
    .select()
    .from(hrPayrollVersions)
    .where(eq(hrPayrollVersions.month, month))
    .orderBy(desc(hrPayrollVersions.version))
}
export async function finalizePayroll(db: DB, ctx: AccessContext, month: string): Promise<FinalizedPayroll> {
  assertCan(ctx, 'hr_payroll')
  validMonth(month)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const active = await tx
      .select()
      .from(hrPayrollVersions)
      .where(eq(hrPayrollVersions.status, 'finalized'))
      .orderBy(desc(hrPayrollVersions.month))
    if (active.some((row) => row.month === month)) throw new ValidationError('Kỳ lương đã chốt')
    if (active[0] && addMonths(`${active[0].month}-01`, 1).slice(0, 7) !== month)
      throw new ValidationError('Chỉ được chốt kỳ liền sau kỳ đã chốt gần nhất')
    const versions = await tx.select().from(hrPayrollVersions).orderBy(desc(hrPayrollVersions.month))
    const earliestReopened = versions
      .filter((row) => row.status === 'reopened' && (!active[0] || row.month > active[0].month))
      .map((row) => row.month)
      .sort()[0]
    if (earliestReopened && month > earliestReopened) throw new ValidationError('Cần chốt lại kỳ đã mở trước')
    const draft = await calculate(tx as unknown as DB, month)
    if (!draft.employees.length) throw new ValidationError('Chưa có nhân viên để chốt lương')
    if (draft.missing.length) throw new ValidationError(`Không thể chốt: ${draft.missing.join('; ')}`)
    const [last] = await tx
      .select()
      .from(hrPayrollVersions)
      .where(eq(hrPayrollVersions.month, month))
      .orderBy(desc(hrPayrollVersions.version))
      .limit(1)
    const [row] = await tx
      .insert(hrPayrollVersions)
      .values({
        month,
        version: (last?.version ?? 0) + 1,
        status: 'finalized',
        snapshot: draft,
        finalizedBy: ctx.userId,
      })
      .returning()
    const allocations = draft.employees.flatMap((employee) =>
      employee.advanceRecoveries.map((r) => ({ versionId: row.id, advanceId: r.advanceId, amount: String(r.amount) })),
    )
    if (allocations.length) await tx.insert(hrAdvanceRecoveries).values(allocations)
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'hr_payroll',
      entityId: row.id,
      summary: `Chốt lương tháng ${month}, phiên bản ${row.version}`,
    })
    return { month, version: row.version, status: 'finalized', snapshot: draft, finalizedAt: row.finalizedAt }
  })
}
export async function reopenPayroll(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  assertCan(ctx, 'hr_payroll')
  if (
    !input ||
    typeof input !== 'object' ||
    !('month' in input) ||
    !('reason' in input) ||
    typeof input.month !== 'string' ||
    typeof input.reason !== 'string' ||
    !input.reason.trim()
  )
    throw new ValidationError('Nhập kỳ lương và lý do mở lại')
  const month = input.month,
    reason = input.reason.trim()
  validMonth(month)
  await db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [latest] = await tx
      .select()
      .from(hrPayrollVersions)
      .where(eq(hrPayrollVersions.status, 'finalized'))
      .orderBy(desc(hrPayrollVersions.month))
      .limit(1)
    if (!latest) throw new NotFoundError('Không có kỳ lương đã chốt')
    if (latest.month !== month) throw new ValidationError('Chỉ được mở lại kỳ lương gần nhất')
    await tx
      .update(hrPayrollVersions)
      .set({ status: 'reopened', reopenedAt: new Date(), reopenedBy: ctx.userId, reopenReason: reason })
      .where(eq(hrPayrollVersions.id, latest.id))
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_payroll',
      entityId: latest.id,
      summary: `Mở lại lương tháng ${month}: ${reason}`,
    })
  })
}
