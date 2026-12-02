import { and, desc, eq, ilike, inArray, like, sql, type SQL } from 'drizzle-orm'
import { assetPurchaseEvents, assetPurchases, assets } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanDelete,
  facilityScope,
  NotFoundError,
  type AccessContext,
  assertCanView,
  can,
  canView,
} from '@/domain/access'
import { todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import {
  createAssetInTransaction,
  deleteAssetInTransaction,
  moveAssetsInTransaction,
  updateAsset,
} from '@/modules/assets'
import {
  listContactLinks,
  listContacts,
  registerContactEntityResolver,
  setContactLinks,
  type ContactChipData,
} from '@/modules/contacts'
import { recordAudit } from '@/modules/platform'
import { deleteAssetPurchaseCash, recordAssetPurchaseCash, updateAssetPurchaseCash } from '@/modules/short-term'
import { userNamesByIds } from '@/modules/users'
import {
  purchaseStatus,
  summarizePurchase,
  type PurchaseEventType,
  type PurchaseState,
  type PurchaseStatus,
  type PurchaseSummary,
} from '../../domain/purchase-state'
import {
  allocateSchema,
  createPurchaseSchema,
  patchSpendSchema,
  purchaseFilterSchema,
  receiveSchema,
  spendSchema,
  updatePurchaseSchema,
} from './schemas'

export type PurchaseItem = {
  assetId: string
  code: string
  name: string
  category: string
  facilityId: string
  locationKind: string
  locationId: string
  quantity: number
  expectedPrice: number
  state: PurchaseState
  status: PurchaseStatus
  receivedOn: string | null
  summary: PurchaseSummary
  contacts: ContactChipData[]
}
export type PurchaseEventItem = {
  id: string
  type: PurchaseEventType
  occurredOn: string
  amount: number | null
  cashTransactionId: string | null
  actorName: string
  note: string
}

const labelOf = (a: { code: string; name: string }) => `${a.code} · ${a.name}`

async function loadPurchase(tx: Pick<DB, 'select'>, ctx: AccessContext, assetId: string, view = false) {
  const [row] = await tx
    .select({ purchase: assetPurchases, asset: assets })
    .from(assetPurchases)
    .innerJoin(assets, eq(assets.id, assetPurchases.assetId))
    .where(eq(assetPurchases.assetId, assetId))
  if (!row) throw new NotFoundError()
  ;(view ? assertCanView : assertCan)(ctx, 'assets', row.asset.facilityId)
  return row
}

async function nextCode(tx: DB): Promise<string> {
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(assets)
    .where(like(assets.code, 'MH-%'))
  for (let i = n + 1; ; i++) {
    const code = `MH-${String(i).padStart(4, '0')}`
    const [dup] = await tx.select({ id: assets.id }).from(assets).where(eq(assets.code, code))
    if (!dup) return code
  }
}

async function addEvent(
  tx: Pick<DB, 'insert'>,
  e: {
    assetId: string
    type: PurchaseEventType
    occurredOn: string
    actorId: string
    amount?: number
    cashTransactionId?: string
    note?: string
  },
): Promise<void> {
  await tx.insert(assetPurchaseEvents).values({
    assetId: e.assetId,
    type: e.type,
    occurredOn: e.occurredOn,
    actorId: e.actorId,
    amount: e.amount ?? null,
    cashTransactionId: e.cashTransactionId ?? null,
    note: e.note ?? '',
  })
}

/** Tạo món cần mua: gắn vào tài sản có sẵn (nếu truyền assetId) hoặc tạo mới tài sản ở vị trí "chưa xếp" của cơ sở. */
export async function createPurchase(db: DB, ctx: AccessContext, input: unknown): Promise<{ assetId: string }> {
  const data = parseInput(createPurchaseSchema, input)
  assertCan(ctx, 'assets', data.facilityId)
  return db.transaction(async (tx) => {
    let assetId = data.assetId
    if (assetId) {
      const [existing] = await tx.select().from(assets).where(eq(assets.id, assetId))
      if (!existing) throw new NotFoundError()
      assertCan(ctx, 'assets', existing.facilityId)
      const [dup] = await tx
        .select({ assetId: assetPurchases.assetId })
        .from(assetPurchases)
        .where(eq(assetPurchases.assetId, assetId))
      if (dup) throw new ValidationError('Tài sản này đã gắn đơn mua hàng')
    } else {
      const asset = await createAssetInTransaction(tx as unknown as DB, ctx, {
        code: await nextCode(tx as unknown as DB),
        name: data.name,
        category: data.category,
        value: data.expectedPrice,
        facilityId: data.facilityId,
        location: { kind: 'unassigned', id: data.facilityId },
      })
      assetId = asset.id
    }
    await tx.insert(assetPurchases).values({
      assetId,
      quantity: data.quantity,
      expectedPrice: data.expectedPrice,
      note: data.note,
      createdBy: ctx.userId,
    })
    await addEvent(tx, { assetId, type: 'created', occurredOn: todayVN(), actorId: ctx.userId })
    if (data.contactIds.length)
      await setContactLinks(tx as unknown as DB, ctx, {
        entityType: 'asset_purchase',
        entityId: assetId,
        contactIds: data.contactIds,
        role: 'Nhà cung cấp',
      })
    return { assetId }
  })
}

export async function setPurchaseContacts(
  db: DB,
  ctx: AccessContext,
  assetId: string,
  contactIds: string[],
): Promise<void> {
  await loadPurchase(db, ctx, assetId)
  await setContactLinks(db, ctx, { entityType: 'asset_purchase', entityId: assetId, contactIds, role: 'Nhà cung cấp' })
}

/** Sửa món hàng: tên, loại, giá dự kiến (đồng bộ sang tài sản) và nhà cung cấp. */
export async function updatePurchase(db: DB, ctx: AccessContext, assetId: string, input: unknown): Promise<void> {
  const data = parseInput(updatePurchaseSchema, input)
  await db.transaction(async (tx) => {
    const { asset } = await loadPurchase(tx, ctx, assetId)
    assertCan(ctx, 'assets', asset.facilityId)
    await updateAsset(tx as unknown as DB, ctx, assetId, {
      name: data.name,
      category: data.category,
      value: data.expectedPrice,
    })
    await tx
      .update(assetPurchases)
      .set({ quantity: data.quantity, expectedPrice: data.expectedPrice, updatedAt: new Date() })
      .where(eq(assetPurchases.assetId, assetId))
    if (data.contactIds !== undefined)
      await setContactLinks(tx as unknown as DB, ctx, {
        entityType: 'asset_purchase',
        entityId: assetId,
        contactIds: data.contactIds,
        role: 'Nhà cung cấp',
      })
  })
}

/** Chi tiền cho món hàng: một dòng chi trong Quỹ tiền mặt cùng một dòng lịch sử, trong một giao dịch. */
export async function spendOnPurchase(db: DB, ctx: AccessContext, input: unknown) {
  const data = parseInput(spendSchema, input)
  return db.transaction(async (tx) => {
    const { asset } = await loadPurchase(tx, ctx, data.assetId)
    const cash = await recordAssetPurchaseCash(tx as unknown as DB, ctx, {
      assetId: asset.id,
      facilityId: asset.facilityId,
      purchaseKind: data.purchaseKind,
      amount: data.amount,
      occurredOn: data.occurredOn,
      note: data.note,
      assetLabel: labelOf(asset),
    })
    await addEvent(tx, {
      assetId: asset.id,
      type: data.purchaseKind,
      occurredOn: data.occurredOn,
      actorId: ctx.userId,
      amount: data.amount,
      cashTransactionId: cash.id,
      note: data.note,
    })
    return cash
  })
}

async function eventOfCash(tx: Pick<DB, 'select'>, txId: string) {
  const [ev] = await tx.select().from(assetPurchaseEvents).where(eq(assetPurchaseEvents.cashTransactionId, txId))
  if (!ev) throw new NotFoundError()
  return ev
}

export async function updatePurchaseSpend(db: DB, ctx: AccessContext, txId: string, input: unknown) {
  const data = parseInput(patchSpendSchema, input)
  return db.transaction(async (tx) => {
    const ev = await eventOfCash(tx, txId)
    const { asset } = await loadPurchase(tx, ctx, ev.assetId)
    const cash = await updateAssetPurchaseCash(tx as unknown as DB, ctx, txId, data, labelOf(asset))
    await tx
      .update(assetPurchaseEvents)
      .set({ type: data.purchaseKind, amount: data.amount, occurredOn: data.occurredOn, note: data.note })
      .where(eq(assetPurchaseEvents.id, ev.id))
    return cash
  })
}

export async function deletePurchaseSpend(db: DB, ctx: AccessContext, txId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const ev = await eventOfCash(tx, txId)
    await loadPurchase(tx, ctx, ev.assetId)
    await deleteAssetPurchaseCash(tx as unknown as DB, ctx, txId)
    await tx.delete(assetPurchaseEvents).where(eq(assetPurchaseEvents.id, ev.id))
  })
}

