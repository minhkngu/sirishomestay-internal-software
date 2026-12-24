import { and, desc, eq, ilike, inArray, isNull, like, ne, or, sql, type SQL } from 'drizzle-orm'
import { assetCategories, assetModels, assetMoves, assets, facilities, purchaseEvents, purchases } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanView,
  can,
  canView,
  facilityScope,
  assertCanOnRecord,
  assertCanDeleteOnRecord,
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
import {
  deleteAssetPurchaseCash,
  listPurchaseAdvances,
  recordAssetPurchaseCash,
  updateAssetPurchaseCash,
} from '@/modules/short-term'
import { userNamesByIds } from '@/modules/users'
import {
  PURCHASE_EVENT_LABELS,
  PURCHASE_STATUS_LABELS,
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

export type PurchaseLocationSummary = {
  kind: string
  id: string
  facilityId: string
  count: number
}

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
  locations: PurchaseLocationSummary[]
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
  /** Nhân viên đã trả trước khoản này; null nếu không phải khoản ứng. */
  advance: { name: string; reimbursed: boolean } | null
}

export type PurchaseDetailData = {
  item: PurchaseItem
  assets: Asset[]
  events: PurchaseEventItem[]
  note: string
  /** null: không có quyền Liên hệ. */
  contactOptions: { id: string; name: string; phone: string; group: string }[] | null
}

const labelOf = (p: { code: string; name: string }) => `${p.code} · ${p.name}`

