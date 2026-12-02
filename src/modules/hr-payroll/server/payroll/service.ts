import { and, desc, eq, lt } from 'drizzle-orm'
import {
  hrAdjustments,
  hrAdvanceRecoveries,
  hrAttendance,
  hrEmployees,
  hrEmploymentTerms,
  hrHolidays,
  hrPayrollVersions,
  hrSalaryAdvances,
  hrShifts,
} from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, NotFoundError, type AccessContext } from '@/domain/access'
import { addMonths } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import { calculateMonthlyPayroll, type PayrollDraft } from '../../domain/payroll'
import { lockPayroll } from '@/modules/hr-core'
import { getMyEmployeeId } from '@/modules/hr'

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
async function calculate(db: DB, month: string): Promise<PayrollDraft> {
  const [employees, terms, shifts, attendance, holidays, adjustments, advances, recoveries] = await Promise.all([
    db.select().from(hrEmployees),
    db.select().from(hrEmploymentTerms),
    db.select().from(hrShifts),
    db.select().from(hrAttendance),
    db.select().from(hrHolidays),
    db.select().from(hrAdjustments),
    db.select().from(hrSalaryAdvances),
    db
      .select({ advanceId: hrAdvanceRecoveries.advanceId, amount: hrAdvanceRecoveries.amount })
      .from(hrAdvanceRecoveries)
      .innerJoin(hrPayrollVersions, eq(hrAdvanceRecoveries.versionId, hrPayrollVersions.id))
      .where(and(eq(hrPayrollVersions.status, 'finalized'), lt(hrPayrollVersions.month, month))),
  ])
  return calculateMonthlyPayroll({
    month,
    employees,
    terms,
    shifts,
    attendance,
    holidays,
    adjustments: adjustments.filter(
      (a): a is typeof a & { kind: 'allowance' | 'violation' | 'bonus' } =>
        a.kind === 'allowance' || a.kind === 'violation' || a.kind === 'bonus',
    ),
    advances: advances.map((a) => ({
      ...a,
      remaining: fromCents(
        cents(a.amount) -
          recoveries.filter((r) => r.advanceId === a.id).reduce((sum, r) => sum + cents(r.amount), BigInt(0)),
      ),
    })),
  })
}
export async function getPayrollMonth(
  db: DB,
  ctx: AccessContext,
  month: string,
): Promise<PayrollDraft | FinalizedPayroll> {
  assertCanView(ctx, 'hr_payroll')
  validMonth(month)
  const [finalized] = await db
    .select()
    .from(hrPayrollVersions)
    .where(and(eq(hrPayrollVersions.month, month), eq(hrPayrollVersions.status, 'finalized')))
  if (finalized)
    return {
      month,
      version: finalized.version,
      status: 'finalized',
      snapshot: finalized.snapshot as PayrollDraft,
      finalizedAt: finalized.finalizedAt,
    }
  return calculate(db, month)
}
/** Chỉ công bố dòng lương của người đăng nhập trong kỳ còn hiệu lực. */
export async function getMyFinalizedPayroll(db: DB, ctx: AccessContext, month: string) {
  validMonth(month)
  const employeeId = await getMyEmployeeId(db, ctx)
  if (!employeeId) return null
  const [row] = await db
    .select({ snapshot: hrPayrollVersions.snapshot })
    .from(hrPayrollVersions)
    .where(and(eq(hrPayrollVersions.month, month), eq(hrPayrollVersions.status, 'finalized')))
    .limit(1)
  if (!row) return null
  const employee = (row.snapshot as PayrollDraft).employees.find((item) => item.employeeId === employeeId)
  if (!employee) return null
  return { month, gross: employee.gross, payable: employee.payable, lines: employee.lines }
}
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
