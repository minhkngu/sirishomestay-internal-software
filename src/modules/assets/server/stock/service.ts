import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { assetCategories, assetModels, facilities, rooms, stockItems, stockLevels, stockMoves } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanDelete, facilityScope, type AccessContext, assertCanView } from '@/domain/access'
import { NotFoundError, ValidationError } from '@/domain/errors'
import { recordAudit } from '@/modules/platform'
import type { Location } from '../assets/service'
import { ensureCategoryByName } from '../categories/service'

const itemInput = z.object({
  facilityId: z.string().uuid(),
  name: z.string().trim().min(1),
  unit: z.string().trim().min(1),
  category: z.string().trim().default(''),
  categoryId: z.string().uuid().nullable().optional(),
  categoryName: z.string().trim().optional(),
  modelId: z.string().uuid().nullable().optional(),
  initialQuantity: z.number().int().min(0).default(0),
  location: z.object({ kind: z.enum(['warehouse', 'common', 'room']), id: z.string().uuid() }).optional(),
})
async function assertLocationInFacility(tx: Pick<DB, 'select'>, facilityId: string, loc: Location) {
  if (!['room', 'common', 'warehouse'].includes(loc.kind)) throw new ValidationError('Vị trí không hợp lệ')
  const [found] =
    loc.kind === 'room'
      ? await tx
          .select({ id: rooms.id })
          .from(rooms)
          .where(and(eq(rooms.id, loc.id), eq(rooms.facilityId, facilityId)))
      : await tx
          .select({ id: facilities.id })
          .from(facilities)
          .where(and(eq(facilities.id, loc.id), eq(facilities.id, facilityId)))
  if (!found) throw new NotFoundError()
}

/** Cơ sở của một vị trí (phòng → cơ sở của phòng; kho/khu chung → chính cơ sở đó). */
async function locationFacilityId(tx: Pick<DB, 'select'>, loc: Location): Promise<string> {
  if (!['room', 'common', 'warehouse'].includes(loc.kind)) throw new ValidationError('Vị trí không hợp lệ')
  const [found] =
    loc.kind === 'room'
      ? await tx.select({ id: rooms.facilityId }).from(rooms).where(eq(rooms.id, loc.id))
      : await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, loc.id))
  if (!found) throw new NotFoundError()
  return found.id
}

