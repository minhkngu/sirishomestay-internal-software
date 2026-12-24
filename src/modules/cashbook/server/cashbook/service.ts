import { and, asc, eq, inArray, isNull, notInArray, or, sql, type SQL } from 'drizzle-orm'
import { depositEntries, expenses, invoiceLines, invoices, leases, payments, rooms, tenants } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, can, seesAllFacilities, type AccessContext, assertCanOnRecord } from '@/domain/access'
import { depositHeld, depositMovement, expenseLabel, type LedgerRow } from '@/domain/cashbook'
import { splitPaymentsDepositFirst, transferCredit } from '@/domain/deposit'
import { VN_TIME_ZONE } from '@/domain/dates'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { listWalletCashEntries, WALLET_ENTRY_LABELS, readInvoiceAmounts } from '@/modules/leasing'
import { displayName } from '@/modules/tenants'
import { recordAudit } from '@/modules/platform'
import { expenseInput } from './schemas'

/** Cột ngày thuộc tháng YYYY-MM (cột kiểu date không dùng LIKE được). */
const inMonth = (column: Parameters<typeof inArray>[0], month?: string): SQL | undefined =>
  month ? sql`to_char(${column}, 'YYYY-MM') = ${month}` : undefined
const NONE = ['00000000-0000-0000-0000-000000000000']

/** Cơ sở người dùng được xem sổ quỹ (null = mọi cơ sở). */
function scopeOf(ctx: AccessContext, facilityId?: string): string[] | null {
  assertCan(ctx, 'cashbook')
  if (facilityId) {
    assertCan(ctx, 'cashbook', facilityId)
    return [facilityId]
  }
  return ctx.isAdmin ? null : [...ctx.facilityIds]
}
const inScope = (column: Parameters<typeof inArray>[0], scope: string[] | null) =>
  scope ? inArray(column, scope.length ? scope : NONE) : undefined

/**
 * Điều kiện phạm vi cho bảng chi: người xem được tất cả toà thấy thêm khoản chung (cơ sở trống);
 * `scope` là null (quản trị viên) thì không lọc gì cả.
 */
const expenseInScope = (scope: string[] | null, includeCommon: boolean): SQL | undefined => {
  if (!scope) return undefined
  const own = inScope(expenses.facilityId, scope)
  return includeCommon ? or(own, isNull(expenses.facilityId)) : own
}

/** Khoản chi chung (không cơ sở) chỉ quản trị viên và người xem được tất cả toà thao tác được. */
function assertCashFacility(ctx: AccessContext, facilityId: string | null): void {
  if (facilityId !== null) return assertCan(ctx, 'cashbook', facilityId)
  assertCan(ctx, 'cashbook')
  if (!seesAllFacilities(ctx))
    throw new ForbiddenError('Khoản chi chung chỉ quản trị viên và người xem được tất cả toà thao tác được')
}

