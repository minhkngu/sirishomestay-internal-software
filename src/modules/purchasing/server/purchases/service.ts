import { and, desc, eq, ilike, inArray, isNull, like, or, sql, type SQL } from 'drizzle-orm'
import { assetCategories, assetModels, assets, facilities, purchaseEvents, purchases } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanDelete,
  assertCanView,
  can,
  canView,
  facilityScope,
  NotFoundError,
  type AccessContext,
} from '@/domain/access'
import type { AssetGroup } from '@/domain/asset-labels'
import { todayVN } from '@/domain/dates'
import { ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import {
  createAssetsBatchInTransaction,
  deleteAssetInTransaction,
  listAssets,
  listAssetsByPurchase,
  moveAssetsInTransaction,
  receiveStockFromPurchaseInTransaction,
  revertStockFromPurchaseInTransaction,
  type Asset,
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
  allocateAssetsSchema,
  createPurchaseSchema,
  patchSpendSchema,
  purchaseFilterSchema,
  receiveSchema,
  spendSchema,
  updatePurchaseSchema,
} from './schemas'

export type PurchaseItem = {
  id: string
  code: string
  facilityId: string | null
  modelId: string | null
  categoryId: string | null
  categoryName: string
  name: string
  brand: string
  model: string
  unit: string
  trackingGroup: AssetGroup
  quantity: number
  expectedPrice: number
  state: PurchaseState
  status: PurchaseStatus
  receivedOn: string | null
  stockItemId: string | null
  assetCount: number
  allocatedCount: number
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

export type PurchaseDetailData = {
  item: PurchaseItem
  assets: Asset[]
  unlinkedAssets: { id: string; code: string; name: string }[]
  events: PurchaseEventItem[]
  note: string
  /** null: không có quyền Liên hệ. */
  contactOptions: { id: string; name: string; phone: string; group: string }[] | null
}

const labelOf = (p: { code: string; name: string }) => `${p.code} · ${p.name}`

async function loadPurchase(tx: Pick<DB, 'select'>, ctx: AccessContext, purchaseId: string, view = false) {
  const [row] = await tx.select().from(purchases).where(eq(purchases.id, purchaseId))
  if (!row) throw new NotFoundError()
  ;(view ? assertCanView : assertCan)(ctx, 'assets', row.facilityId ?? undefined)
  return row
}

async function nextCode(tx: Pick<DB, 'select'>): Promise<string> {
  const [{ n }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(purchases)
    .where(like(purchases.code, 'MH-%'))
  for (let i = n + 1; ; i++) {
    const code = `MH-${String(i).padStart(4, '0')}`
    const [dup] = await tx.select({ id: purchases.id }).from(purchases).where(eq(purchases.code, code))
    if (!dup) return code
  }
}

async function addEvent(
  tx: Pick<DB, 'insert'>,
  e: {
    purchaseId: string
    type: PurchaseEventType
    occurredOn: string
    actorId: string
    amount?: number
    cashTransactionId?: string
    note?: string
  },
): Promise<void> {
  await tx.insert(purchaseEvents).values({
    purchaseId: e.purchaseId,
    type: e.type,
    occurredOn: e.occurredOn,
    actorId: e.actorId,
    amount: e.amount ?? null,
    cashTransactionId: e.cashTransactionId ?? null,
    note: e.note ?? '',
  })
}

/** Tạo lô mua hàng 1-N: chọn từ mẫu chuẩn, gắn tài sản lẻ sẵn có, hoặc nhập tên thủ công. */
export async function createPurchase(db: DB, ctx: AccessContext, input: unknown): Promise<{ purchaseId: string }> {
  const data = parseInput(createPurchaseSchema, input)
  assertCan(ctx, 'assets', data.facilityId ?? undefined)
  return db.transaction(async (tx) => {
    let facilityId = data.facilityId ?? null
    if (facilityId) {
      await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, facilityId)).for('update')
    }
    let name = data.name?.trim() ?? ''
    let brand = data.brand
    let model = data.model
    let categoryId = data.categoryId ?? null
    let trackingGroup: AssetGroup = data.trackingGroup ?? 'room_asset'
    let expectedPrice = data.expectedPrice

    let linkedAsset: Asset | undefined
    if (data.assetId) {
      const [found] = await tx.select().from(assets).where(eq(assets.id, data.assetId))
      if (!found) throw new NotFoundError()
      assertCan(ctx, 'assets', found.facilityId)
      if (facilityId && found.facilityId !== facilityId) throw new ValidationError('Tài sản không thuộc cơ sở đã chọn')
      if (!facilityId) facilityId = found.facilityId
      if (found.purchaseId) throw new ValidationError('Tài sản này đã gắn lô mua hàng')
      linkedAsset = found
      if (!name) name = found.name
      if (!brand) brand = found.brand
      if (!model) model = found.model
      if (!categoryId) categoryId = found.categoryId
      if (!data.trackingGroup && !found.categoryId && found.locationKind === 'common') trackingGroup = 'infrastructure'
      if (expectedPrice === undefined) expectedPrice = found.value * data.quantity
    }

    if (data.modelId) {
      const [m] = await tx
        .select({
          m: assetModels,
          group: assetCategories.group,
        })
        .from(assetModels)
        .innerJoin(assetCategories, eq(assetCategories.id, assetModels.categoryId))
        .where(eq(assetModels.id, data.modelId))
      if (!m) throw new ValidationError('Mẫu chuẩn không tồn tại')
      if (!name) name = m.m.name
      if (!brand) brand = m.m.brand
      if (!model) model = m.m.model
      categoryId = m.m.categoryId
      trackingGroup = m.group
      if (expectedPrice === undefined) expectedPrice = m.m.defaultPrice * data.quantity
    } else if (categoryId) {
      const [c] = await tx.select().from(assetCategories).where(eq(assetCategories.id, categoryId))
      if (!c) throw new ValidationError('Loại tài sản không tồn tại')
      if (!data.trackingGroup) trackingGroup = c.group
    }

    if (!name) throw new ValidationError('Nhập tên món hàng')

    await tx.execute(sql`select pg_advisory_xact_lock(71002)`)
    const [created] = await tx
      .insert(purchases)
      .values({
        code: await nextCode(tx),
        facilityId,
        modelId: data.modelId ?? linkedAsset?.modelId ?? null,
        categoryId,
        name,
        brand,
        model,
        trackingGroup,
        quantity: data.quantity,
        expectedPrice: expectedPrice ?? 0,
        note: data.note,
        createdBy: ctx.userId,
      })
      .returning()

    if (linkedAsset) {
      await tx
        .update(assets)
        .set({ purchaseId: created.id, updatedAt: new Date() })
        .where(eq(assets.id, linkedAsset.id))
    }

    await addEvent(tx, { purchaseId: created.id, type: 'created', occurredOn: todayVN(), actorId: ctx.userId })
    if (data.contactIds.length)
      await setContactLinks(tx as unknown as DB, ctx, {
        entityType: 'asset_purchase',
        entityId: created.id,
        contactIds: data.contactIds,
        role: 'Nhà cung cấp',
      })
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'purchase',
      entityId: created.id,
      facilityId: facilityId ?? undefined,
      summary: `Tạo lô mua hàng ${created.code} — ${created.name} (SL ${created.quantity})`,
      after: created,
    })
    return { purchaseId: created.id }
  })
}