/** Chuyển vật tư sang vị trí thuộc cơ sở khác: trừ tồn ở cơ sở đi, cộng vào vật tư cùng loại ở cơ sở đến (chưa có thì tạo). */
async function moveStockAcrossFacilities(
  tx: DB,
  ctx: AccessContext,
  item: typeof stockItems.$inferSelect,
  destFacilityId: string,
  from: Location,
  to: Location,
  quantity: number,
  reason: string,
) {
  assertCan(ctx, 'assets', destFacilityId)
  await assertLocationInFacility(tx, item.facilityId, from)
  // Cùng khoá với nhập kho từ lô mua để không tạo trùng vật tư ở cơ sở đến
  await tx.execute(sql`select pg_advisory_xact_lock(71003)`)

  const rows = await tx
    .update(stockLevels)
    .set({ quantity: sql`${stockLevels.quantity} - ${quantity}`, updatedAt: new Date() })
    .where(
      and(
        eq(stockLevels.itemId, item.id),
        eq(stockLevels.locationKind, from.kind),
        eq(stockLevels.locationId, from.id),
        gte(stockLevels.quantity, quantity),
      ),
    )
    .returning()
  if (!rows.length) throw new ValidationError('Không đủ số lượng tại vị trí nguồn')

  let [destItem] = item.modelId
    ? await tx
        .select()
        .from(stockItems)
        .where(and(eq(stockItems.facilityId, destFacilityId), eq(stockItems.modelId, item.modelId)))
    : await tx
        .select()
        .from(stockItems)
        .where(and(eq(stockItems.facilityId, destFacilityId), eq(stockItems.name, item.name)))
  if (!destItem) {
    ;[destItem] = await tx
      .insert(stockItems)
      .values({
        facilityId: destFacilityId,
        name: item.name,
        unit: item.unit,
        category: item.category,
        categoryId: item.categoryId,
        modelId: item.modelId,
      })
      .returning()
  }
  await tx
    .insert(stockLevels)
    .values({ itemId: destItem.id, locationKind: to.kind, locationId: to.id, quantity })
    .onConflictDoUpdate({
      target: [stockLevels.itemId, stockLevels.locationKind, stockLevels.locationId],
      set: { quantity: sql`${stockLevels.quantity} + ${quantity}`, updatedAt: new Date() },
    })

  const facilityRows = await tx
    .select({ id: facilities.id, name: facilities.name })
    .from(facilities)
    .where(inArray(facilities.id, [item.facilityId, destFacilityId]))
  const nameOf = (id: string) => facilityRows.find((f) => f.id === id)?.name ?? ''
  const note = reason.trim()
  const [outMove] = await tx
    .insert(stockMoves)
    .values({
      itemId: item.id,
      fromKind: from.kind,
      fromId: from.id,
      toKind: to.kind,
      toId: to.id,
      quantity,
      reason: `Chuyển sang ${nameOf(destFacilityId)}${note ? `: ${note}` : ''}`,
      movedBy: ctx.userId,
    })
    .returning()
  const [inMove] = await tx
    .insert(stockMoves)
    .values({
      itemId: destItem.id,
      fromKind: from.kind,
      fromId: from.id,
      toKind: to.kind,
      toId: to.id,
      quantity,
      reason: `Nhận từ ${nameOf(item.facilityId)}${note ? `: ${note}` : ''}`,
      movedBy: ctx.userId,
    })
    .returning()
  await recordAudit(tx, ctx, {
    action: 'create',
    entity: 'stock_move',
    entityId: outMove.id,
    facilityId: item.facilityId,
    summary: `Chuyển vật tư ${item.name} sang ${nameOf(destFacilityId)}`,
    after: outMove,
  })
  await recordAudit(tx, ctx, {
    action: 'create',
    entity: 'stock_move',
    entityId: inMove.id,
    facilityId: destFacilityId,
    summary: `Nhận vật tư ${item.name} từ ${nameOf(item.facilityId)}`,
    after: inMove,
  })
}

