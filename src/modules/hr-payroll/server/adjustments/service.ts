import { and, asc, eq, gte, desc } from 'drizzle-orm'
import {
  hrAdjustments,
  hrAdvanceRecoveries,
  hrEmployees,
  hrSalaryAdvances,
  hrViolationRules,
  hrPayrollDisbursements,
  hrPayrollVersions,
} from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanView,
  assertGlobalSettings,
  NotFoundError,
  type AccessContext,
  can,
  canView,
} from '@/domain/access'
import { ValidationError, ForbiddenError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit, registerOwnerResolver, deleteFile, listFiles, type StorageAdapter } from '@/modules/platform'
import { lockPayroll } from '@/modules/hr-core'
import { getMyEmployeeId } from '@/modules/hr'
import { MAX_MONEY } from '@/domain/money'
import { COUNTED_ADVANCE_STATUSES } from '../../domain/advance-status'
import { advanceFund } from './fund'
import {
  advanceSchema,
  advanceStatusSchema,
  advanceUpdateSchema,
  allowanceSchema,
  bonusSchema,
  bonusUpdateSchema,
  ruleSchema,
  violationSchema,
  allowanceUpdateSchema,
  violationUpdateSchema,
} from './schemas'

export async function listAdjustments(db: DB, ctx: AccessContext) {
  assertCanView(ctx, 'hr_payroll')
  const [rules, adjustments, advances] = await Promise.all([
    db.select().from(hrViolationRules).orderBy(asc(hrViolationRules.name)),
    db.select().from(hrAdjustments).orderBy(asc(hrAdjustments.day)),
    db.select().from(hrSalaryAdvances).orderBy(asc(hrSalaryAdvances.paidOn)),
  ])
  return { rules, adjustments, advances }
}
/** Khoản ứng và vi phạm của chính người đăng nhập, lấy theo phiên; không cần quyền Bảng lương. */
export async function getMyAdjustments(db: DB, ctx: AccessContext) {
  const employeeId = await getMyEmployeeId(db, ctx)
  if (!employeeId) return { employeeId: null, adjustments: [], advances: [] }
  const [adjustments, advances] = await Promise.all([
    db.select().from(hrAdjustments).where(eq(hrAdjustments.employeeId, employeeId)).orderBy(asc(hrAdjustments.day)),
    db
      .select()
      .from(hrSalaryAdvances)
      .where(eq(hrSalaryAdvances.employeeId, employeeId))
      .orderBy(asc(hrSalaryAdvances.paidOn)),
  ])
  return { employeeId, adjustments, advances }
}
export async function listViolationRules(db: DB, ctx: AccessContext) {
  assertCanView(ctx, 'settings')
  return db.select().from(hrViolationRules).orderBy(asc(hrViolationRules.name))
}
export async function saveViolationRule(db: DB, ctx: AccessContext, input: unknown) {
  assertGlobalSettings(ctx)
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
/**
 * Tiền và nội dung của một vi phạm. Khi sửa mà giữ nguyên quy chuẩn thì giữ mức đã lưu lúc ghi,
 * để đổi giá trong Cài đặt không làm đổi khoản cũ.
 */
async function violationValues(
  tx: Pick<DB, 'select'>,
  data: { ruleId: string; quantity: number; amount?: string; note: string },
  before?: { ruleId: string | null; ruleAmountSnapshot: string | null },
) {
  const [rule] = await tx.select().from(hrViolationRules).where(eq(hrViolationRules.id, data.ruleId))
  const same = !!rule && before?.ruleId === rule.id
  if (!rule || (!rule.active && !same)) throw new ValidationError('Quy chuẩn không còn sử dụng')
  const unit = same ? before.ruleAmountSnapshot : rule.penaltyType === 'level' ? rule.amount : null
  const quantity = unit === null ? 1 : data.quantity
  // Tính theo xu để không lệch số lẻ.
  const amount = unit === null ? data.amount : ((Math.round(Number(unit) * 100) * quantity) / 100).toFixed(2)
  if (amount === undefined) throw new ValidationError('Cần nhập số tiền phạt')
  if (Number(amount) > MAX_MONEY) throw new ValidationError('Số tiền vượt giới hạn')
  const counted = unit === null ? '' : ` × ${quantity} ${rule.unit}`
  return {
    amount,
    description: `${rule.name}${counted}${data.note ? `: ${data.note}` : ''}`,
    note: data.note,
    ruleId: rule.id,
    ruleAmountSnapshot: unit,
  }
}

export async function recordViolation(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const data = parseInput(violationSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx, data.day.slice(0, 7), data.day.slice(0, 7))
    const [employee] = await tx.select().from(hrEmployees).where(eq(hrEmployees.id, data.employeeId)).for('update')
    if (!employee) throw new NotFoundError()
    const values = await violationValues(tx, data)
    const [row] = await tx
      .insert(hrAdjustments)
      .values({
        employeeId: data.employeeId,
        day: data.day,
        kind: 'violation',
        ...values,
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
      summary: 'Ghi điều chỉnh',
      after: row,
    })
    return row
  })
}
export async function recordBonus(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const data = parseInput(bonusSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx, data.day.slice(0, 7), data.day.slice(0, 7))
    const [row] = await tx
      .insert(hrAdjustments)
      .values({ ...data, kind: 'bonus', createdBy: ctx.userId })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'hr_adjustment',
      entityId: row.id,
      summary: 'Ghi thưởng',
      after: row,
    })
    return row
  })
}
// Ảnh biên nhận ứng lương: chủ sở hữu là khoản ứng, kiểm quyền bảng lương, không thuộc cơ sở.
registerOwnerResolver('advance_receipt', async (db, id) => {
  const [advance] = await db
    .select({ id: hrSalaryAdvances.id })
    .from(hrSalaryAdvances)
    .where(eq(hrSalaryAdvances.id, id))
  if (!advance) throw new NotFoundError()
  // Người chi ở Quỹ kế toán cũng đính và xem biên nhận, không chỉ người có quyền Bảng lương.
  return {
    facilityId: null,
    allows: (ctx, write) =>
      write
        ? can(ctx, 'hr_payroll') || can(ctx, 'payments_pay')
        : canView(ctx, 'hr_payroll') || canView(ctx, 'payments_pay'),
  }
})