const hhmm = (at: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(at)
const when = (at: Date | null | undefined) => ({ time: at ? hhmm(at) : '', at: at ? at.toISOString() : '' })

/** Sổ quỹ chung: thu tiền thuê + cọc + chi, mới nhất trước. `month` dạng YYYY-MM, bỏ trống là tất cả. */
export async function listCashbook(
  db: DB,
  ctx: AccessContext,
  input: { month?: string; facilityId?: string } = {},
): Promise<{ rows: LedgerRow[]; depositHeld: number }> {
  const scope = scopeOf(ctx, input.facilityId)
  const month = input.month && /^\d{4}-\d{2}$/.test(input.month) ? input.month : undefined
  const [pay, dep, exp, depAll] = await Promise.all([
    db
      .select({
        p: payments,
        facilityId: invoices.facilityId,
        code: invoices.code,
        roomCode: rooms.code,
        kind: tenants.kind,
        fullName: tenants.fullName,
        companyName: tenants.companyName,
      })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .innerJoin(leases, eq(leases.id, invoices.leaseId))
      .innerJoin(rooms, eq(rooms.id, leases.roomId))
      .innerJoin(tenants, eq(tenants.id, leases.tenantId))
      .where(
        and(
          inScope(invoices.facilityId, scope),
          inMonth(payments.paidOn, month),
          // Khoản dùng ví và khoản "carry" (chuyển nợ sang hợp đồng mới) không phải tiền mới thu
          notInArray(payments.method, ['wallet', 'carry']),
        ),
      ),
    db
      .select({
        e: depositEntries,
        facilityId: rooms.facilityId,
        roomCode: rooms.code,
        kind: tenants.kind,
        fullName: tenants.fullName,
        companyName: tenants.companyName,
      })
      .from(depositEntries)
      .innerJoin(leases, eq(leases.id, depositEntries.leaseId))
      .innerJoin(rooms, eq(rooms.id, leases.roomId))
      .innerJoin(tenants, eq(tenants.id, leases.tenantId))
      .where(and(inScope(rooms.facilityId, scope), inMonth(depositEntries.date, month))),
    db
      .select({ x: expenses, roomCode: rooms.code })
      .from(expenses)
      .leftJoin(rooms, eq(rooms.id, expenses.roomId))
      .where(and(expenseInScope(scope, !input.facilityId && seesAllFacilities(ctx)), inMonth(expenses.date, month))),
    db
      .select({ type: depositEntries.type, status: depositEntries.status, amount: depositEntries.amount })
      .from(depositEntries)
      .innerJoin(leases, eq(leases.id, depositEntries.leaseId))
      .innerJoin(rooms, eq(rooms.id, leases.roomId))
      .where(inScope(rooms.facilityId, scope)),
  ])
  // Hoá đơn có dòng "Tiền cọc còn thiếu": tiền thu trả cọc trước, phần cọc và phần tiền thuê ghi thành hai dòng riêng
  const depositInvoiceIds = [...new Set(pay.map((r) => r.p.invoiceId))]
  const depositLines = depositInvoiceIds.length
    ? await db
        .select({ invoiceId: invoiceLines.invoiceId, amount: sql<number>`sum(${invoiceLines.amount})::float8` })
        .from(invoiceLines)
        .where(and(inArray(invoiceLines.invoiceId, depositInvoiceIds), eq(invoiceLines.type, 'deposit')))
        .groupBy(invoiceLines.invoiceId)
    : []
  const depositDueOf = new Map(depositLines.map((l) => [l.invoiceId, l.amount]))
  // Khoản chuyển từ hợp đồng cũ đã trả cọc trước tiền thu
  const creditOf = new Map<string, number>()
  if (depositDueOf.size) {
    const lineRows = await db
      .select({ invoiceId: invoiceLines.invoiceId, amount: invoiceLines.amount, meta: invoiceLines.meta })
      .from(invoiceLines)
      .where(inArray(invoiceLines.invoiceId, [...depositDueOf.keys()]))
    for (const id of depositDueOf.keys()) creditOf.set(id, transferCredit(lineRows.filter((l) => l.invoiceId === id)))
  }
  const splitOf = new Map<string, { deposit: number; rent: number }>()
  if (depositDueOf.size) {
    const allPays = await db
      .select({ id: payments.id, invoiceId: payments.invoiceId, amount: payments.amount })
      .from(payments)
      .where(inArray(payments.invoiceId, [...depositDueOf.keys()]))
      .orderBy(asc(payments.paidOn), asc(payments.createdAt))
    for (const invoiceId of depositDueOf.keys())
      for (const [id, split] of splitPaymentsDepositFirst(
        allPays.filter((p) => p.invoiceId === invoiceId),
        depositDueOf.get(invoiceId)!,
        creditOf.get(invoiceId) ?? 0,
      ))
        splitOf.set(id, split)
  }
  const paymentRows = pay.flatMap((r): LedgerRow[] => {
    const split = splitOf.get(r.p.id)
    const base = {
      source: 'payment' as const,
      id: r.p.id,
      date: r.p.paidOn,
      direction: 'in' as const,
      counted: true,
      facilityId: r.facilityId,
      roomCode: r.roomCode,
      party: displayName(r),
      method: r.p.method,
      note: r.p.note || r.code,
      rawNote: r.p.note,
      status: 'done' as const,
      fullAmount: r.p.amount,
      ...when(r.p.createdAt),
    }
    if (!split || split.deposit === 0)
      return [{ ...base, key: `payment:${r.p.id}`, kind: 'rent', label: 'Thu tiền thuê', amount: r.p.amount }]
    return [
      { ...base, key: `payment-deposit:${r.p.id}`, kind: 'deposit', label: 'Thu cọc', amount: split.deposit },
      ...(split.rent !== 0
        ? [{ ...base, key: `payment:${r.p.id}`, kind: 'rent', label: 'Thu tiền thuê', amount: split.rent }]
        : []),
    ]
  })
  // Biến động ví có tiền thật: thu dư, phiếu chuyển vào ví (thu), trả lại khách (chi)
  const overpay = await listWalletCashEntries(db, { facilityIds: scope ?? 'all', month })
  const overTenants = overpay.length
    ? await db
        .select()
        .from(tenants)
        .where(inArray(tenants.id, [...new Set(overpay.map((o) => o.tenantId))]))
    : []
  const overLeaseIds = [...new Set(overpay.flatMap((o) => (o.leaseId ? [o.leaseId] : [])))]
  const overRooms = overLeaseIds.length
    ? await db
        .select({ leaseId: leases.id, roomCode: rooms.code })
        .from(leases)
        .innerJoin(rooms, eq(rooms.id, leases.roomId))
        .where(inArray(leases.id, overLeaseIds))
    : []
  const overPayments = overpay.flatMap((o) => (o.paymentId ? [o.paymentId] : []))
  const overMethods = overPayments.length
    ? await db
        .select({ id: payments.id, method: payments.method })
        .from(payments)
        .where(inArray(payments.id, overPayments))
    : []
  const walletRows = overpay.map((o): LedgerRow => {
    const t = overTenants.find((x) => x.id === o.tenantId)
    return {
      key: `wallet:${o.id}`,
      source: 'wallet',
      id: o.id,
      date: o.date,
      direction: o.kind === 'refund_out' ? 'out' : 'in',
      kind: 'rent',
      label: WALLET_ENTRY_LABELS[o.kind],
      amount: o.kind === 'refund_out' ? -o.amount : o.amount,
      counted: true,
      facilityId: o.facilityId,
      roomCode: overRooms.find((r) => r.leaseId === o.leaseId)?.roomCode ?? null,
      party: t ? displayName(t) : '',
      method: overMethods.find((m) => m.id === o.paymentId)?.method ?? null,
      note: o.note,
      status: 'done',
      ...when(o.createdAt),
    }
  })
  const rows: LedgerRow[] = [
    ...paymentRows,
    ...walletRows,
    // Sổ quỹ chỉ ghi khi tiền đã thực nhận hoặc đã chi: bỏ cọc chờ thu/hoàn và bù trừ, mất cọc (không có tiền đi qua)
    ...dep
      // Cọc thu cùng hoá đơn đã hiện ở dòng thu cọc của khoản thu, không ghi lần nữa
      .filter(
        (r) =>
          r.e.status === 'done' &&
          depositMovement(r.e.type, r.e.status).counted &&
          !r.e.note.includes('Thu cùng hoá đơn'),
      )
      .map((r): LedgerRow => {
        const m = depositMovement(r.e.type, r.e.status)
        return {
          key: `deposit:${r.e.id}`,
          source: 'deposit',
          id: r.e.id,
          date: r.e.date,
          direction: m.direction,
          kind: 'deposit',
          label: m.label,
          amount: r.e.amount,
          counted: m.counted,
          facilityId: r.facilityId,
          roomCode: r.roomCode,
          party: displayName(r),
          method: r.e.method,
          note: r.e.note,
          status: r.e.status === 'done' ? 'done' : 'pending',
          ...when(r.e.createdAt),
        }
      }),
    ...exp.map((r): LedgerRow => ({
      key: `expense:${r.x.id}`,
      source: 'expense',
      id: r.x.id,
      date: r.x.date,
      direction: 'out',
      kind: r.x.category,
      label: `Chi ${expenseLabel(r.x.category).toLowerCase()}`,
      amount: r.x.amount,
      counted: true,
      facilityId: r.x.facilityId,
      roomCode: r.roomCode,
      party: r.x.payee,
      method: r.x.method,
      note: r.x.note,
      status: 'done',
      ...when(r.x.createdAt),
    })),
  ]
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at) || a.key.localeCompare(b.key))
  return { rows, depositHeld: depositHeld(depAll) }
}