export async function createStockItem(db: DB, ctx: AccessContext, input: unknown) {
  const parsed = itemInput.safeParse(input)
  if (!parsed.success) throw new ValidationError('Thông tin vật tư chưa hợp lệ')
  const data = parsed.data
  assertCan(ctx, 'assets', data.facilityId)
  return db.transaction(async (tx) => {
    const [f] = await tx.select().from(facilities).where(eq(facilities.id, data.facilityId))
    if (!f) throw new NotFoundError()
    let category = data.category
    let categoryId = data.categoryId ?? null
    let modelId = data.modelId ?? null
    if (modelId) {
      const [m] = await tx
        .select({ id: assetModels.id, categoryId: assetModels.categoryId, catName: assetCategories.name })
        .from(assetModels)
        .innerJoin(assetCategories, eq(assetCategories.id, assetModels.categoryId))
        .where(eq(assetModels.id, modelId))
      if (m) {
        categoryId = m.categoryId
        if (!category) category = m.catName
      } else {
        modelId = null
      }
    } else if (!categoryId && data.categoryName) {
      const cat = await ensureCategoryByName(tx, ctx, data.categoryName, 'stock')
      categoryId = cat.id
      if (!category) category = cat.name
    } else if (categoryId && !category) {
      const [cat] = await tx
        .select({ name: assetCategories.name })
        .from(assetCategories)
        .where(eq(assetCategories.id, categoryId))
      if (cat) category = cat.name
    }
    const [item] = await tx
      .insert(stockItems)
      .values({
        facilityId: data.facilityId,
        name: data.name,
        unit: data.unit,
        category,
        categoryId,
        modelId,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'stock_item',
      entityId: item.id,
      facilityId: data.facilityId,
      summary: `Tạo vật tư ${item.name}`,
      after: item,
    })
    if (data.initialQuantity > 0) {
      const loc = data.location ?? { kind: 'warehouse' as const, id: data.facilityId }
      await assertLocationInFacility(tx, data.facilityId, loc)
      await tx
        .insert(stockLevels)
        .values({ itemId: item.id, locationKind: loc.kind, locationId: loc.id, quantity: data.initialQuantity })
        .onConflictDoUpdate({
          target: [stockLevels.itemId, stockLevels.locationKind, stockLevels.locationId],
          set: { quantity: sql`${stockLevels.quantity} + ${data.initialQuantity}`, updatedAt: new Date() },
        })
      const [move] = await tx
        .insert(stockMoves)
        .values({
          itemId: item.id,
          toKind: loc.kind,
          toId: loc.id,
          quantity: data.initialQuantity,
          reason: 'Khởi tạo tồn kho',
          movedBy: ctx.userId,
        })
        .returning()
      await recordAudit(tx, ctx, {
        action: 'create',
        entity: 'stock_move',
        entityId: move.id,
        facilityId: data.facilityId,
        summary: `Nhập ban đầu ${item.name} (+${data.initialQuantity})`,
        after: move,
      })
    }
    return item
  })
}
/** Sửa tên, đơn vị, loại của vật tư (không đổi cơ sở). */
export async function updateStockItem(db: DB, ctx: AccessContext, id: string, input: unknown) {
  const parsed = itemInput
    .pick({ name: true, unit: true, category: true, categoryId: true, categoryName: true })
    .safeParse(input)
  if (!parsed.success) throw new ValidationError('Thông tin vật tư chưa hợp lệ')
  const data = parsed.data
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(stockItems).where(eq(stockItems.id, id))
    if (!before) throw new NotFoundError()
    assertCan(ctx, 'assets', before.facilityId)
    let category = data.category
    let categoryId = data.categoryId ?? null
    if (!categoryId && data.categoryName) {
      const cat = await ensureCategoryByName(tx, ctx, data.categoryName, 'stock')
      categoryId = cat.id
      if (!category) category = cat.name
    } else if (categoryId && !category) {
      const [cat] = await tx
        .select({ name: assetCategories.name })
        .from(assetCategories)
        .where(eq(assetCategories.id, categoryId))
      if (cat) category = cat.name
    }
    const [after] = await tx
      .update(stockItems)
      .set({ name: data.name, unit: data.unit, category, categoryId, updatedAt: new Date() })
      .where(eq(stockItems.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'stock_item',
      entityId: id,
      facilityId: before.facilityId,
      summary: `Sửa vật tư ${after.name}`,
      before,
      after,
    })
    return after
  })
}

/** Xoá vật tư: cần quyền Xoá và không còn tồn ở vị trí nào (xuất hết trước). Lịch sử nhập xuất của vật tư xoá theo. */
export async function deleteStockItem(db: DB, ctx: AccessContext, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [item] = await tx.select().from(stockItems).where(eq(stockItems.id, id))
    if (!item) throw new NotFoundError()
    assertCanDelete(ctx, 'assets', item.facilityId)
    const levels = await tx.select().from(stockLevels).where(eq(stockLevels.itemId, id))
    if (levels.some((l) => l.quantity > 0))
      throw new ValidationError('Vật tư còn tồn kho, hãy xuất hoặc chuyển hết trước khi xoá')
    await tx.delete(stockMoves).where(eq(stockMoves.itemId, id))
    await tx.delete(stockLevels).where(eq(stockLevels.itemId, id))
    await tx.delete(stockItems).where(eq(stockItems.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'stock_item',
      entityId: id,
      facilityId: item.facilityId,
      summary: `Xoá vật tư ${item.name}`,
      before: item,
    })
  })
}