export async function setPurchaseContacts(
  db: DB,
  ctx: AccessContext,
  purchaseId: string,
  contactIds: string[],
): Promise<void> {
  await loadPurchase(db, ctx, purchaseId)
  await setContactLinks(db, ctx, {
    entityType: 'asset_purchase',
    entityId: purchaseId,
    contactIds,
    role: 'Nhà cung cấp',
  })
}

/** Sửa thông tin lô mua hàng (khi đã nhập kho vẫn cho sửa tên/giá dự kiến/nhà cung cấp; không cho đổi số lượng khi đã nhập kho). */
export async function updatePurchase(db: DB, ctx: AccessContext, purchaseId: string, input: unknown): Promise<void> {
  const data = parseInput(updatePurchaseSchema, input)
  await db.transaction(async (tx) => {
    const before = await loadPurchase(tx, ctx, purchaseId)
    if (before.state === 'received' && data.quantity !== before.quantity) {
      throw new ValidationError('Lô đã nhập kho, không đổi được số lượng')
    }
    await tx
      .update(purchases)
      .set({
        name: data.name,
        brand: data.brand,
        model: data.model,
        quantity: data.quantity,
        expectedPrice: data.expectedPrice,
        note: data.note,
        updatedAt: new Date(),
      })
      .where(eq(purchases.id, purchaseId))
    if (data.contactIds !== undefined)
      await setContactLinks(tx as unknown as DB, ctx, {
        entityType: 'asset_purchase',
        entityId: purchaseId,
        contactIds: data.contactIds,
        role: 'Nhà cung cấp',
      })
  })
}

