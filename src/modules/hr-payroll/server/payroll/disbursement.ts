import { and, asc, desc, eq, gt } from 'drizzle-orm'
import { z } from 'zod'
import { hrEmployees, hrPayrollDisbursements, hrPayrollDisbursementEvents, hrPayrollVersions } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, NotFoundError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { MAX_MONEY } from '@/domain/money'
import { parseInput } from '@/lib/zod-errors'
import { getMyEmployeeId } from '@/modules/hr'
import { lockPayroll } from '@/modules/hr-core'
import { recordAudit } from '@/modules/platform'
import { calculateDisbursement } from '../../domain/disbursement'
import { calculate } from './service'

const money = z.number().int().min(0).max(MAX_MONEY).safe()
const inputSchema = z.object({
  employeeId: z.string().uuid(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  expectedPayrollAmount: z.number().int().safe(),
  expectedUpdatedAt: z.string().datetime().nullable(),
  paidAmount: money,
  retainedAmount: money,
  note: z.string().trim().max(1000).default(''),
})

export async function listDisbursements(db: DB, ctx: AccessContext, month: string) {
  assertCanView(ctx, 'hr_payroll')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ValidationError('Tháng không hợp lệ')
  const records = await db.select().from(hrPayrollDisbursements).where(eq(hrPayrollDisbursements.month, month))
  const events = await db
    .select({ event: hrPayrollDisbursementEvents })
    .from(hrPayrollDisbursementEvents)
    .innerJoin(hrPayrollDisbursements, eq(hrPayrollDisbursementEvents.disbursementId, hrPayrollDisbursements.id))
    .where(eq(hrPayrollDisbursements.month, month))
    .orderBy(asc(hrPayrollDisbursementEvents.createdAt))
  return records.map((record) => ({
    ...record,
    events: events.map(({ event }) => event).filter((event) => event.disbursementId === record.id),
  }))
}

/** Các lần thực trả một kỳ của chính người đăng nhập; ghi chú nội bộ của quản lý không trả ra. */
export async function getMyDisbursement(db: DB, ctx: AccessContext, month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ValidationError('Tháng không hợp lệ')
  const employeeId = await getMyEmployeeId(db, ctx)
  if (!employeeId) return null
  const [record] = await db
    .select()
    .from(hrPayrollDisbursements)
    .where(and(eq(hrPayrollDisbursements.employeeId, employeeId), eq(hrPayrollDisbursements.month, month)))
  if (!record) return null
  const events = await db
    .select()
    .from(hrPayrollDisbursementEvents)
    .where(eq(hrPayrollDisbursementEvents.disbursementId, record.id))
    .orderBy(asc(hrPayrollDisbursementEvents.createdAt))
  return {
    payrollAmount: Number(record.payrollAmount),
    paidAmount: Number(record.paidAmount),
    retainedAmount: Number(record.retainedAmount),
    // Mỗi lần ghi lưu tổng đã chi; số của riêng lần đó là phần chênh với lần trước.
    payments: events.map((event, index) => ({
      id: event.id,
      at: event.createdAt.toISOString(),
      amount: Number(event.paidAmount) - Number(events[index - 1]?.paidAmount ?? 0),
    })),
  }
}

/** Tiền đang giữ của từng người, cộng mọi tháng. Khi trả lại thì giảm số giữ ở đúng tháng đã giữ. */
export async function listRetainedTotals(db: DB, ctx: AccessContext) {
  assertCanView(ctx, 'hr_payroll')
  const rows = await db
    .select({
      employeeId: hrEmployees.id,
      fullName: hrEmployees.fullName,
      month: hrPayrollDisbursements.month,
      amount: hrPayrollDisbursements.retainedAmount,
    })
    .from(hrPayrollDisbursements)
    .innerJoin(hrEmployees, eq(hrPayrollDisbursements.employeeId, hrEmployees.id))
    .where(gt(hrPayrollDisbursements.retainedAmount, '0'))
    .orderBy(asc(hrEmployees.fullName), asc(hrEmployees.id), desc(hrPayrollDisbursements.month))
  const totals = new Map<
    string,
    { employeeId: string; fullName: string; total: number; months: { month: string; amount: number }[] }
  >()
  for (const { employeeId, fullName, month, amount } of rows) {
    const item = totals.get(employeeId) ?? { employeeId, fullName, total: 0, months: [] }
    item.total += Number(amount)
    item.months.push({ month, amount: Number(amount) })
    totals.set(employeeId, item)
  }
  return [...totals.values()]
}

export async function saveDisbursement(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const data = parseInput(inputSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [employee] = await tx
      .select({ id: hrEmployees.id, userProfileId: hrEmployees.userProfileId })
      .from(hrEmployees)
      .where(eq(hrEmployees.id, data.employeeId))
      .for('update')
    if (!employee) throw new NotFoundError('Không tìm thấy nhân viên')
    const [previous] = await tx
      .select()
      .from(hrPayrollDisbursements)
      .where(and(eq(hrPayrollDisbursements.employeeId, data.employeeId), eq(hrPayrollDisbursements.month, data.month)))
      .for('update')
    if ((previous?.updatedAt.toISOString() ?? null) !== data.expectedUpdatedAt)
      throw new ValidationError('Thông tin thực chi đã thay đổi; hãy tải lại trang')
    const payroll = (await calculate(tx as unknown as DB, data.month, data.employeeId)).employees[0]
    if (!payroll) throw new NotFoundError('Không tìm thấy bảng lương')
    if (payroll.payable !== data.expectedPayrollAmount)
      throw new ValidationError('Bảng lương đã thay đổi; hãy tải lại trang')
    if (!previous) {
      const [legacyCurrent] = await tx
        .select({ snapshot: hrPayrollVersions.snapshot })
        .from(hrPayrollVersions)
        .where(and(eq(hrPayrollVersions.status, 'finalized'), eq(hrPayrollVersions.month, data.month)))
        .limit(1)
      const legacyEmployees =
        (legacyCurrent?.snapshot as { employees?: { employeeId: string }[] } | undefined)?.employees ?? []
      const recoveryAlreadyRecorded = legacyEmployees.some((item) => item.employeeId === data.employeeId)
      const [later] = await tx
        .select({ id: hrPayrollDisbursements.id })
        .from(hrPayrollDisbursements)
        .where(
          and(eq(hrPayrollDisbursements.employeeId, data.employeeId), gt(hrPayrollDisbursements.month, data.month)),
        )
        .limit(1)
      const [legacyLater] = await tx
        .select({ id: hrPayrollVersions.id })
        .from(hrPayrollVersions)
        .where(and(eq(hrPayrollVersions.status, 'finalized'), gt(hrPayrollVersions.month, data.month)))
        .limit(1)
      if (!recoveryAlreadyRecorded && payroll.advanceRecoveries.length > 0 && (later || legacyLater))
        throw new ValidationError('Đã ghi lương tháng sau; không thể tạo phân bổ ứng cho tháng trước')
    }
    const due = previous ? Number(previous.payrollAmount) : payroll.payable
    try {
      calculateDisbursement({ due, retained: data.retainedAmount, paid: data.paidAmount })
    } catch {
      throw new ValidationError('Số tiền chi và giữ lại không hợp lệ')
    }
    if (previous && data.paidAmount < Number(previous.paidAmount) && !data.note)
      throw new ValidationError('Nhập lý do khi điều chỉnh giảm số tiền đã chi')
    const values = {
      paidAmount: String(data.paidAmount),
      retainedAmount: String(data.retainedAmount),
      updatedAt: new Date(Math.max(Date.now(), (previous?.updatedAt.getTime() ?? 0) + 1)),
    }
    const [record] = previous
      ? await tx
          .update(hrPayrollDisbursements)
          .set(values)
          .where(eq(hrPayrollDisbursements.id, previous.id))
          .returning()
      : await tx
          .insert(hrPayrollDisbursements)
          .values({
            employeeId: data.employeeId,
            month: data.month,
            payrollAmount: String(due),
            payrollSnapshot: payroll.lines.map(({ kind, description, amount }) => ({ kind, description, amount })),
            recoveries: payroll.advanceRecoveries,
            ...values,
          })
          .returning()
    await tx.insert(hrPayrollDisbursementEvents).values({
      disbursementId: record.id,
      paidAmount: values.paidAmount,
      retainedAmount: values.retainedAmount,
      note: data.note,
      createdBy: ctx.userId,
    })
    await recordAudit(tx, ctx, {
      action: previous ? 'update' : 'create',
      entity: 'hr_disbursement',
      entityId: record.id,
      summary: `Ghi thực chi lương ${data.month}`,
      before: previous,
      after: record,
    })
    return record
  })
}
