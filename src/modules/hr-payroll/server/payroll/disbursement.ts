import { and, asc, eq, gt, inArray, isNull } from 'drizzle-orm'
import { z } from 'zod'
import {
  hrEmployees,
  hrPayrollDisbursements,
  hrPayrollDisbursementEvents,
  hrPayrollVersions,
  shortTermCashTransactions,
} from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanView, NotFoundError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { todayVN } from '@/domain/dates'
import { MAX_MONEY } from '@/domain/money'
import { parseInput } from '@/lib/zod-errors'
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
    if (!previous && due <= 0 && payroll.lines.some((line) => line.kind === 'staff_reimbursement'))
      throw new ValidationError('Kỳ lương không có số tiền phải trả; hãy hoàn riêng khoản chi hộ qua quỹ tiền mặt')
    try {
      calculateDisbursement({ due, retained: data.retainedAmount, paid: data.paidAmount })
    } catch {
      throw new ValidationError('Số tiền chi và giữ lại không hợp lệ')
    }
    if (previous && data.paidAmount < Number(previous.paidAmount) && !data.note)
      throw new ValidationError('Nhập lý do khi điều chỉnh giảm số tiền đã chi')
    const linked = previous
      ? await tx
          .select()
          .from(shortTermCashTransactions)
          .where(eq(shortTermCashTransactions.payrollDisbursementId, previous.id))
          .for('update')
      : []
    if (linked.some((row) => row.reimbursedAt) && (data.paidAmount < due || data.retainedAmount > 0))
      throw new ValidationError('Khoản chi hộ đã hoàn cùng lương; không thể điều chỉnh thực chi xuống dưới số phải trả')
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
    const expenseIds = previous
      ? linked.map((item) => item.id)
      : payroll.lines
          .filter((line) => line.kind === 'staff_reimbursement' && line.sourceId)
          .map((line) => line.sourceId!)
    if (!previous && expenseIds.length) {
      const reserved = await tx
        .update(shortTermCashTransactions)
        .set({ payrollDisbursementId: record.id, updatedAt: new Date() })
        .where(
          and(
            inArray(shortTermCashTransactions.id, expenseIds),
            isNull(shortTermCashTransactions.payrollDisbursementId),
            isNull(shortTermCashTransactions.reimbursedAt),
          ),
        )
        .returning()
      if (
        reserved.length !== expenseIds.length ||
        reserved.some((item) => {
          const line = payroll.lines.find((entry) => entry.kind === 'staff_reimbursement' && entry.sourceId === item.id)
          return (
            !line ||
            line.amount !== item.amount ||
            (item.advancedByEmployeeId
              ? item.advancedByEmployeeId !== data.employeeId
              : item.advancedByUserId !== employee.userProfileId) ||
            line.description !== `Hoàn chi hộ ${item.occurredOn}${item.note ? ` · ${item.note}` : ''}`
          )
        })
      )
        throw new ValidationError('Khoản chi hộ đã thay đổi hoặc được hoàn; hãy tải lại bảng lương')
    }
    if (expenseIds.length && due > 0 && data.paidAmount >= due && data.retainedAmount === 0) {
      await tx
        .update(shortTermCashTransactions)
        .set({
          reimbursedAt: new Date(),
          reimbursedOn: todayVN(),
          reimbursedBy: ctx.userId,
          reimbursementMethod: 'external',
          reimbursementNote: `Hoàn cùng lương tháng ${data.month}`,
          updatedAt: new Date(),
        })
        .where(
          and(
            inArray(shortTermCashTransactions.id, expenseIds),
            eq(shortTermCashTransactions.payrollDisbursementId, record.id),
            isNull(shortTermCashTransactions.reimbursedAt),
          ),
        )
    }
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