/** Chi tiền cho lô mua hàng: một dòng chi trong Quỹ tiền mặt cùng một dòng lịch sử, trong một giao dịch. */
export async function spendOnPurchase(db: DB, ctx: AccessContext, input: unknown) {
  const data = parseInput(spendSchema, input)
  return db.transaction(async (tx) => {
    const purchase = await loadPurchase(tx, ctx, data.purchaseId)
    const cash = await recordAssetPurchaseCash(tx as unknown as DB, ctx, {
      purchaseId: purchase.id,
      facilityId: purchase.facilityId,
      purchaseKind: data.purchaseKind,
      amount: data.amount,
      occurredOn: data.occurredOn,
      note: data.note,
      assetLabel: labelOf(purchase),
    })
    await addEvent(tx, {
      purchaseId: purchase.id,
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
  const [ev] = await tx.select().from(purchaseEvents).where(eq(purchaseEvents.cashTransactionId, txId))
  if (!ev) throw new NotFoundError()
  return ev
}

export async function updatePurchaseSpend(db: DB, ctx: AccessContext, txId: string, input: unknown) {
  const data = parseInput(patchSpendSchema, input)
  return db.transaction(async (tx) => {
    const ev = await eventOfCash(tx, txId)
    const purchase = await loadPurchase(tx, ctx, ev.purchaseId)
    const cash = await updateAssetPurchaseCash(tx as unknown as DB, ctx, txId, data, labelOf(purchase))
    await tx
      .update(purchaseEvents)
      .set({ type: data.purchaseKind, amount: data.amount, occurredOn: data.occurredOn, note: data.note })
      .where(eq(purchaseEvents.id, ev.id))
    return cash
  })
}

export async function deletePurchaseSpend(db: DB, ctx: AccessContext, txId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const ev = await eventOfCash(tx, txId)
    await loadPurchase(tx, ctx, ev.purchaseId)
    await deleteAssetPurchaseCash(tx as unknown as DB, ctx, txId)
    await tx.delete(purchaseEvents).where(eq(purchaseEvents.id, ev.id))
  })
}

/**
 * Nhập kho lô mua hàng:
 * - Nhóm `stock`: cộng +quantity vào kho Vật tư (`stock_levels` + `stock_moves`).
 * - Nhóm `room_asset` / `infrastructure`: tự sinh `quantity` tài sản riêng gắn `purchaseId` (trừ trường hợp đã gắn 1 tài sản sẵn với quantity = 1).
 */
export async function receivePurchase(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(receiveSchema, input)
  await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(purchases).where(eq(purchases.id, data.purchaseId)).for('update')
    if (!locked) throw new NotFoundError()
    const targetFacilityId = locked.facilityId ?? data.facilityId
    if (!targetFacilityId) throw new ValidationError('Chọn cơ sở nhận hàng')
    assertCan(ctx, 'assets', targetFacilityId)
    if (locked.state !== 'ordered') throw new ValidationError('Lô hàng đã nhập kho')

    const receiver = data.receivedBy ?? ctx.userId
    let stockItemId: string | null = locked.stockItemId

    if (locked.trackingGroup === 'stock') {
      const [cat] = locked.categoryId
        ? await tx
            .select({ name: assetCategories.name })
            .from(assetCategories)
            .where(eq(assetCategories.id, locked.categoryId))
        : []
      const [mdl] = locked.modelId
        ? await tx.select({ unit: assetModels.unit }).from(assetModels).where(eq(assetModels.id, locked.modelId))
        : []
      const stockRes = await receiveStockFromPurchaseInTransaction(tx as unknown as DB, ctx, {
        facilityId: targetFacilityId,
        modelId: locked.modelId,
        categoryId: locked.categoryId,
        name: locked.name,
        category: cat?.name ?? '',
        unit: mdl?.unit ?? 'cái',
        quantity: locked.quantity,
        purchaseCode: locked.code,
      })
      stockItemId = stockRes.stockItemId
    } else {
      const existingLinked = await tx.select({ id: assets.id }).from(assets).where(eq(assets.purchaseId, locked.id))
      const toCreate = Math.max(0, locked.quantity - existingLinked.length)
      if (toCreate > 0) {
        const [cat] = locked.categoryId
          ? await tx
              .select({ name: assetCategories.name, codePrefix: assetCategories.codePrefix })
              .from(assetCategories)
              .where(eq(assetCategories.id, locked.categoryId))
          : []
        await createAssetsBatchInTransaction(tx as unknown as DB, ctx, {
          facilityId: targetFacilityId,
          quantity: toCreate,
          codePrefix: cat?.codePrefix || locked.code,
          name: locked.name,
          category: cat?.name ?? '',
          categoryId: locked.categoryId,
          modelId: locked.modelId,
          brand: locked.brand,
          model: locked.model,
          value: locked.quantity > 0 ? Math.round(locked.expectedPrice / locked.quantity) : 0,
          purchaseId: locked.id,
        })
      }
    }

    await tx
      .update(purchases)
      .set({
        facilityId: targetFacilityId,
        state: 'received',
        receivedOn: data.receivedOn,
        receivedBy: receiver,
        stockItemId,
        updatedAt: new Date(),
      })
      .where(eq(purchases.id, locked.id))

    await addEvent(tx, {
      purchaseId: locked.id,
      type: 'received',
      occurredOn: data.receivedOn,
      actorId: receiver,
      note: data.note,
    })
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'purchase',
      entityId: locked.id,
      facilityId: targetFacilityId,
      summary: `Nhập kho ${labelOf(locked)} (SL ${locked.quantity})`,
    })
  })
}