export async function listStock(db: DB, ctx: AccessContext, opts: { facilityId?: string; location?: Location }) {
  assertCanView(ctx, 'assets', opts.facilityId)
  const scope = facilityScope(ctx)
  if (scope !== 'all' && !scope.length) return []
  const conds = []
  if (scope !== 'all') conds.push(inArray(stockItems.facilityId, scope))
  if (opts.facilityId) conds.push(eq(stockItems.facilityId, opts.facilityId))
  if (opts.location)
    conds.push(eq(stockLevels.locationKind, opts.location.kind), eq(stockLevels.locationId, opts.location.id))
  return db
    .select({
      itemId: stockItems.id,
      modelId: stockItems.modelId,
      categoryId: stockItems.categoryId,
      name: stockItems.name,
      unit: stockItems.unit,
      category: stockItems.category,
      facilityId: stockItems.facilityId,
      locationKind: stockLevels.locationKind,
      locationId: stockLevels.locationId,
      quantity: stockLevels.quantity,
    })
    .from(stockItems)
    .leftJoin(stockLevels, eq(stockLevels.itemId, stockItems.id))
    .where(and(...conds))
}
async function change(
  db: DB,
  ctx: AccessContext,
  itemId: string,
  from: Location | null,
  to: Location | null,
  quantity: number,
  reason: string,
) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new ValidationError('Số lượng không hợp lệ')
  if (from && to && from.kind === to.kind && from.id === to.id)
    throw new ValidationError('Vị trí nguồn và đích phải khác nhau')
  await db.transaction(async (tx) => {
    const [item] = await tx.select().from(stockItems).where(eq(stockItems.id, itemId))
    if (!item) throw new NotFoundError()
    assertCan(ctx, 'assets', item.facilityId)
    // Chuyển giữa hai vị trí: nơi đến có thể ở toà khác
    if (from && to) {
      const destFacilityId = await locationFacilityId(tx, to)
      if (destFacilityId !== item.facilityId) {
        await moveStockAcrossFacilities(tx as unknown as DB, ctx, item, destFacilityId, from, to, quantity, reason)
        return
      }
    }
    for (const loc of [from, to]) {
      if (!loc) continue
      await assertLocationInFacility(tx, item.facilityId, loc)
    }
    if (from) {
      const rows = await tx
        .update(stockLevels)
        .set({ quantity: sql`${stockLevels.quantity} - ${quantity}`, updatedAt: new Date() })
        .where(
          and(
            eq(stockLevels.itemId, itemId),
            eq(stockLevels.locationKind, from.kind),
            eq(stockLevels.locationId, from.id),
            gte(stockLevels.quantity, quantity),
          ),
        )
        .returning()
      if (!rows.length) throw new ValidationError('Không đủ số lượng tại vị trí nguồn')
    }
    if (to)
      await tx
        .insert(stockLevels)
        .values({ itemId, locationKind: to.kind, locationId: to.id, quantity })
        .onConflictDoUpdate({
          target: [stockLevels.itemId, stockLevels.locationKind, stockLevels.locationId],
          set: { quantity: sql`${stockLevels.quantity} + ${quantity}`, updatedAt: new Date() },
        })
    const [move] = await tx
      .insert(stockMoves)
      .values({
        itemId,
        fromKind: from?.kind,
        fromId: from?.id,
        toKind: to?.kind,
        toId: to?.id,
        quantity,
        reason,
        movedBy: ctx.userId,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'stock_move',
      entityId: move.id,
      facilityId: item.facilityId,
      summary: `Di chuyển vật tư ${item.name}`,
      after: move,
    })
  })
}
export const receiveStock = (db: DB, ctx: AccessContext, id: string, to: Location, quantity: number, reason: string) =>
  change(db, ctx, id, null, to, quantity, reason)
export const moveStock = (
  db: DB,
  ctx: AccessContext,
  id: string,
  from: Location,
  to: Location,
  quantity: number,
  reason: string,
) => change(db, ctx, id, from, to, quantity, reason)
export const consumeStock = (
  db: DB,
  ctx: AccessContext,
  id: string,
  from: Location,
  quantity: number,
  reason: string,
) => change(db, ctx, id, from, null, quantity, reason)