/** Thu hồi bắt đầu từ kỳ lương của tháng ứng. */
const withStartMonth = <T extends { paidOn: string }>(data: T) => ({ ...data, startMonth: data.paidOn.slice(0, 7) })

/** Yêu cầu đang chờ duyệt (hoặc đã đóng) chỉ người duyệt xử lý được; nhân sự không sửa, xoá, chi. */
function assertCounted(row: { status: string }) {
  if (!(COUNTED_ADVANCE_STATUSES as readonly string[]).includes(row.status))
    throw new ValidationError('Khoản ứng đang chờ duyệt hoặc đã đóng, chỉ người duyệt xử lý được')
}

/** Không thay đổi khoản ứng khi đã ghi phân bổ của tháng đó hoặc tháng sau. */
export async function assertAdvanceAllocationUnrecorded(tx: Pick<DB, 'select'>, employeeId: string, month: string) {
  const [recorded] = await tx
    .select({ id: hrPayrollDisbursements.id })
    .from(hrPayrollDisbursements)
    .where(and(eq(hrPayrollDisbursements.employeeId, employeeId), gte(hrPayrollDisbursements.month, month)))
    .limit(1)
  const [legacy] = await tx
    .select({ id: hrPayrollVersions.id })
    .from(hrPayrollVersions)
    .where(and(eq(hrPayrollVersions.status, 'finalized'), gte(hrPayrollVersions.month, month)))
    .limit(1)
  if (recorded || legacy)
    throw new ValidationError('Khoản ứng thuộc kỳ đã ghi thực chi; không thể thay đổi phân bổ đã lưu')
}