/** Chuyển lô đã nhập kho quay lại trạng thái Đã đặt (chỉ khi tài sản chưa xếp hoặc kho vật tư còn đủ tồn). */
export async function revertPurchaseReceive(db: DB, ctx: AccessContext, purchaseId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(purchases).where(eq(purchases.id, purchaseId)).for('update')
    if (!locked) throw new NotFoundError()
    assertCan(ctx, 'assets', locked.facilityId ?? undefined)
    if (locked.state !== 'received') throw new ValidationError('Lô hàng chưa ở trạng thái đã nhập kho')

    if (locked.trackingGroup === 'stock') {
      if (locked.stockItemId && locked.facilityId) {
        await revertStockFromPurchaseInTransaction(tx as unknown as DB, ctx, {
          stockItemId: locked.stockItemId,
          facilityId: locked.facilityId,
          quantity: locked.quantity,
          purchaseCode: locked.code,
        })
      }
    } else {
      const linked = await tx.select().from(assets).where(eq(assets.purchaseId, locked.id))
      if (linked.some((a) => a.locationKind !== 'unassigned')) {
        throw new ValidationError('Có tài sản trong lô đã được phân bổ, hãy chuyển về chưa xếp hoặc gỡ khỏi lô trước')
      }
      if (linked.length) {
        await tx.update(assets).set({ purchaseId: null }).where(eq(assets.purchaseId, locked.id))
        for (const a of linked) {
          await deleteAssetInTransaction(tx as unknown as DB, ctx, a.id)
        }
      }
    }

    await tx
      .update(purchases)
      .set({ state: 'ordered', receivedOn: null, receivedBy: null, stockItemId: null, updatedAt: new Date() })
      .where(eq(purchases.id, locked.id))
    await tx
      .delete(purchaseEvents)
      .where(and(eq(purchaseEvents.purchaseId, locked.id), inArray(purchaseEvents.type, ['received', 'allocated'])))
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'purchase',
      entityId: locked.id,
      facilityId: locked.facilityId ?? undefined,
      summary: `Chuyển lô ${labelOf(locked)} về trạng thái Đã đặt`,
    })
  })
}

