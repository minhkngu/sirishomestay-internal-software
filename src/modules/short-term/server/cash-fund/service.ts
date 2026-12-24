import { assertUuid } from './identifiers'
export {
  listGuestCredits,
  createGuestCredit,
  updateGuestCredit,
  applyGuestCredit,
  deleteGuestCreditUsage,
  deleteGuestCredit,
  type GuestCreditItem,
  type GuestCreditUsageItem,
} from './guest-credits'
import { lockGuestCredit } from './guest-credit-lock'
export { listCashFundOverview, type CashFundOverview, type CashTransactionItem } from './overview'
import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import {
  facilities,
  rooms,
  shortTermCashCategories,
  shortTermCashTransactions,
  shortTermGuestCredits,
  shortTermGuestCreditUsages,
  shortTermGuests,
  shortTermStays,
  userProfiles,
  hrEmployees,
} from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  facilityScope,
  ForbiddenError,
  NotFoundError,
  type AccessContext,
  assertCanView,
  assertCanOnRecord,
  assertCanDeleteOnRecord,
} from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import type { z } from 'zod'
import { staffRef } from '../../domain/staff-ref'
import type { CashCategoryDirection, CashFundStatus, CashTransactionKind } from '../../domain/constants'
import { parseWithValidation } from '../stays/schemas'
import { creditCustomer, tenantOfStay } from './credit-customer'
import {
  collectBoxCashSchema,
  createCashCategorySchema,
  createCashTransactionSchema,
  reimburseStaffAdvanceSchema,
  reimburseStaffAdvancesSchema,
  returnCashChangeSchema,
  updateCashCategorySchema,
  updateCashTransactionSchema,
} from './schemas'

export type CashCategoryRow = typeof shortTermCashCategories.$inferSelect

function assertNotInPayroll(row: typeof shortTermCashTransactions.$inferSelect) {
  if (row.payrollDisbursementId)
    throw new ValidationError('Khoản chi hộ đã ghi vào thực chi lương, không thể sửa hoặc hoàn tại quỹ tiền mặt')
}

export type CashFundStaffItem = {
  id: string
  fullName: string
  email: string
}

const DUP_CATEGORY = 'Nội dung thu/chi này đã tồn tại'
async function categoryNameTaken(
  db: Pick<DB, 'select'>,
  direction: CashCategoryDirection,
  name: string,
  exceptId?: string,
): Promise<boolean> {
  const cond = and(
    eq(shortTermCashCategories.direction, direction),
    sql`lower(${shortTermCashCategories.name}) = lower(${name})`,
  )
  const [row] = await db
    .select({ id: shortTermCashCategories.id })
    .from(shortTermCashCategories)
    .where(exceptId ? and(cond, ne(shortTermCashCategories.id, exceptId)) : cond)
  return !!row
}

export async function listCashCategories(
  db: DB,
  ctx: AccessContext,
  opts: { includeInactive?: boolean; direction?: CashCategoryDirection } = {},
): Promise<CashCategoryRow[]> {
  assertCanView(ctx, 'short_term_cash')
  const conditions = []
  if (!opts.includeInactive) conditions.push(eq(shortTermCashCategories.isActive, true))
  if (opts.direction) conditions.push(eq(shortTermCashCategories.direction, opts.direction))
  const q = db.select().from(shortTermCashCategories)
  return (conditions.length > 0 ? q.where(and(...conditions)) : q).orderBy(
    asc(shortTermCashCategories.direction),
    asc(shortTermCashCategories.sortOrder),
    asc(shortTermCashCategories.name),
  )
}