/** Nhập kho vật tư/dụng cụ từ một lô mua hàng: tìm hoặc tạo stock_item theo mẫu rồi cộng số lượng vào kho cơ sở. */
export async function receiveStockFromPurchaseInTransaction(
  tx: DB,
  ctx: AccessContext,
  input: {
    facilityId: string
    modelId?: string | null
    categoryId?: string | null
    name: string
    category?: string
    unit?: string
    quantity: number
    purchaseCode: string
    location?: { kind: 'warehouse' | 'common' | 'room'; id: string }
  },
): Promise<{ stockItemId: string }> {
  assertCan(ctx, 'assets', input.facilityId)
  if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) throw new ValidationError('Số lượng không hợp lệ')
  const [fac] = await tx
    .select({ id: facilities.id })
    .from(facilities)
    .where(eq(facilities.id, input.facilityId))
    .for('update')
  if (!fac) throw new NotFoundError()
  await tx.execute(sql`select pg_advisory_xact_lock(71003)`)

  let [item] = input.modelId
    ? await tx
        .select()
        .from(stockItems)
        .where(and(eq(stockItems.facilityId, input.facilityId), eq(stockItems.modelId, input.modelId)))
    : await tx
        .select()
        .from(stockItems)
        .where(and(eq(stockItems.facilityId, input.facilityId), eq(stockItems.name, input.name)))

  if (!item) {
    ;[item] = await tx
      .insert(stockItems)
      .values({
        facilityId: input.facilityId,
        name: input.name,
        unit: input.unit?.trim() || 'cái',
        category: input.category ?? '',
        categoryId: input.categoryId ?? null,
        modelId: input.modelId ?? null,
      })
      .returning()
  }

  const loc = input.location ?? { kind: 'warehouse' as const, id: input.facilityId }
  await assertLocationInFacility(tx, input.facilityId, loc)
  await tx
    .insert(stockLevels)
    .values({ itemId: item.id, locationKind: loc.kind, locationId: loc.id, quantity: input.quantity })
    .onConflictDoUpdate({
      target: [stockLevels.itemId, stockLevels.locationKind, stockLevels.locationId],
      set: { quantity: sql`${stockLevels.quantity} + ${input.quantity}`, updatedAt: new Date() },
    })

  const [move] = await tx
    .insert(stockMoves)
    .values({
      itemId: item.id,
      toKind: loc.kind,
      toId: loc.id,
      quantity: input.quantity,
      reason: `Nhập kho từ lô ${input.purchaseCode}`,
      movedBy: ctx.userId,
    })
    .returning()

  await recordAudit(tx, ctx, {
    action: 'create',
    entity: 'stock_move',
    entityId: move.id,
    facilityId: input.facilityId,
    summary: `Nhập kho vật tư ${item.name} (+${input.quantity}) từ ${input.purchaseCode}`,
    after: move,
  })
  return { stockItemId: item.id }
}

/** Hoàn tác nhập kho vật tư từ một lô mua hàng khi chuyển trạng thái lô về Đã đặt. */
export async function revertStockFromPurchaseInTransaction(
  tx: DB,
  ctx: AccessContext,
  input: {
    stockItemId: string
    facilityId: string
    quantity: number
    purchaseCode: string
  },
): Promise<void> {
  assertCan(ctx, 'assets', input.facilityId)
  // Tìm vị trí đã nhập thực tế của lô mua (thay vì mặc định warehouse).
  const [lastReceive] = await tx
    .select({ toKind: stockMoves.toKind, toId: stockMoves.toId })
    .from(stockMoves)
    .where(and(eq(stockMoves.itemId, input.stockItemId), eq(stockMoves.reason, `Nhập kho từ lô ${input.purchaseCode}`)))
    .orderBy(desc(stockMoves.movedAt))
    .limit(1)
  const fromKind = (lastReceive?.toKind as Location['kind'] | undefined) ?? 'warehouse'
  const fromId = lastReceive?.toId ?? input.facilityId

  const [updated] = await tx
    .update(stockLevels)
    .set({ quantity: sql`${stockLevels.quantity} - ${input.quantity}`, updatedAt: new Date() })
    .where(
      and(
        eq(stockLevels.itemId, input.stockItemId),
        eq(stockLevels.locationKind, fromKind),
        eq(stockLevels.locationId, fromId),
        gte(stockLevels.quantity, input.quantity),
      ),
    )
    .returning()
  if (!updated) throw new ValidationError('Kho vật tư không đủ tồn để hoàn tác nhập kho')

  const [move] = await tx
    .insert(stockMoves)
    .values({
      itemId: input.stockItemId,
      fromKind,
      fromId,
      quantity: input.quantity,
      reason: `Hoàn tác nhập kho từ lô ${input.purchaseCode}`,
      movedBy: ctx.userId,
    })
    .returning()

  await recordAudit(tx, ctx, {
    action: 'create',
    entity: 'stock_move',
    entityId: move.id,
    facilityId: input.facilityId,
    summary: `Hoàn tác nhập kho vật tư (-${input.quantity}) từ ${input.purchaseCode}`,
    after: move,
  })
}