/** Phân bổ một phần hoặc toàn bộ các tài sản chưa xếp trong lô sang Phòng / Kho / Khu chung. */
export async function allocatePurchaseAssets(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(allocateAssetsSchema, input)
  await db.transaction(async (tx) => {
    const purchase = await loadPurchase(tx, ctx, data.purchaseId)
    if (purchase.state !== 'received') throw new ValidationError('Cần nhập kho trước khi phân bổ')
    if (purchase.trackingGroup === 'stock') throw new ValidationError('Lô vật tư đã nhập thẳng vào kho Vật tư')

    const conds = [eq(assets.purchaseId, purchase.id), eq(assets.locationKind, 'unassigned')]
    if (data.assetIds?.length) conds.push(inArray(assets.id, data.assetIds))
    const targetAssets = await tx
      .select({ id: assets.id })
      .from(assets)
      .where(and(...conds))
    if (!targetAssets.length) throw new ValidationError('Không còn tài sản chưa xếp để phân bổ')
    const ids = targetAssets.map((a) => a.id)

    await moveAssetsInTransaction(tx as unknown as DB, ctx, ids, data.to, data.note || `Phân bổ từ lô ${purchase.code}`)
    if (data.locationNote) {
      await tx
        .update(assets)
        .set({ locationNote: data.locationNote, updatedAt: new Date() })
        .where(inArray(assets.id, ids))
    }
    await addEvent(tx, {
      purchaseId: purchase.id,
      type: 'allocated',
      occurredOn: todayVN(),
      actorId: ctx.userId,
      note: data.note || `Phân bổ ${ids.length} món`,
    })
  })
}