export async function createCashCategory(db: DB, ctx: AccessContext, input: unknown): Promise<CashCategoryRow> {
  if (!ctx.isAdmin) throw new ForbiddenError()
  const data = parseWithValidation(createCashCategorySchema, input)
  return db.transaction(async (tx) => {
    if (await categoryNameTaken(tx, data.direction, data.name)) {
      throw new ValidationError(DUP_CATEGORY, { name: DUP_CATEGORY })
    }
    const [row] = await tx
      .insert(shortTermCashCategories)
      .values({
        direction: data.direction,
        name: data.name,
        sortOrder: data.sortOrder,
        isActive: true,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'short_term_cash_category',
      summary: 'Thêm nội dung thu/chi quỹ ngắn hạn',
      entityId: row.id,
      after: row,
    })
    return row
  })
}

export async function updateCashCategory(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<CashCategoryRow> {
  if (!ctx.isAdmin) throw new ForbiddenError()
  assertUuid(id)
  const data = parseWithValidation(updateCashCategorySchema, input)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(shortTermCashCategories).where(eq(shortTermCashCategories.id, id))
    if (!before) throw new NotFoundError()
    // Mục liên kết (sửa chữa, mua sắm) gắn với lịch sử sự cố và mua hàng: không đổi tên, không ngừng dùng.
    if (before.linkType) throw new ValidationError('Mục cố định của hệ thống, không sửa được')
    if (data.name && (await categoryNameTaken(tx, before.direction, data.name, id))) {
      throw new ValidationError(DUP_CATEGORY, { name: DUP_CATEGORY })
    }
    const [after] = await tx
      .update(shortTermCashCategories)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashCategories.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_category',
      summary: 'Cập nhật nội dung thu/chi quỹ ngắn hạn',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function listCashFundStaff(db: DB, ctx: AccessContext): Promise<CashFundStaffItem[]> {
  assertCanView(ctx, 'short_term_cash')
  return activeStaff(db)
}

/** Người có thể ứng tiền mua hàng: người ghi chỉ cần quyền Mua hàng. */
export async function listPurchaseAdvancers(db: DB, ctx: AccessContext): Promise<{ id: string; fullName: string }[]> {
  assertCan(ctx, 'purchasing')
  return (await activeStaff(db)).map(({ id, fullName }) => ({ id, fullName }))
}

async function activeStaff(db: DB): Promise<CashFundStaffItem[]> {
  const accounts = await db
    .select({
      id: userProfiles.id,
      fullName: userProfiles.fullName,
      email: userProfiles.email,
    })
    .from(userProfiles)
    .where(eq(userProfiles.isActive, true))
    .orderBy(asc(userProfiles.fullName))
  // Nhân viên chưa có tài khoản, còn đang làm: chỉ lấy tên.
  const employees = await db
    .select({ id: hrEmployees.id, fullName: hrEmployees.fullName })
    .from(hrEmployees)
    .where(and(isNull(hrEmployees.userProfileId), stillEmployed()))
  return [...accounts, ...employees.map((e) => ({ id: staffRef(null, e.id), fullName: e.fullName, email: '' }))].sort(
    (a, b) => a.fullName.localeCompare(b.fullName, 'vi'),
  )
}

const stillEmployed = () => or(isNull(hrEmployees.endDate), gte(hrEmployees.endDate, todayVN()))

/** Xác định người ứng: tài khoản đang hoạt động, hoặc hồ sơ còn đang làm (giữ được người đã gắn từ trước). */
export async function resolveAdvancer(
  tx: Pick<DB, 'select'>,
  input: { userId?: string | null; employeeId?: string | null },
  fallbackUserId: string,
  field: string,
  message: string,
  keepEmployeeId?: string | null,
): Promise<{ userId: string | null; employeeId: string | null }> {
  const invalid = () => new ValidationError(message, { [field]: message })
  if (input.employeeId) {
    const [employee] = await tx
      .select({ id: hrEmployees.id })
      .from(hrEmployees)
      .where(
        and(eq(hrEmployees.id, input.employeeId), input.employeeId === keepEmployeeId ? undefined : stillEmployed()),
      )
    if (!employee) throw invalid()
    return { userId: null, employeeId: employee.id }
  }
  const [staff] = await tx
    .select({ id: userProfiles.id, isActive: userProfiles.isActive })
    .from(userProfiles)
    .where(eq(userProfiles.id, input.userId ?? fallbackUserId))
  if (!staff || !staff.isActive) throw invalid()
  return { userId: staff.id, employeeId: null }
}

/** Mọi khoản chi và khoản nhân viên ứng (mọi tháng) đã gắn vào sự cố hoặc món hàng, theo id sự cố / id tài sản. */
export async function listCashLinkHistory(
  db: DB,
  ctx: AccessContext,
  opts: { incidentIds: string[]; assetIds: string[] },
): Promise<Record<string, { occurredOn: string; amount: number; note: string }[]>> {
  assertCanView(ctx, 'short_term_cash')
  const scope = facilityScope(ctx)
  const links = [
    opts.incidentIds.length ? inArray(shortTermCashTransactions.incidentId, opts.incidentIds) : undefined,
    opts.assetIds.length ? inArray(shortTermCashTransactions.assetId, opts.assetIds) : undefined,
    opts.assetIds.length ? inArray(shortTermCashTransactions.purchaseId, opts.assetIds) : undefined,
  ].filter((c) => c !== undefined)
  if (!links.length) return {}
  const scopeCond =
    scope === 'all'
      ? undefined
      : scope.length === 0
        ? isNull(shortTermCashTransactions.facilityId)
        : or(isNull(shortTermCashTransactions.facilityId), inArray(shortTermCashTransactions.facilityId, scope))
  const rows = await db
    .select({
      incidentId: shortTermCashTransactions.incidentId,
      assetId: shortTermCashTransactions.assetId,
      purchaseId: shortTermCashTransactions.purchaseId,
      occurredOn: shortTermCashTransactions.occurredOn,
      amount: shortTermCashTransactions.amount,
      note: shortTermCashTransactions.note,
    })
    .from(shortTermCashTransactions)
    .where(and(inArray(shortTermCashTransactions.kind, ['cash_out', 'staff_advance']), or(...links), scopeCond))
    .orderBy(asc(shortTermCashTransactions.occurredOn), asc(shortTermCashTransactions.createdAt))
  const out: Record<string, { occurredOn: string; amount: number; note: string }[]> = {}
  for (const r of rows) {
    const key = r.purchaseId ?? r.assetId ?? r.incidentId
    if (key) (out[key] ??= []).push({ occurredOn: r.occurredOn, amount: r.amount, note: r.note })
  }
  return out
}

type NormalizedTxPayload = {
  kind: CashTransactionKind
  amount: number
  occurredOn: string
  facilityId: string | null
  roomId: string | null
  stayId: string | null
  categoryId: string | null
  incidentId: string | null
  note: string
  advancedByUserId: string | null
  advancedByEmployeeId: string | null
  fundStatus: CashFundStatus
  changeDueAmount: number
}

async function validateAndNormalizeTx(
  tx: Pick<DB, 'select'>,
  ctx: AccessContext,
  data: ReturnType<typeof createCashTransactionSchema.parse>,
  existingCategoryId?: string | null,
  existingEmployeeId?: string | null,
): Promise<NormalizedTxPayload> {
  const isFundOp = data.kind === 'fund_topup' || data.kind === 'fund_withdraw'

  if (isFundOp) {
    const facilityId = cashFacilityOf(ctx, data.facilityId ?? null)
    if (facilityId) {
      assertCan(ctx, 'short_term_cash', facilityId)
      const [fac] = await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, facilityId))
      if (!fac) throw new NotFoundError()
    }
    return {
      kind: data.kind,
      amount: data.amount,
      occurredOn: data.occurredOn,
      facilityId,
      roomId: null,
      stayId: null,
      categoryId: null,
      incidentId: null,
      note: data.note,
      advancedByUserId: null,
      advancedByEmployeeId: null,
      fundStatus: 'in_fund',
      changeDueAmount: 0,
    }
  }

  if (!data.facilityId) {
    throw new ValidationError('Chọn cơ sở / toà', { facilityId: 'Chọn cơ sở / toà' })
  }
  assertCan(ctx, 'short_term_cash', data.facilityId)
  const [fac] = await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, data.facilityId))
  if (!fac) throw new NotFoundError()

  if (!data.categoryId) {
    throw new ValidationError('Chọn nội dung thu/chi', { categoryId: 'Chọn nội dung thu/chi' })
  }
  const expectedDir: CashCategoryDirection = data.kind === 'cash_in' ? 'in' : 'out'
  const [cat] = await tx.select().from(shortTermCashCategories).where(eq(shortTermCashCategories.id, data.categoryId))
  if (!cat) {
    throw new ValidationError('Nội dung thu/chi không tồn tại', { categoryId: 'Nội dung thu/chi không tồn tại' })
  }
  if (cat.direction !== expectedDir) {
    throw new ValidationError('Nội dung không khớp loại thu/chi', {
      categoryId: 'Nội dung không khớp loại thu/chi',
    })
  }
  if (!cat.isActive && cat.id !== existingCategoryId) {
    throw new ValidationError('Nội dung này đã ngừng sử dụng', { categoryId: 'Nội dung này đã ngừng sử dụng' })
  }

  if (cat.linkType === 'purchase' && cat.id !== existingCategoryId) {
    throw new ValidationError('Chi mua sắm cần chọn món hàng', { categoryId: 'Chi mua sắm cần chọn món hàng' })
  }
  const paysIncident = cat.linkType === 'incident' && (data.kind === 'cash_out' || data.kind === 'staff_advance')
  const incidentId = paysIncident ? (data.incidentId ?? null) : null

  let roomId = data.roomId ?? null
  if (roomId) {
    const [rm] = await tx.select({ id: rooms.id, facilityId: rooms.facilityId }).from(rooms).where(eq(rooms.id, roomId))
    if (!rm || rm.facilityId !== data.facilityId) {
      throw new ValidationError('Phòng không thuộc cơ sở đã chọn', { roomId: 'Phòng không thuộc cơ sở đã chọn' })
    }
  }

  const stayId = data.stayId ?? null
  if (stayId) {
    const [st] = await tx
      .select({ id: shortTermStays.id, facilityId: shortTermStays.facilityId, roomId: shortTermStays.roomId })
      .from(shortTermStays)
      .where(eq(shortTermStays.id, stayId))
    if (!st || (st.facilityId !== null && st.facilityId !== data.facilityId)) {
      throw new ValidationError('Lượt ở ngắn hạn không thuộc cơ sở đã chọn', {
        stayId: 'Lượt ở ngắn hạn không thuộc cơ sở đã chọn',
      })
    }
    if (!roomId && st.roomId) roomId = st.roomId
  }

  const advancer =
    data.kind === 'staff_advance'
      ? await resolveAdvancer(
          tx,
          { userId: data.advancedByUserId, employeeId: data.advancedByEmployeeId },
          ctx.userId,
          'advancedByUserId',
          'Nhân viên ứng tiền không hợp lệ',
          existingEmployeeId,
        )
      : { userId: null, employeeId: null }

  const fundStatus: CashFundStatus = data.kind === 'cash_in' ? data.fundStatus : 'in_fund'
  const changeDueAmount = data.kind === 'cash_in' ? data.changeDueAmount : 0
  if (data.kind === 'cash_in' && changeDueAmount >= data.amount) {
    throw new ValidationError('Tiền cần thối phải nhỏ hơn số tiền khách đưa', {
      changeDueAmount: 'Tiền cần thối phải nhỏ hơn số tiền khách đưa',
    })
  }

  return {
    kind: data.kind,
    amount: data.amount,
    occurredOn: data.occurredOn,
    facilityId: data.facilityId,
    roomId,
    stayId,
    categoryId: cat.id,
    incidentId,
    note: data.note,
    advancedByUserId: advancer.userId,
    advancedByEmployeeId: advancer.employeeId,
    fundStatus,
    changeDueAmount,
  }
}