async function loadPurchase(tx: Pick<DB, 'select'>, ctx: AccessContext, purchaseId: string, view = false) {
  const [row] = await tx.select().from(purchases).where(eq(purchases.id, purchaseId))
  if (!row) throw new NotFoundError()
  // Lô không thuộc cơ sở nào (Chung): xem như trước, nhưng chỉ người có phạm vi tất cả cơ sở mới sửa được.
  if (view) assertCanView(ctx, 'purchasing', row.facilityId ?? undefined)
  else assertCanOnRecord(ctx, 'purchasing', row.facilityId, 'all_facilities')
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
  assertCanOnRecord(ctx, 'purchasing', data.facilityId ?? null, 'all_facilities')
  return db.transaction(async (tx) => {
    let facilityId = data.facilityId ?? null
    if (facilityId) {
      await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, facilityId)).for('update')
    }
    let name = data.name?.trim() ?? ''
    let brand = data.brand
    let model = data.model
    let categoryId = data.categoryId ?? null
    let trackingGroup: AssetGroup = data.trackingGroup ?? 'asset'
    let expectedPrice = data.expectedPrice

    let linkedAsset: Asset | undefined
    if (data.assetId) {
      const [found] = await tx.select().from(assets).where(eq(assets.id, data.assetId))
      if (!found) throw new NotFoundError()
      assertCan(ctx, 'purchasing', found.facilityId)
      if (facilityId && found.facilityId !== facilityId) throw new ValidationError('Tài sản không thuộc cơ sở đã chọn')
      if (!facilityId) facilityId = found.facilityId
      if (found.purchaseId) throw new ValidationError('Tài sản này đã gắn lô mua hàng')
      linkedAsset = found
      if (!name) name = found.name
      if (!brand) brand = found.brand
      if (!model) model = found.model
      if (!categoryId) categoryId = found.categoryId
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

/** Sửa thông tin lô mua hàng (khi đã nhập kho vẫn cho sửa giá dự kiến/ghi chú/nhà cung cấp; không cho đổi sản phẩm hoặc số lượng khi đã nhập kho). */
export async function updatePurchase(db: DB, ctx: AccessContext, purchaseId: string, input: unknown): Promise<void> {
  const data = parseInput(updatePurchaseSchema, input)
  await db.transaction(async (tx) => {
    const before = await loadPurchase(tx, ctx, purchaseId)
    if (before.state === 'received' && data.quantity !== before.quantity) {
      throw new ValidationError('Lô đã nhận hàng, không đổi được số lượng')
    }
    if (before.state === 'received' && data.modelId && data.modelId !== before.modelId) {
      throw new ValidationError('Lô đã nhận hàng, không đổi được sản phẩm')
    }

    let nextModel = {
      modelId: before.modelId,
      categoryId: before.categoryId,
      trackingGroup: before.trackingGroup,
      name: data.name ?? before.name,
      brand: data.brand ?? before.brand,
      model: data.model ?? before.model,
    }
    if (data.modelId && data.modelId !== before.modelId) {
      const [m] = await tx
        .select({ m: assetModels, group: assetCategories.group })
        .from(assetModels)
        .innerJoin(assetCategories, eq(assetCategories.id, assetModels.categoryId))
        .where(eq(assetModels.id, data.modelId))
      if (!m) throw new ValidationError('Sản phẩm không tồn tại trong Danh mục')
      nextModel = {
        modelId: m.m.id,
        categoryId: m.m.categoryId,
        trackingGroup: m.group,
        name: m.m.name,
        brand: m.m.brand,
        model: m.m.model,
      }
    }

    await tx
      .update(purchases)
      .set({
        ...nextModel,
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

/**
 * Chi tiền cho lô mua hàng: một dòng ở Quỹ tiền mặt (trừ quỹ, hoặc khoản nhân viên ứng) cùng một dòng lịch sử,
 * trong một giao dịch.
 */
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
      advancedByUserId: data.advancedByUserId,
      advancedByEmployeeId: data.advancedByEmployeeId,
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

/**
 * Ghi nhận thanh toán / đặt cọc không qua Quỹ tiền mặt tại toà. Chỉ Đề nghị chi gọi, khi chi phiếu đã duyệt
 * (không có action riêng ở Mua hàng).
 */
export async function recordPurchasePayment(db: DB, ctx: AccessContext, input: unknown) {
  const data = parseInput(spendSchema, input)
  return db.transaction(async (tx) => {
    const purchase = await loadPurchase(tx, ctx, data.purchaseId)
    const note = data.note.trim() || 'Thanh toán ngoài quỹ tiền mặt'
    await addEvent(tx, {
      purchaseId: purchase.id,
      type: data.purchaseKind,
      occurredOn: data.occurredOn,
      actorId: ctx.userId,
      amount: data.amount,
      note,
    })
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'purchase',
      entityId: purchase.id,
      facilityId: purchase.facilityId ?? undefined,
      summary: `Ghi nhận ${data.purchaseKind === 'deposit' ? 'đặt cọc' : 'thanh toán'} ${data.amount} đ cho ${purchase.code} (ngoài quỹ tiền mặt)`,
      after: { type: data.purchaseKind, amount: data.amount, occurredOn: data.occurredOn, note },
    })
    return { id: purchase.id }
  })
}

/**
 * Gỡ khoản đặt cọc hoặc thanh toán ngoài quỹ do phiếu thanh toán ghi (ghi chú bắt đầu bằng mã phiếu).
 * Không còn khoản khớp (đã xoá tay) thì bỏ qua. Trả về true nếu đã gỡ.
 */
export async function removePurchasePayment(
  tx: DB,
  ctx: AccessContext,
  input: { purchaseId: string; purchaseKind: 'deposit' | 'payment'; amount: number; code: string },
): Promise<boolean> {
  const purchase = await loadPurchase(tx, ctx, input.purchaseId)
  const [exact] = await tx
    .select()
    .from(purchaseEvents)
    .where(
      and(
        eq(purchaseEvents.purchaseId, input.purchaseId),
        eq(purchaseEvents.type, input.purchaseKind),
        eq(purchaseEvents.amount, input.amount),
        isNull(purchaseEvents.cashTransactionId),
        or(like(purchaseEvents.note, `${input.code} · %`), eq(purchaseEvents.note, input.code)),
      ),
    )
    .limit(1)
  if (!exact) return false
  await tx.delete(purchaseEvents).where(eq(purchaseEvents.id, exact.id))
  await recordAudit(tx, ctx, {
    action: 'update',
    entity: 'purchase',
    entityId: purchase.id,
    facilityId: purchase.facilityId ?? undefined,
    summary: `Gỡ ${input.purchaseKind === 'deposit' ? 'đặt cọc' : 'thanh toán'} ${input.amount} đ của ${purchase.code} do xoá phiếu thanh toán ${input.code}`,
    before: exact,
  })
  return true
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
    // Nhận hàng sinh tài sản hoặc cộng kho vật tư nên cần cả quyền Sửa tài sản.
    assertCan(ctx, 'purchasing', targetFacilityId)
    assertCan(ctx, 'assets', targetFacilityId)
    if (locked.state !== 'ordered') throw new ValidationError('Lô hàng đã nhận')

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
        location: data.to,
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
        const createdAssets = await createAssetsBatchInTransaction(tx as unknown as DB, ctx, {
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
        if (data.to && createdAssets.length > 0) {
          const ids = createdAssets.map((a) => a.id)
          await moveAssetsInTransaction(
            tx as unknown as DB,
            ctx,
            ids,
            data.to,
            data.note || `Nhận hàng lô ${locked.code}`,
          )
          if (data.locationNote) {
            await tx
              .update(assets)
              .set({ locationNote: data.locationNote, updatedAt: new Date() })
              .where(inArray(assets.id, ids))
          }
          await addEvent(tx, {
            purchaseId: locked.id,
            type: 'allocated',
            occurredOn: data.receivedOn,
            actorId: receiver,
            note: data.note || `Xếp ${ids.length} món`,
          })
        }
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
      summary: `Hàng đã về ${labelOf(locked)} (SL ${locked.quantity})`,
    })
  })
}

/** Chuyển lô đã nhập kho quay lại trạng thái Đã đặt (chỉ khi tài sản chưa xếp hoặc kho vật tư còn đủ tồn). */
export async function revertPurchaseReceive(db: DB, ctx: AccessContext, purchaseId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(purchases).where(eq(purchases.id, purchaseId)).for('update')
    if (!locked) throw new NotFoundError()
    assertCanOnRecord(ctx, 'purchasing', locked.facilityId, 'all_facilities')
    assertCanOnRecord(ctx, 'assets', locked.facilityId, 'all_facilities')
    if (locked.state !== 'received') throw new ValidationError('Lô hàng chưa ở trạng thái đã nhận')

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
        throw new ValidationError('Có tài sản trong lô đã được phân bổ, hãy mở chi tiết lô và bấm Hoàn phân bổ trước')
      }
      if (linked.length) {
        await tx.update(assets).set({ purchaseId: null }).where(eq(assets.purchaseId, locked.id))
        // Lịch sử xếp/hoàn phân bổ của chính lô này mất ý nghĩa khi huỷ nhận hàng, nếu giữ thì chặn xoá tài sản.
        await tx.delete(assetMoves).where(
          inArray(
            assetMoves.assetId,
            linked.map((a) => a.id),
          ),
        )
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

/** Hoàn phân bổ: đưa mọi tài sản đã xếp của lô về lại 'chưa xếp' của cơ sở hiện tại, để sửa lô hoặc phân bổ lại. */
export async function unallocatePurchaseAssets(db: DB, ctx: AccessContext, purchaseId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const purchase = await loadPurchase(tx, ctx, purchaseId)
    if (purchase.state !== 'received') throw new ValidationError('Lô chưa nhận hàng nên chưa có gì để hoàn phân bổ')
    if (purchase.trackingGroup === 'stock') throw new ValidationError('Lô vật tư đã nhập thẳng vào kho Vật tư')

    const placed = await tx
      .select({ id: assets.id, facilityId: assets.facilityId })
      .from(assets)
      .where(and(eq(assets.purchaseId, purchase.id), ne(assets.locationKind, 'unassigned')))
    if (!placed.length) throw new ValidationError('Lô không có tài sản nào đã phân bổ')

    // Mỗi tài sản về 'chưa xếp' của cơ sở nó đang ở.
    const byFacility = new Map<string, string[]>()
    for (const a of placed) byFacility.set(a.facilityId, [...(byFacility.get(a.facilityId) ?? []), a.id])
    for (const [facilityId, ids] of byFacility)
      await moveAssetsInTransaction(
        tx as unknown as DB,
        ctx,
        ids,
        { kind: 'unassigned', id: facilityId },
        `Hoàn phân bổ lô ${purchase.code}`,
      )
    await tx
      .delete(purchaseEvents)
      .where(and(eq(purchaseEvents.purchaseId, purchase.id), eq(purchaseEvents.type, 'allocated')))
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'purchase',
      entityId: purchase.id,
      facilityId: purchase.facilityId ?? undefined,
      summary: `Hoàn phân bổ ${placed.length} món của lô ${labelOf(purchase)}`,
    })
  })
}