export async function recordSalaryAdvance(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const { notify, ...parsed } = parseInput(advanceSchema, input)
  void notify
  const data = withStartMonth(parsed)
  return db.transaction(async (tx) => {
    await lockPayroll(tx, data.startMonth)
    await assertAdvanceAllocationUnrecorded(tx, data.employeeId, data.startMonth)
    const [row] = await tx
      .insert(hrSalaryAdvances)
      // Khoản mới chờ nhân sự chi; bấm Đã chi thì chuyển sang đã chi.
      .values({ ...data, status: 'pending', createdBy: ctx.userId })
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

/** Chỉ sửa được khi chưa có kỳ nào đã chốt từ tháng bắt đầu thu hồi (cũ hoặc mới) trở đi. */
export async function updateSalaryAdvance(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const { id, notify, reason, ...parsed } = parseInput(advanceUpdateSchema, input)
  void notify
  const data = withStartMonth(parsed)
  return db.transaction(async (tx) => {
    // Khóa điều phối trước, để không kỳ nào được chốt xen giữa lúc đọc và ghi.
    await lockPayroll(tx)
    const [before] = await tx.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, id))
    if (!before) throw new NotFoundError()
    assertCounted(before)
    // Form không gửi hình thức, lý do thì giữ nguyên.
    data.method ||= before.method as 'cash' | 'transfer'
    await lockPayroll(tx, before.startMonth < data.startMonth ? before.startMonth : data.startMonth)
    await assertAdvanceAllocationUnrecorded(tx, before.employeeId, before.startMonth)
    await assertAdvanceAllocationUnrecorded(tx, data.employeeId, data.startMonth)
    const moneyChanged = data.amount !== before.amount || data.method !== before.method || data.paidOn !== before.paidOn
    if (moneyChanged && (await advanceFund().spentOn(tx as unknown as DB, id)) > 0)
      throw new ValidationError(
        'Khoản đã trừ Quỹ kế toán: chuyển về chờ chi trước khi đổi số tiền, ngày hoặc hình thức chi',
      )
    const [row] = await tx
      .update(hrSalaryAdvances)
      .set({ ...data, ...(reason ? { reason } : {}) })
      .where(eq(hrSalaryAdvances.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_advance',
      entityId: id,
      summary: 'Sửa khoản ứng lương',
      before,
      after: row,
    })
    return row
  })
}

/** Ai được chi khoản ứng đã duyệt: Nhân sự (Bảng lương) hoặc Kế toán (Chi tiền). */
export const canPayAdvance = (ctx: AccessContext) => can(ctx, 'hr_payroll') || can(ctx, 'payments_pay')

/** Số khoản đã chi gần nhất hiện ở Đề nghị chi. */
export const PAID_ADVANCE_LIMIT = 50

/** Khoản ứng chờ chi hoặc đã chi, cho mục ở trang Đề nghị chi. Người không được chi nhận danh sách rỗng. */
export async function listPayableAdvances(db: DB, ctx: AccessContext, status: 'pending' | 'paid' = 'pending') {
  if (!canPayAdvance(ctx)) return []
  const query = db
    .select({
      id: hrSalaryAdvances.id,
      employeeId: hrSalaryAdvances.employeeId,
      name: hrEmployees.fullName,
      paidOn: hrSalaryAdvances.paidOn,
      amount: hrSalaryAdvances.amount,
      method: hrSalaryAdvances.method,
    })
    .from(hrSalaryAdvances)
    .innerJoin(hrEmployees, eq(hrEmployees.id, hrSalaryAdvances.employeeId))
    .where(eq(hrSalaryAdvances.status, status))
  const rows =
    status === 'paid'
      ? await query.orderBy(desc(hrSalaryAdvances.paidOn)).limit(PAID_ADVANCE_LIMIT)
      : await query.orderBy(asc(hrSalaryAdvances.paidOn))
  return Promise.all(
    rows.map(async (row) => {
      const receipts = (await listFiles(db, ctx, 'advance_receipt', row.id)).map((f) => ({ id: f.id, name: f.name }))
      return { ...row, amount: Number(row.amount), receipts, receiptCount: receipts.length }
    }),
  )
}

/**
 * Chuyển khoản ứng đang chờ chi sang đã chi, trong transaction của nơi gọi (để trừ quỹ cùng lúc).
 * Khoá dòng nên hai lần bấm đồng thời chỉ chi một lần.
 */
export async function disburseApprovedAdvance(
  tx: DB,
  ctx: AccessContext,
  input: { id: string; method: 'transfer' | 'cash'; paidOn: string },
) {
  if (!canPayAdvance(ctx)) throw new ForbiddenError('Bạn không có quyền chi khoản ứng')
  const [before] = await tx.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, input.id)).for('update')
  if (!before) throw new NotFoundError()
  assertCounted(before)
  if (before.status === 'paid') throw new ValidationError('Khoản ứng này đã được chi')
  const [row] = await tx
    .update(hrSalaryAdvances)
    .set({ status: 'paid', method: input.method, paidOn: input.paidOn, disbursedAt: new Date() })
    .where(eq(hrSalaryAdvances.id, input.id))
    .returning()
  await recordAudit(tx, ctx, {
    action: 'update',
    entity: 'hr_advance',
    entityId: input.id,
    summary: 'Chi khoản ứng lương',
    before,
    after: row,
  })
  const [employee] = await tx
    .select({ name: hrEmployees.fullName })
    .from(hrEmployees)
    .where(eq(hrEmployees.id, row!.employeeId))
  return { advance: row!, employeeName: employee?.name ?? '' }
}