export async function listPurchases(db: DB, ctx: AccessContext, filter: unknown = {}): Promise<PurchaseItem[]> {
  assertCanView(ctx, 'assets')
  const f = parseInput(purchaseFilterSchema, filter)
  const scope = facilityScope(ctx)
  const conds: (SQL | undefined)[] = []
  if (scope !== 'all') {
    conds.push(
      scope.length
        ? or(isNull(purchases.facilityId), inArray(purchases.facilityId, scope))
        : isNull(purchases.facilityId),
    )
  }
  if (f.facilityId) conds.push(eq(purchases.facilityId, f.facilityId))
  if (f.group) conds.push(eq(purchases.trackingGroup, f.group))
  if (f.q) {
    const pat = `%${f.q.replace(/[%_\\]/g, '\\$&')}%`
    conds.push(
      or(
        ilike(purchases.name, pat),
        ilike(purchases.code, pat),
        ilike(purchases.brand, pat),
        ilike(purchases.model, pat),
      ),
    )
  }

  const rows = await db
    .select({
      p: purchases,
      categoryName: assetCategories.name,
      unit: assetModels.unit,
    })
    .from(purchases)
    .leftJoin(assetCategories, eq(assetCategories.id, purchases.categoryId))
    .leftJoin(assetModels, eq(assetModels.id, purchases.modelId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(purchases.createdAt))

  const ids = rows.map((r) => r.p.id)
  const [events, linkedAssets, contacts] = await Promise.all([
    ids.length
      ? db
          .select()
          .from(purchaseEvents)
          .where(and(inArray(purchaseEvents.purchaseId, ids), inArray(purchaseEvents.type, ['deposit', 'payment'])))
      : Promise.resolve([]),
    ids.length
      ? db
          .select({ purchaseId: assets.purchaseId, locationKind: assets.locationKind })
          .from(assets)
          .where(inArray(assets.purchaseId, ids))
      : Promise.resolve([]),
    listContactLinks(db, 'asset_purchase', ids),
  ])

  const items = rows.map(({ p, categoryName, unit }): PurchaseItem => {
    const pays = events
      .filter((e) => e.purchaseId === p.id)
      .map((e) => ({ purchaseKind: e.type as 'deposit' | 'payment', amount: e.amount ?? 0 }))
    const batchAssets = linkedAssets.filter((a) => a.purchaseId === p.id)
    const assetCount = batchAssets.length
    const allocatedCount = batchAssets.filter((a) => a.locationKind !== 'unassigned').length
    return {
      id: p.id,
      code: p.code,
      facilityId: p.facilityId,
      modelId: p.modelId,
      categoryId: p.categoryId,
      categoryName: categoryName ?? '',
      name: p.name,
      brand: p.brand,
      model: p.model,
      unit: unit ?? 'cái',
      trackingGroup: p.trackingGroup,
      quantity: p.quantity,
      expectedPrice: p.expectedPrice,
      state: p.state,
      status: purchaseStatus(p.state, p.trackingGroup, assetCount, allocatedCount),
      receivedOn: p.receivedOn,
      stockItemId: p.stockItemId,
      assetCount,
      allocatedCount,
      summary: summarizePurchase(p.expectedPrice, pays),
      contacts: contacts.get(p.id) ?? [],
    }
  })

  return f.status ? items.filter((i) => i.status === f.status) : items
}

export async function getPurchaseDetail(db: DB, ctx: AccessContext, purchaseId: string): Promise<PurchaseDetailData> {
  const p = await loadPurchase(db, ctx, purchaseId, true)
  const item = (await listPurchases(db, ctx, p.facilityId ? { facilityId: p.facilityId } : {})).find(
    (i) => i.id === purchaseId,
  )
  if (!item) throw new NotFoundError()
  const [evs, batchAssets, facAssets] = await Promise.all([
    db
      .select()
      .from(purchaseEvents)
      .where(eq(purchaseEvents.purchaseId, purchaseId))
      .orderBy(desc(purchaseEvents.occurredOn), desc(purchaseEvents.createdAt)),
    listAssetsByPurchase(db, ctx, purchaseId),
    p.trackingGroup !== 'stock' && can(ctx, 'assets', p.facilityId ?? undefined)
      ? listAssets(db, ctx, p.facilityId ? { facilityId: p.facilityId } : {})
      : Promise.resolve([]),
  ])
  const names = await userNamesByIds(db, ctx, [...new Set(evs.map((e) => e.actorId))])
  return {
    item,
    assets: batchAssets,
    unlinkedAssets: facAssets.filter((a) => !a.purchaseId).map((a) => ({ id: a.id, code: a.code, name: a.name })),
    note: p.note,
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

/** Truy xuất ngược từ một tài sản cụ thể về thông tin lô mua hàng của nó. */
export async function getPurchaseForAsset(
  db: DB,
  ctx: AccessContext,
  assetId: string,
): Promise<PurchaseDetailData | null> {
  assertCanView(ctx, 'assets')
  const [a] = await db.select({ purchaseId: assets.purchaseId }).from(assets).where(eq(assets.id, assetId))
  if (!a?.purchaseId) return null
  return getPurchaseDetail(db, ctx, a.purchaseId)
}

/** Xoá lô mua nhầm: chặn nếu còn khoản chi hoặc đã nhập kho. */
export async function deletePurchase(db: DB, ctx: AccessContext, purchaseId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const p = await loadPurchase(tx, ctx, purchaseId)
    assertCanDelete(ctx, 'assets', p.facilityId ?? undefined)
    if (p.state === 'received') throw new ValidationError('Lô hàng đã nhập kho, không xoá được')
    const [spent] = await tx
      .select({ id: purchaseEvents.id })
      .from(purchaseEvents)
      .where(and(eq(purchaseEvents.purchaseId, purchaseId), inArray(purchaseEvents.type, ['deposit', 'payment'])))
      .limit(1)
    if (spent) throw new ValidationError('Lô hàng còn khoản chi, hãy xoá các khoản chi trước')
    await tx.update(assets).set({ purchaseId: null }).where(eq(assets.purchaseId, purchaseId))
    await setContactLinks(tx as unknown as DB, ctx, {
      entityType: 'asset_purchase',
      entityId: purchaseId,
      contactIds: [],
    })
    await tx.delete(purchases).where(eq(purchases.id, purchaseId))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'purchase',
      entityId: purchaseId,
      facilityId: p.facilityId ?? undefined,
      summary: `Xoá lô mua hàng ${p.code} — ${p.name}`,
      before: p,
    })
  })
}

registerContactEntityResolver('asset_purchase', async (db, ids, ctx) => {
  const rows = await db
    .select({ id: purchases.id, code: purchases.code, name: purchases.name, facilityId: purchases.facilityId })
    .from(purchases)
    .where(inArray(purchases.id, ids))
  return new Map(
    rows
      .filter((r) => canView(ctx, 'assets', r.facilityId ?? undefined))
      .map((r) => [r.id, { title: r.name, sub: r.code, href: `/purchasing?open=${r.id}` }]),
  )
})