export async function createCashTransaction(
  db: DB,
  ctx: AccessContext,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  const data = parseWithValidation(createCashTransactionSchema, input)
  return db.transaction(async (tx) => {
    const payload = await validateAndNormalizeTx(tx, ctx, data)
    const [row] = await tx
      .insert(shortTermCashTransactions)
      .values({
        ...payload,
        recordedBy: ctx.userId,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'short_term_cash_transaction',
      summary: 'Ghi nhận giao dịch quỹ tiền mặt ngắn hạn',
      entityId: row.id,
      after: row,
    })
    return row
  })
}

export async function updateCashTransaction(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  const data = parseWithValidation(updateCashTransactionSchema, input)
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(shortTermCashTransactions)
      .where(eq(shortTermCashTransactions.id, id))
      .for('update')
    if (!before) throw new NotFoundError()
    assertCanOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')
    assertNotInPayroll(before)
    if (before.assetId || before.purchaseId)
      throw new ValidationError('Khoản chi mua hàng chỉ sửa hoặc xoá ở màn Mua hàng')

    if (before.kind === 'staff_advance' && before.reimbursedAt && data.kind !== 'staff_advance') {
      throw new ValidationError('Cần huỷ trạng thái đã hoàn trước khi đổi loại giao dịch')
    }
    if (before.kind === 'cash_in' && before.changeReturnedAt && data.kind !== 'cash_in') {
      throw new ValidationError('Cần huỷ trạng thái đã thối tiền trước khi đổi loại giao dịch')
    }
    if (before.changeReturnedAt && data.changeDueAmount !== before.changeDueAmount) {
      throw new ValidationError('Cần huỷ trạng thái đã thối tiền trước khi sửa số tiền thối')
    }

    const payload = await validateAndNormalizeTx(tx, ctx, data, before.categoryId, before.advancedByEmployeeId)
    const clearCollected =
      payload.fundStatus === 'in_box' ? { collectedAt: null, collectedOn: null, collectedBy: null } : {}

    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        ...payload,
        ...clearCollected,
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: 'Cập nhật giao dịch quỹ tiền mặt ngắn hạn',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

async function reimburseInTx(
  tx: Parameters<Parameters<DB['transaction']>[0]>[0],
  ctx: AccessContext,
  id: string,
  data: z.output<typeof reimburseStaffAdvanceSchema>,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  const [before] = await tx
    .select()
    .from(shortTermCashTransactions)
    .where(eq(shortTermCashTransactions.id, id))
    .for('update')
  if (!before) throw new NotFoundError()
  assertCanOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')
  assertNotInPayroll(before)
  if (before.kind !== 'staff_advance') {
    throw new ValidationError('Chỉ áp dụng hoàn ứng cho giao dịch nhân viên ứng tiền')
  }
  if (before.reimbursedAt) {
    throw new ValidationError('Khoản ứng này đã được hoàn trước đó')
  }
  const [after] = await tx
    .update(shortTermCashTransactions)
    .set({
      reimbursedAt: new Date(),
      reimbursedOn: data.reimbursedOn ?? todayVN(),
      reimbursedBy: ctx.userId,
      reimbursementMethod: data.reimbursementMethod,
      reimbursementNote: data.reimbursementNote,
      updatedAt: new Date(),
    })
    .where(eq(shortTermCashTransactions.id, id))
    .returning()
  await recordAudit(tx, ctx, {
    action: 'update',
    entity: 'short_term_cash_transaction',
    summary: 'Hoàn tiền cho nhân viên ứng',
    entityId: id,
    before,
    after,
  })
  return after
}

export async function reimburseStaffAdvance(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  const data = parseWithValidation(reimburseStaffAdvanceSchema, input)
  return db.transaction((tx) => reimburseInTx(tx, ctx, id, data))
}

/** Hoàn nhiều khoản ứng một lượt: một khoản không hợp lệ thì không khoản nào đổi. */
export async function reimburseStaffAdvances(db: DB, ctx: AccessContext, input: unknown): Promise<number> {
  assertCan(ctx, 'short_term_cash')
  const data = parseWithValidation(reimburseStaffAdvancesSchema, input)
  // Khoá theo một thứ tự cố định để hai lượt hoàn cùng lúc không khoá chéo nhau.
  const ids = [...new Set(data.ids)].sort()
  await db.transaction(async (tx) => {
    for (const id of ids) await reimburseInTx(tx, ctx, id, data)
  })
  return ids.length
}

export async function undoReimburseStaffAdvance(
  db: DB,
  ctx: AccessContext,
  id: string,
  /** Xoá phiếu đã chi ở Đề nghị chi đã kiểm quyền xoá phiếu, không đòi thêm quyền Quỹ tiền mặt. */
  options?: { skipPermission?: boolean },
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  if (!options?.skipPermission) assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(shortTermCashTransactions)
      .where(eq(shortTermCashTransactions.id, id))
      .for('update')
    if (!before) throw new NotFoundError()
    if (!options?.skipPermission) assertCanOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')
    assertNotInPayroll(before)
    if (before.kind !== 'staff_advance' || !before.reimbursedAt) {
      throw new ValidationError('Khoản ứng này chưa được hoàn')
    }
    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        reimbursedAt: null,
        reimbursedOn: null,
        reimbursedBy: null,
        reimbursementMethod: null,
        reimbursementNote: '',
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: 'Huỷ trạng thái đã hoàn tiền nhân viên ứng',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function collectBoxCash(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  const data = parseWithValidation(collectBoxCashSchema, input)
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(shortTermCashTransactions)
      .where(eq(shortTermCashTransactions.id, id))
      .for('update')
    if (!before) throw new NotFoundError()
    assertCanOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')
    if (before.kind !== 'cash_in' || before.fundStatus !== 'in_box') {
      throw new ValidationError('Khoản thu này không ở trạng thái đang trong hộp')
    }

    const collectedOn = data.collectedOn ?? todayVN()
    const now = new Date()
    const deductChange = data.deductChangeFromBox && before.changeDueAmount > 0 && !before.changeReturnedAt

    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        fundStatus: 'in_fund',
        collectedAt: now,
        collectedOn,
        collectedBy: ctx.userId,
        ...(deductChange
          ? {
              changeReturnedAt: now,
              changeReturnedOn: collectedOn,
              changeReturnedBy: ctx.userId,
              changeReturnMethod: 'from_box' as const,
            }
          : {}),
        updatedAt: now,
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: deductChange ? 'Nộp tiền từ hộp vào quỹ (đã trừ tiền thối)' : 'Nộp tiền từ hộp vào quỹ',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function returnCashChange(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  const data = parseWithValidation(returnCashChangeSchema, input)
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(shortTermCashTransactions)
      .where(eq(shortTermCashTransactions.id, id))
      .for('update')
    if (!before) throw new NotFoundError()
    assertCanOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')
    if (before.kind !== 'cash_in' || before.changeDueAmount <= 0) {
      throw new ValidationError('Giao dịch này không có tiền cần thối cho khách')
    }
    if (before.changeReturnedAt) {
      throw new ValidationError('Khoản tiền thối này đã được xử lý trước đó')
    }
    if (data.method === 'from_box' && before.fundStatus !== 'in_box') {
      throw new ValidationError('Chỉ trừ trực tiếp từ hộp khi tiền đang trong hộp')
    }

    const returnedOn = data.returnedOn ?? todayVN()
    const now = new Date()
    let changeReturnStaffId: string | null = null
    let changeReturnStaffEmployeeId: string | null = null
    let changeReturnAdvanceTxId: string | null = null
    let changeReturnCreditId: string | null = null

    if (data.method === 'staff_advance') {
      const advancer = await resolveAdvancer(
        tx,
        { userId: data.staffUserId, employeeId: data.staffEmployeeId },
        ctx.userId,
        'staffUserId',
        'Nhân viên thối tiền không hợp lệ',
      )
      const [outCat] = await tx
        .select({ id: shortTermCashCategories.id })
        .from(shortTermCashCategories)
        .where(eq(shortTermCashCategories.direction, 'out'))
        .orderBy(desc(shortTermCashCategories.isActive), asc(shortTermCashCategories.sortOrder))
        .limit(1)
      if (!outCat) {
        throw new ValidationError('Chưa có danh mục chi tiền mặt để tạo khoản ứng')
      }

      const [advRow] = await tx
        .insert(shortTermCashTransactions)
        .values({
          kind: 'staff_advance',
          amount: before.changeDueAmount,
          occurredOn: returnedOn,
          facilityId: before.facilityId,
          roomId: before.roomId,
          stayId: before.stayId,
          categoryId: outCat.id,
          note: before.note ? `Thối tiền thừa: ${before.note}` : 'Thối tiền thừa cho khách',
          advancedByUserId: advancer.userId,
          advancedByEmployeeId: advancer.employeeId,
          recordedBy: ctx.userId,
        })
        .returning()

      changeReturnStaffId = advancer.userId
      changeReturnStaffEmployeeId = advancer.employeeId
      changeReturnAdvanceTxId = advRow.id
    } else if (data.method === 'guest_credit') {
      const picked = data.tenantId ? await creditCustomer(tx, ctx, data.tenantId) : null
      const tenantId = data.tenantId ?? (before.stayId ? await tenantOfStay(tx, before.stayId) : null)
      let resolvedGuestName = data.guestName?.trim() || picked?.name || ''
      if (!resolvedGuestName && before.stayId) {
        const [g] = await tx
          .select({ fullName: shortTermGuests.fullName })
          .from(shortTermGuests)
          .where(eq(shortTermGuests.stayId, before.stayId))
          .orderBy(desc(shortTermGuests.isPrimary))
          .limit(1)
        resolvedGuestName = g?.fullName ?? ''
      }
      if (!resolvedGuestName) resolvedGuestName = 'Khách lẻ'

      const [creditRow] = await tx
        .insert(shortTermGuestCredits)
        .values({
          facilityId: before.facilityId ?? null,
          stayId: before.stayId,
          tenantId,
          guestName: resolvedGuestName,
          guestContact: data.guestContact?.trim() || (picked?.contact ?? ''),
          source: 'cash_change',
          sourceTransactionId: before.id,
          originalAmount: before.changeDueAmount,
          occurredOn: returnedOn,
          note: before.note ? `Tiền thối giữ lại: ${before.note}` : 'Tiền thối giữ lại cho khách dùng lần sau',
          recordedBy: ctx.userId,
        })
        .returning()

      changeReturnCreditId = creditRow.id
    }

    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        ...(data.method === 'from_box'
          ? {
              fundStatus: 'in_fund' as const,
              collectedAt: now,
              collectedOn: returnedOn,
              collectedBy: ctx.userId,
            }
          : {}),
        changeReturnedAt: now,
        changeReturnedOn: returnedOn,
        changeReturnedBy: ctx.userId,
        changeReturnMethod: data.method,
        changeReturnStaffId,
        changeReturnStaffEmployeeId,
        changeReturnAdvanceTxId,
        changeReturnCreditId,
        updatedAt: now,
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: 'Xác nhận đã thối tiền thừa cho khách',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function undoReturnCashChange(
  db: DB,
  ctx: AccessContext,
  id: string,
): Promise<typeof shortTermCashTransactions.$inferSelect> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(shortTermCashTransactions)
      .where(eq(shortTermCashTransactions.id, id))
      .for('update')
    if (!before) throw new NotFoundError()
    assertCanOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')
    if (before.kind !== 'cash_in' || !before.changeReturnedAt) {
      throw new ValidationError('Khoản tiền thối này chưa được đánh dấu đã thối')
    }

    if (before.changeReturnMethod === 'staff_advance' && before.changeReturnAdvanceTxId) {
      const [adv] = await tx
        .select()
        .from(shortTermCashTransactions)
        .where(eq(shortTermCashTransactions.id, before.changeReturnAdvanceTxId))
        .for('update')
      if (adv) {
        assertNotInPayroll(adv)
        if (adv.reimbursedAt) {
          throw new ValidationError('Khoản ứng tiền thối đã được hoàn — hãy huỷ hoàn tiền nhân viên trước')
        }
        await tx.delete(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, adv.id))
      }
    }

    if (before.changeReturnMethod === 'guest_credit' && before.changeReturnCreditId) {
      await lockGuestCredit(tx, before.changeReturnCreditId)
      const [usage] = await tx
        .select({ id: shortTermGuestCreditUsages.id })
        .from(shortTermGuestCreditUsages)
        .where(eq(shortTermGuestCreditUsages.creditId, before.changeReturnCreditId))
        .limit(1)
      if (usage) {
        throw new ValidationError('Khách đã sử dụng/hoàn khoản tiền dư liên kết — hãy xoá lịch sử sử dụng trước')
      }
      await tx.delete(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, before.changeReturnCreditId))
    }

    const [after] = await tx
      .update(shortTermCashTransactions)
      .set({
        changeReturnedAt: null,
        changeReturnedOn: null,
        changeReturnedBy: null,
        changeReturnMethod: null,
        changeReturnStaffId: null,
        changeReturnStaffEmployeeId: null,
        changeReturnAdvanceTxId: null,
        changeReturnCreditId: null,
        updatedAt: new Date(),
      })
      .where(eq(shortTermCashTransactions.id, id))
      .returning()

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'short_term_cash_transaction',
      summary: 'Huỷ trạng thái đã thối tiền khách',
      entityId: id,
      before,
      after,
    })
    return after
  })
}