/** Khoản đã trừ vào một kỳ lương đã ghi thì không được đưa về chờ chi. */
async function assertAdvanceNotDeducted(tx: Pick<DB, 'select'>, advance: { id: string; employeeId: string }) {
  const [finalized] = await tx
    .select({ id: hrAdvanceRecoveries.advanceId })
    .from(hrAdvanceRecoveries)
    .innerJoin(hrPayrollVersions, eq(hrAdvanceRecoveries.versionId, hrPayrollVersions.id))
    .where(and(eq(hrAdvanceRecoveries.advanceId, advance.id), eq(hrPayrollVersions.status, 'finalized')))
    .limit(1)
  const disbursed = await tx
    .select({ recoveries: hrPayrollDisbursements.recoveries })
    .from(hrPayrollDisbursements)
    .where(eq(hrPayrollDisbursements.employeeId, advance.employeeId))
  if (finalized || disbursed.some((d) => d.recoveries.some((r) => r.advanceId === advance.id)))
    throw new ValidationError('Khoản ứng đã trừ vào kỳ lương đã ghi, không chuyển về chờ chi được')
}

/** Đổi trạng thái chi của khoản ứng. Lương chỉ trừ khoản đã chi nên đưa về chờ chi phải chưa trừ kỳ nào. */
export async function setSalaryAdvanceStatus(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const { id, status } = parseInput(advanceStatusSchema, input)
  return db.transaction(async (tx) => {
    // Không cho ghi kỳ lương chen vào giữa lúc kiểm và lúc đổi.
    await lockPayroll(tx)
    // Khoá dòng: hai lần bấm đồng thời chỉ đổi trạng thái và ghi nhật ký một lần.
    const [before] = await tx.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, id)).for('update')
    if (!before) throw new NotFoundError()
    assertCounted(before)
    if (before.status === status) return before
    // Về chờ chi: tiền đã lấy từ Quỹ kế toán (nếu có) được hoàn lại sổ trong cùng transaction.
    if (status === 'pending') {
      await assertAdvanceNotDeducted(tx, before)
      await advanceFund().release(tx as unknown as DB, ctx, id)
    }
    const [row] = await tx
      .update(hrSalaryAdvances)
      .set({ status, disbursedAt: status === 'paid' ? new Date() : null })
      .where(eq(hrSalaryAdvances.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_advance',
      entityId: id,
      summary: status === 'paid' ? 'Đánh dấu khoản ứng lương đã chi' : 'Chuyển khoản ứng lương về chờ chi',
      before,
      after: row,
    })
    return row
  })
}

type Tx = Parameters<typeof lockPayroll>[0]
/** Mọi tháng liên quan (cũ và mới) đều phải còn mở. */
async function assertMonthsOpen(tx: Tx, ...days: string[]) {
  for (const month of new Set(days.map((day) => day.slice(0, 7)))) await lockPayroll(tx, month, month)
}

async function findAdjustment(tx: Pick<DB, 'select'>, id: string, kind?: 'violation' | 'allowance' | 'bonus') {
  const [row] = await tx
    .select()
    .from(hrAdjustments)
    .where(and(eq(hrAdjustments.id, id), kind ? eq(hrAdjustments.kind, kind) : undefined))
  if (!row) throw new NotFoundError()
  return row
}

export async function updateViolation(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const { id, ...data } = parseInput(violationUpdateSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const before = await findAdjustment(tx, id, 'violation')
    await assertMonthsOpen(tx, before.day, data.day)
    const values = await violationValues(tx, data, before)
    const [row] = await tx
      .update(hrAdjustments)
      .set({ employeeId: data.employeeId, day: data.day, attendanceId: null, ...values })
      .where(eq(hrAdjustments.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_adjustment',
      entityId: id,
      summary: 'Sửa vi phạm',
      before,
      after: row,
    })
    return row
  })
}