/** Nhập kho: ghi ngày và người nhận. Cho phép khi chưa trả đủ. */
export async function receivePurchase(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(receiveSchema, input)
  await db.transaction(async (tx) => {
    const { purchase, asset } = await loadPurchase(tx, ctx, data.assetId)
    if (purchase.state !== 'ordered') throw new ValidationError('Món hàng đã nhập kho')
    const receiver = data.receivedBy ?? ctx.userId
    await tx
      .update(assetPurchases)
      .set({ state: 'received', receivedOn: data.receivedOn, receivedBy: receiver, updatedAt: new Date() })
      .where(eq(assetPurchases.assetId, asset.id))
    await addEvent(tx, {
      assetId: asset.id,
      type: 'received',
      occurredOn: data.receivedOn,
      actorId: receiver,
      note: data.note,
    })
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'asset_purchase',
      entityId: asset.id,
      facilityId: asset.facilityId,
      summary: `Nhập kho ${labelOf(asset)}`,
    })
  })
}

/** Phân bổ món đã nhập kho từ "chưa xếp" sang kho, phòng hoặc khu chung; làm được sau khi hàng đã dùng. */
export async function allocatePurchase(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(allocateSchema, input)
  await db.transaction(async (tx) => {
    const { purchase, asset } = await loadPurchase(tx, ctx, data.assetId)
    if (purchase.state !== 'received') throw new ValidationError('Cần nhập kho trước khi phân bổ')
    if (asset.locationKind !== 'unassigned') throw new ValidationError('Món hàng đã được phân bổ')
    await moveAssetsInTransaction(
      tx as unknown as DB,
      ctx,
      [asset.id],
      data.to,
      data.note || 'Phân bổ món hàng mới mua',
    )
    await addEvent(tx, {
      assetId: asset.id,
      type: 'allocated',
      occurredOn: todayVN(),
      actorId: ctx.userId,
      note: data.note,
    })
  })
}