export async function deleteCashTransaction(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCan(ctx, 'short_term_cash')
  assertUuid(id)
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(shortTermCashTransactions)
      .where(eq(shortTermCashTransactions.id, id))
      .for('update')
    if (!before) throw new NotFoundError()
    assertCanOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')
    assertNotInPayroll(before)
    if (before.assetId || before.purchaseId)
      throw new ValidationError('Khoản chi mua hàng chỉ sửa hoặc xoá ở màn Mua hàng')
    assertCanDeleteOnRecord(ctx, 'short_term_cash', before.facilityId ?? null, 'all_facilities')

    if (before.changeReturnAdvanceTxId) {
      const [adv] = await tx
        .select()
        .from(shortTermCashTransactions)
        .where(eq(shortTermCashTransactions.id, before.changeReturnAdvanceTxId))
        .for('update')
      if (adv) {
        assertNotInPayroll(adv)
        if (adv.reimbursedAt) {
          throw new ValidationError('Khoản ứng tiền thối liên kết đã được hoàn — hãy huỷ hoàn trước khi xoá')
        }
        await tx.delete(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, adv.id))
      }
    }

    if (before.changeReturnCreditId) {
      await lockGuestCredit(tx, before.changeReturnCreditId)
      const [usage] = await tx
        .select({ id: shortTermGuestCreditUsages.id })
        .from(shortTermGuestCreditUsages)
        .where(eq(shortTermGuestCreditUsages.creditId, before.changeReturnCreditId))
        .limit(1)
      if (usage) {
        throw new ValidationError(
          'Khách đã sử dụng/hoàn khoản tiền dư liên kết — hãy xoá lịch sử sử dụng trước khi xoá',
        )
      }
      await tx.delete(shortTermGuestCredits).where(eq(shortTermGuestCredits.id, before.changeReturnCreditId))
    }

    await tx.delete(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'short_term_cash_transaction',
      summary: 'Xoá giao dịch quỹ tiền mặt ngắn hạn',
      entityId: id,
      before,
    })
  })
}
import { cashFacilityOf } from './cash-facility'