/** Phân bổ một phần hoặc toàn bộ các tài sản chưa xếp trong lô sang Phòng / Kho / Khu chung. */
export async function allocatePurchaseAssets(db: DB, ctx: AccessContext, input: unknown): Promise<void> {
  const data = parseInput(allocateAssetsSchema, input)
  await db.transaction(async (tx) => {
    const purchase = await loadPurchase(tx, ctx, data.purchaseId)
    if (purchase.state !== 'received') throw new ValidationError('Cần xác nhận hàng về trước khi phân bổ')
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

/** `inRequest`: các món đã nằm trong phiếu chi người gọi được xem, không xét quyền Mua hàng. */
export async function listPurchases(
  db: DB,
  ctx: AccessContext,
  filter: unknown = {},
  inRequest?: string[],
): Promise<PurchaseItem[]> {
  if (!inRequest) assertCanView(ctx, 'purchasing')
  const f = parseInput(purchaseFilterSchema, filter)
  const scope = inRequest ? 'all' : facilityScope(ctx)
  const conds: (SQL | undefined)[] = inRequest ? [inArray(purchases.id, inRequest)] : []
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
      modelName: assetModels.name,
      modelBrand: assetModels.brand,
      modelModel: assetModels.model,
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
          .select({
            purchaseId: assets.purchaseId,
            locationKind: assets.locationKind,
            locationId: assets.locationId,
            facilityId: assets.facilityId,
          })
          .from(assets)
          .where(inArray(assets.purchaseId, ids))
      : Promise.resolve([]),
    listContactLinks(db, 'asset_purchase', ids),
  ])

  const items = rows.map(({ p, categoryName, unit, modelName, modelBrand, modelModel }): PurchaseItem => {
    const pays = events
      .filter((e) => e.purchaseId === p.id)
      .map((e) => ({ purchaseKind: e.type as 'deposit' | 'payment', amount: e.amount ?? 0 }))
    const batchAssets = linkedAssets.filter((a) => a.purchaseId === p.id)
    const assetCount = batchAssets.length
    const allocatedCount = batchAssets.filter((a) => a.locationKind !== 'unassigned').length
    const locMap = new Map<string, PurchaseLocationSummary>()
    for (const a of batchAssets) {
      const k = `${a.locationKind}:${a.locationId}:${a.facilityId}`
      const cur = locMap.get(k)
      if (cur) cur.count++
      else locMap.set(k, { kind: a.locationKind, id: a.locationId, facilityId: a.facilityId, count: 1 })
    }
    return {
      id: p.id,
      code: p.code,
      facilityId: p.facilityId,
      modelId: p.modelId,
      categoryId: p.categoryId,
      categoryName: categoryName ?? '',
      name: modelName ?? p.name,
      brand: modelBrand ?? p.brand,
      model: modelModel ?? p.model,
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
      locations: [...locMap.values()],
      summary: summarizePurchase(p.expectedPrice, pays),
      contacts: contacts.get(p.id) ?? [],
    }
  })

  return f.status ? items.filter((i) => i.status === f.status) : items
}

/** Số còn phải trả của một lô. Không lọc theo người xem: dùng để chặn chi lặp từ phiếu thanh toán. */
export async function getPurchaseOwed(db: DB, purchaseId: string) {
  const [purchase] = await db
    .select({ expectedPrice: purchases.expectedPrice })
    .from(purchases)
    .where(eq(purchases.id, purchaseId))
  if (!purchase) return null
  const events = await db.select().from(purchaseEvents).where(eq(purchaseEvents.purchaseId, purchaseId))
  const pays = events.flatMap((e) =>
    (e.type === 'deposit' || e.type === 'payment') && e.amount != null
      ? [{ purchaseKind: e.type, amount: e.amount }]
      : [],
  )
  return { expectedPrice: purchase.expectedPrice, remaining: summarizePurchase(purchase.expectedPrice, pays).remaining }
}

export async function getPurchaseDetail(db: DB, ctx: AccessContext, purchaseId: string): Promise<PurchaseDetailData> {
  const p = await loadPurchase(db, ctx, purchaseId, true)
  const item = (await listPurchases(db, ctx, p.facilityId ? { facilityId: p.facilityId } : {})).find(
    (i) => i.id === purchaseId,
  )
  if (!item) throw new NotFoundError()
  const [evs, batchAssets, advances] = await Promise.all([
    db
      .select()
      .from(purchaseEvents)
      .where(eq(purchaseEvents.purchaseId, purchaseId))
      .orderBy(desc(purchaseEvents.occurredOn), desc(purchaseEvents.createdAt)),
    listAssetsByPurchase(db, ctx, purchaseId),
    listPurchaseAdvances(db, ctx, purchaseId),
  ])
  const advanceOf = new Map(advances.map((a) => [a.cashTransactionId, { name: a.name, reimbursed: a.reimbursed }]))
  const names = await userNamesByIds(db, ctx, [...new Set(evs.map((e) => e.actorId))])
  return {
    item,
    assets: batchAssets,
    note: p.note,
    contactOptions: can(ctx, 'contacts')
      ? (await listContacts(db, ctx, {}))
          .slice()
          .sort((a, b) => Number(b.group === 'supplier') - Number(a.group === 'supplier'))
          .map((c) => ({ id: c.id, name: c.name, phone: c.phone, group: c.group }))
      : null,
    events: evs.map((e) => ({
      id: e.id,
      type: e.type,
      occurredOn: e.occurredOn,
      amount: e.amount,
      cashTransactionId: e.cashTransactionId,
      actorName: names.get(e.actorId) ?? '—',
      note: e.note,
      advance: (e.cashTransactionId && advanceOf.get(e.cashTransactionId)) || null,
    })),
  }
}

/** Truy xuất ngược từ một tài sản cụ thể về thông tin lô mua hàng của nó. */
export async function getPurchaseForAsset(
  db: DB,
  ctx: AccessContext,
  assetId: string,
): Promise<PurchaseDetailData | null> {
  assertCanView(ctx, 'purchasing')
  const [a] = await db.select({ purchaseId: assets.purchaseId }).from(assets).where(eq(assets.id, assetId))
  if (!a?.purchaseId) return null
  return getPurchaseDetail(db, ctx, a.purchaseId)
}

export type PurchaseHoverInfo = {
  id: string
  code: string
  name: string
  statusLabel: string
  quantity: number
  unit: string
  expectedPrice: number
  spent: number
  receivedOn: string | null
  suppliers: string[]
  events: { id: string; typeLabel: string; occurredOn: string; amount: number | null; note: string }[]
}

/** Tóm tắt + lịch sử lô mua hàng để hiển thị popup khi rê chuột trên danh sách tài sản. */
export async function listPurchaseHoverMap(
  db: DB,
  ctx: AccessContext,
  purchaseIds: string[],
): Promise<Record<string, PurchaseHoverInfo>> {
  assertCanView(ctx, 'purchasing')
  const uniqueIds = [...new Set(purchaseIds.filter(Boolean))]
  if (uniqueIds.length === 0) return {}

  const scope = facilityScope(ctx)
  const conds: (SQL | undefined)[] = [inArray(purchases.id, uniqueIds)]
  if (scope !== 'all') {
    conds.push(
      scope.length
        ? or(isNull(purchases.facilityId), inArray(purchases.facilityId, scope))
        : isNull(purchases.facilityId),
    )
  }

  const rows = await db
    .select({ p: purchases, unit: assetModels.unit })
    .from(purchases)
    .leftJoin(assetModels, eq(assetModels.id, purchases.modelId))
    .where(and(...conds))
  const ids = rows.map((r) => r.p.id)
  if (ids.length === 0) return {}

  const [events, linkedAssets, contacts] = await Promise.all([
    db
      .select()
      .from(purchaseEvents)
      .where(inArray(purchaseEvents.purchaseId, ids))
      .orderBy(desc(purchaseEvents.occurredOn), desc(purchaseEvents.createdAt)),
    db
      .select({ purchaseId: assets.purchaseId, locationKind: assets.locationKind })
      .from(assets)
      .where(inArray(assets.purchaseId, ids)),
    listContactLinks(db, 'asset_purchase', ids),
  ])

  const result: Record<string, PurchaseHoverInfo> = {}
  for (const { p, unit } of rows) {
    const evs = events.filter((e) => e.purchaseId === p.id)
    const pays = evs
      .filter((e) => e.type === 'deposit' || e.type === 'payment')
      .map((e) => ({ purchaseKind: e.type as 'deposit' | 'payment', amount: e.amount ?? 0 }))
    const batchAssets = linkedAssets.filter((a) => a.purchaseId === p.id)
    const status = purchaseStatus(
      p.state,
      p.trackingGroup,
      batchAssets.length,
      batchAssets.filter((a) => a.locationKind !== 'unassigned').length,
    )
    const summary = summarizePurchase(p.expectedPrice, pays)
    result[p.id] = {
      id: p.id,
      code: p.code,
      name: p.name,
      statusLabel: PURCHASE_STATUS_LABELS[status],
      quantity: p.quantity,
      unit: unit ?? 'cái',
      expectedPrice: p.expectedPrice,
      spent: summary.spent,
      receivedOn: p.receivedOn,
      suppliers: (contacts.get(p.id) ?? []).map((c) => c.name),
      events: evs.map((e) => ({
        id: e.id,
        typeLabel: PURCHASE_EVENT_LABELS[e.type],
        occurredOn: e.occurredOn,
        amount: e.amount,
        note: e.note,
      })),
    }
  }
  return result
}

/** Xoá lô mua nhầm: chặn nếu còn khoản chi hoặc đã nhập kho. */
export async function deletePurchase(db: DB, ctx: AccessContext, purchaseId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const p = await loadPurchase(tx, ctx, purchaseId)
    assertCanDeleteOnRecord(ctx, 'purchasing', p.facilityId, 'all_facilities')
    if (p.state === 'received') throw new ValidationError('Lô hàng đã nhận, không xoá được')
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
      .filter((r) => canView(ctx, 'purchasing', r.facilityId ?? undefined))
      .map((r) => [r.id, { title: r.name, sub: r.code, href: `/purchasing?open=${r.id}` }]),
  )
})