export async function listPurchases(db: DB, ctx: AccessContext, filter: unknown = {}): Promise<PurchaseItem[]> {
  assertCanView(ctx, 'assets')
  const f = parseInput(purchaseFilterSchema, filter)
  const scope = facilityScope(ctx)
  const conds: (SQL | undefined)[] = []
  if (scope !== 'all') conds.push(scope.length ? inArray(assets.facilityId, scope) : sql`false`)
  if (f.facilityId) conds.push(eq(assets.facilityId, f.facilityId))
  if (f.q) conds.push(ilike(assets.searchText, `%${f.q.replace(/[%_\\]/g, '\\$&')}%`))
  const rows = await db
    .select({ purchase: assetPurchases, asset: assets })
    .from(assetPurchases)
    .innerJoin(assets, eq(assets.id, assetPurchases.assetId))
    .where(and(...conds))
    .orderBy(desc(assetPurchases.createdAt))
  const ids = rows.map((r) => r.asset.id)
  const events = ids.length
    ? await db
        .select()
        .from(assetPurchaseEvents)
        .where(
          and(inArray(assetPurchaseEvents.assetId, ids), inArray(assetPurchaseEvents.type, ['deposit', 'payment'])),
        )
    : []
  const contacts = await listContactLinks(db, 'asset_purchase', ids)
  const items = rows.map(({ purchase, asset }): PurchaseItem => {
    const pays = events
      .filter((e) => e.assetId === asset.id)
      .map((e) => ({ purchaseKind: e.type as 'deposit' | 'payment', amount: e.amount ?? 0 }))
    return {
      assetId: asset.id,
      code: asset.code,
      name: asset.name,
      category: asset.category,
      facilityId: asset.facilityId,
      locationKind: asset.locationKind,
      locationId: asset.locationId,
      quantity: purchase.quantity,
      expectedPrice: purchase.expectedPrice,
      state: purchase.state,
      status: purchaseStatus(purchase.state, asset.locationKind),
      receivedOn: purchase.receivedOn,
      summary: summarizePurchase(purchase.expectedPrice, pays),
      contacts: contacts.get(asset.id) ?? [],
    }
  })
  return f.status ? items.filter((i) => i.status === f.status) : items
}