export async function updateAllowance(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const { id, ...data } = parseInput(allowanceUpdateSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const before = await findAdjustment(tx, id, 'allowance')
    await assertMonthsOpen(tx, before.day, data.day)
    const [row] = await tx.update(hrAdjustments).set(data).where(eq(hrAdjustments.id, id)).returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_adjustment',
      entityId: id,
      summary: 'Sửa điều chỉnh',
      before,
      after: row,
    })
    return row
  })
}

export async function updateBonus(db: DB, ctx: AccessContext, input: unknown) {
  assertCan(ctx, 'hr_payroll')
  const { id, ...data } = parseInput(bonusUpdateSchema, input)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const before = await findAdjustment(tx, id, 'bonus')
    await assertMonthsOpen(tx, before.day, data.day)
    const [row] = await tx.update(hrAdjustments).set(data).where(eq(hrAdjustments.id, id)).returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'hr_adjustment',
      entityId: id,
      summary: 'Sửa thưởng',
      before,
      after: row,
    })
    return row
  })
}

/** Xoá một vi phạm, điều chỉnh hoặc thưởng. */
export async function deleteAdjustment(db: DB, ctx: AccessContext, id: string) {
  assertCan(ctx, 'hr_payroll')
  await db.transaction(async (tx) => {
    await lockPayroll(tx)
    const before = await findAdjustment(tx, id)
    await assertMonthsOpen(tx, before.day)
    await tx.delete(hrAdjustments).where(eq(hrAdjustments.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'hr_adjustment',
      entityId: id,
      summary: { violation: 'Xoá vi phạm', bonus: 'Xoá thưởng' }[before.kind] ?? 'Xoá điều chỉnh',
      before,
    })
  })
}

export async function deleteSalaryAdvance(db: DB, ctx: AccessContext, storage: StorageAdapter, id: string) {
  assertCan(ctx, 'hr_payroll')
  const findOpen = async (tx: Tx) => {
    await lockPayroll(tx)
    const [row] = await tx.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, id)).for('update')
    if (!row) throw new NotFoundError()
    assertCounted(row)
    await lockPayroll(tx, row.startMonth)
    await assertAdvanceAllocationUnrecorded(tx, row.employeeId, row.startMonth)
    return row
  }
  // Kiểm kỳ trước khi đụng tới ảnh, để khoản bị chặn không mất biên nhận.
  await db.transaction(findOpen)
  for (const file of await listFiles(db, ctx, 'advance_receipt', id)) await deleteFile(db, ctx, storage, file.id)
  await db.transaction(async (tx) => {
    const before = await findOpen(tx)
    // Chỉ còn dòng thu hồi của các phiên bản đã mở lại; số liệu cũ vẫn nằm trong bản chụp của phiên bản.
    await tx.delete(hrAdvanceRecoveries).where(eq(hrAdvanceRecoveries.advanceId, id))
    await advanceFund().release(tx as unknown as DB, ctx, id)
    await tx.delete(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'hr_advance',
      entityId: id,
      summary: 'Xoá khoản ứng lương',
      before,
    })
  })
}

/** Quy chuẩn đã có vi phạm dùng thì chỉ ngừng sử dụng, để khoản đã ghi còn nguồn. */
export async function deleteViolationRule(db: DB, ctx: AccessContext, id: string) {
  assertGlobalSettings(ctx)
  return db.transaction(async (tx) => {
    await lockPayroll(tx)
    const [before] = await tx.select().from(hrViolationRules).where(eq(hrViolationRules.id, id))
    if (!before) throw new NotFoundError()
    const [used] = await tx
      .select({ id: hrAdjustments.id })
      .from(hrAdjustments)
      .where(eq(hrAdjustments.ruleId, id))
      .limit(1)
    if (used) await tx.update(hrViolationRules).set({ active: false }).where(eq(hrViolationRules.id, id))
    else await tx.delete(hrViolationRules).where(eq(hrViolationRules.id, id))
    await recordAudit(tx, ctx, {
      action: used ? 'update' : 'delete',
      entity: 'hr_violation_rule',
      entityId: id,
      summary: used ? 'Ngừng sử dụng quy chuẩn vi phạm' : 'Xoá quy chuẩn vi phạm',
      before,
    })
    return { message: used ? 'Quy chuẩn đã dùng nên chuyển sang ngừng sử dụng' : 'Đã xoá' }
  })
}