export async function addExpense(db: DB, ctx: AccessContext, input: unknown) {
  const parsed = expenseInput.safeParse(input)
  if (!parsed.success)
    throw new ValidationError(
      parsed.error.issues[0].message,
      Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? '_'), i.message])),
    )
  const data = parsed.data
  assertCashFacility(ctx, data.facilityId)
  await assertRoomInFacility(db, data.roomId ?? null, data.facilityId)
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(expenses)
      .values({ ...data, roomId: data.roomId ?? null, createdBy: ctx.userId })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'expense',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Thêm khoản chi ${expenseLabel(row.category).toLowerCase()}`,
      after: row,
    })
    return row
  })
}
export async function updateExpense(db: DB, ctx: AccessContext, id: string, input: unknown) {
  const parsed = expenseInput.safeParse(input)
  if (!parsed.success)
    throw new ValidationError(
      parsed.error.issues[0].message,
      Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? '_'), i.message])),
    )
  const data = parsed.data
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(expenses).where(eq(expenses.id, id))
    if (!before) throw new NotFoundError()
    assertCashFacility(ctx, before.facilityId)
    assertCashFacility(ctx, data.facilityId)
    await assertRoomInFacility(tx as unknown as DB, data.roomId ?? null, data.facilityId)
    const [after] = await tx
      .update(expenses)
      .set({ ...data, roomId: data.roomId ?? null, updatedAt: new Date() })
      .where(eq(expenses.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'expense',
      entityId: id,
      facilityId: after.facilityId ?? undefined,
      summary: 'Sửa khoản chi',
      before,
      after,
    })
    return after
  })
}
export async function deleteExpense(db: DB, ctx: AccessContext, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(expenses).where(eq(expenses.id, id))
    if (!before) throw new NotFoundError()
    assertCanOnRecord(ctx, 'payments_pay', before.facilityId, 'all_facilities')
    await tx.delete(expenses).where(eq(expenses.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'expense',
      entityId: id,
      facilityId: before.facilityId ?? undefined,
      summary: 'Xoá khoản chi',
      before,
    })
  })
}
/**
 * Gỡ các khoản chi phiếu thanh toán đã ghi vào Thu chi (nhận ra bằng mã phiếu ở đầu ghi chú, cơ sở và số tiền).
 * Khoản đã bị xoá hay sửa tay thì bỏ qua. Trả về số khoản đã gỡ.
 */
export async function removeRequestExpenses(
  tx: DB,
  ctx: AccessContext,
  input: {
    requestId?: string
    code: string
    lines: { facilityId: string | null; amount: number }[]
    skipPermission?: boolean
  },
): Promise<number> {
  const cond = input.requestId
    ? or(
        eq(expenses.paymentRequestId, input.requestId),
        and(isNull(expenses.paymentRequestId), sql`${expenses.note} like ${input.code + ' · %'}`),
      )
    : sql`${expenses.note} like ${input.code + ' · %'}`
  const rows = await tx.select().from(expenses).where(cond)
  const taken = new Set<string>()
  for (const line of input.lines) {
    const row = rows.find((r) => !taken.has(r.id) && r.amount === line.amount && r.facilityId === line.facilityId)
    if (!row) continue
    taken.add(row.id)
    // Khoản do phiếu chi sinh ra: ai được chi ở cơ sở đó thì được đảo (khoản Chung cần phạm vi tất cả cơ sở).
    if (!input.skipPermission) assertCanOnRecord(ctx, 'payments_pay', row.facilityId, 'all_facilities')
    await tx.delete(expenses).where(eq(expenses.id, row.id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'expense',
      entityId: row.id,
      facilityId: row.facilityId ?? undefined,
      summary: `Xoá khoản chi do xoá phiếu thanh toán ${input.code}`,
      before: row,
    })
  }
  return taken.size
}

async function assertRoomInFacility(db: Pick<DB, 'select'>, roomId: string | null, facilityId: string | null) {
  if (!roomId) return
  if (!facilityId) throw new ValidationError('Khoản chi chung không chọn phòng được, hãy chọn cơ sở trước')
  const [room] = await db.select({ facilityId: rooms.facilityId }).from(rooms).where(eq(rooms.id, roomId))
  if (!room || room.facilityId !== facilityId) throw new ValidationError('Phòng không thuộc cơ sở đã chọn')
}

/** Hợp đồng đang hiệu lực trong phạm vi quyền, kèm tổng dư nợ, để chọn khi thu tiền thuê hoặc thu/hoàn cọc. */
export async function listLeaseTargets(
  db: DB,
  ctx: AccessContext,
): Promise<Array<{ leaseId: string; facilityId: string; roomCode: string; tenantName: string; debt: number }>> {
  const scope = scopeOf(ctx)
  const rows = await db
    .select({
      leaseId: leases.id,
      facilityId: rooms.facilityId,
      roomCode: rooms.code,
      kind: tenants.kind,
      fullName: tenants.fullName,
      companyName: tenants.companyName,
    })
    .from(leases)
    .innerJoin(rooms, eq(rooms.id, leases.roomId))
    .innerJoin(tenants, eq(tenants.id, leases.tenantId))
    .where(and(eq(leases.status, 'active'), inScope(rooms.facilityId, scope)))
    .orderBy(asc(rooms.code))
  const allowed = rows.filter((r) => can(ctx, 'cashbook', r.facilityId))
  const leaseIds = allowed.map((r) => r.leaseId)
  const debt = new Map<string, number>()
  if (leaseIds.length) {
    // Dư nợ = tổng còn thiếu của hoá đơn đã duyệt (cùng cách tính với leaseDebt), gom theo nhóm để chỉ tốn vài truy vấn
    const inv = await db
      .select({ id: invoices.id, leaseId: invoices.leaseId })
      .from(invoices)
      .where(and(inArray(invoices.leaseId, leaseIds), eq(invoices.status, 'approved')))
    const ids = inv.map((i) => i.id)
    if (ids.length) {
      const amounts = await readInvoiceAmounts(db, ids)
      for (const i of inv) {
        const { total: t, paid } = amounts.get(i.id)!
        const owed = t - paid
        if (t > 0 && owed > 0) debt.set(i.leaseId, (debt.get(i.leaseId) ?? 0) + owed)
      }
    }
  }
  return allowed.map((r) => ({
    leaseId: r.leaseId,
    facilityId: r.facilityId,
    roomCode: r.roomCode,
    tenantName: displayName(r),
    debt: debt.get(r.leaseId) ?? 0,
  }))
}

/** Chi tiết các khoản chi trong phạm vi quyền, để mở popup sửa. */
export async function listExpenseDetails(db: DB, ctx: AccessContext, month?: string) {
  const scope = scopeOf(ctx)
  const rows = await db
    .select()
    .from(expenses)
    .where(
      and(
        expenseInScope(scope, seesAllFacilities(ctx)),
        month && /^\d{4}-\d{2}$/.test(month) ? inMonth(expenses.date, month) : undefined,
      ),
    )
  return rows.map((r) => ({
    id: r.id,
    facilityId: r.facilityId,
    roomId: r.roomId,
    category: r.category,
    date: r.date,
    amount: r.amount,
    method: r.method,
    payee: r.payee,
    note: r.note,
  }))
}

/** Đổi phương thức chi của các khoản chi gắn với một phiếu thanh toán (chạy trong transaction của payments). */
export async function updateRequestExpensesMethod(tx: DB, requestId: string, method: 'cash' | 'transfer') {
  await tx.update(expenses).set({ method, updatedAt: new Date() }).where(eq(expenses.paymentRequestId, requestId))
}