export async function getPurchaseDetail(
  db: DB,
  ctx: AccessContext,
  assetId: string,
): Promise<{
  item: PurchaseItem
  events: PurchaseEventItem[]
  note: string
  category: string
  /** null: không có quyền Liên hệ. */
  contactOptions: { id: string; name: string; phone: string; group: string }[] | null
}> {
  const { purchase, asset } = await loadPurchase(db, ctx, assetId, true)
  const item = (await listPurchases(db, ctx, {})).find((i) => i.assetId === assetId)
  if (!item) throw new NotFoundError()
  const evs = await db
    .select()
    .from(assetPurchaseEvents)
    .where(eq(assetPurchaseEvents.assetId, assetId))
    .orderBy(desc(assetPurchaseEvents.occurredOn), desc(assetPurchaseEvents.createdAt))
  const names = await userNamesByIds(db, ctx, [...new Set(evs.map((e) => e.actorId))])
  return {
    item,
    note: purchase.note,
    category: asset.category,
    contactOptions: can(ctx, 'contacts')
      ? (await listContacts(db, ctx, {})).map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group }))
      : null,
    events: evs.map((e) => ({
      id: e.id,
      type: e.type,
      occurredOn: e.occurredOn,
      amount: e.amount,
      cashTransactionId: e.cashTransactionId,
      actorName: names.get(e.actorId) ?? '—',
      note: e.note,
    })),
  }
}

/** Xoá món hàng mua nhầm. Còn khoản chi thì phải xoá khoản chi trước để số dư quỹ được trả lại rõ ràng. */
export async function deletePurchase(db: DB, ctx: AccessContext, assetId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const { asset } = await loadPurchase(tx, ctx, assetId)
    assertCanDelete(ctx, 'assets', asset.facilityId)
    const [spent] = await tx
      .select({ id: assetPurchaseEvents.id })
      .from(assetPurchaseEvents)
      .where(and(eq(assetPurchaseEvents.assetId, assetId), inArray(assetPurchaseEvents.type, ['deposit', 'payment'])))
      .limit(1)
    if (spent) throw new ValidationError('Món hàng còn khoản chi, hãy xoá các khoản chi trước')
    await setContactLinks(tx as unknown as DB, ctx, { entityType: 'asset_purchase', entityId: assetId, contactIds: [] })
    await deleteAssetInTransaction(tx as unknown as DB, ctx, assetId)
  })
}

registerContactEntityResolver('asset_purchase', async (db, ids, ctx) => {
  const rows = await db
    .select({ id: assets.id, code: assets.code, name: assets.name, facilityId: assets.facilityId })
    .from(assets)
    .where(inArray(assets.id, ids))
  return new Map(
    rows
      .filter((r) => canView(ctx, 'assets', r.facilityId))
      .map((r) => [r.id, { title: r.name, sub: r.code, href: `/purchasing?open=${r.id}` }]),
  )
})
