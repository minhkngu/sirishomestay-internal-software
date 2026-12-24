import { and, asc, count, eq, inArray, isNull, ne } from 'drizzle-orm'
import { z } from 'zod'
import { assetCategories, assetModels, assets, purchases, stockItems } from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanDelete,
  can,
  canView,
  facilityScope,
  ForbiddenError,
  type AccessContext,
} from '@/domain/access'
import type { AssetGroup } from '@/domain/asset-labels'
import { NotFoundError, ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'
import { ensureCategoryByName } from '../categories/service'

export type AssetModel = typeof assetModels.$inferSelect
export type AssetModelRow = AssetModel & {
  categoryName: string
  group: AssetGroup
  codePrefix: string
}

const modelInput = z.object({
  categoryId: z.string().uuid('Chọn loại tài sản').optional(),
  categoryName: z.string().trim().optional(),
  group: z.enum(['asset', 'stock']).optional(),
  name: z.string().trim().min(1, 'Nhập tên sản phẩm'),
  brand: z.string().trim().default(''),
  model: z.string().trim().default(''),
  unit: z.string().trim().min(1, 'Nhập đơn vị tính').default('cái'),
  defaultPrice: z.number().int().min(0, 'Giá tham khảo không hợp lệ').default(0),
  note: z.string().trim().default(''),
  isActive: z.boolean().default(true),
})

const modelPatch = modelInput.partial()

export async function listAssetModels(
  db: DB,
  ctx: AccessContext,
  opts: { includeInactive?: boolean; categoryId?: string; group?: AssetGroup } = {},
): Promise<AssetModelRow[]> {
  // Danh mục là nơi chọn mẫu: người xem Tài sản hoặc Mua hàng cũng cần đọc.
  if (!canView(ctx, 'catalog') && !canView(ctx, 'assets') && !canView(ctx, 'purchasing')) throw new ForbiddenError()
  const conds = []
  if (!opts.includeInactive) conds.push(eq(assetModels.isActive, true))
  if (opts.categoryId) conds.push(eq(assetModels.categoryId, opts.categoryId))
  if (opts.group) conds.push(eq(assetCategories.group, opts.group))
  const rows = await db
    .select({
      m: assetModels,
      categoryName: assetCategories.name,
      group: assetCategories.group,
      codePrefix: assetCategories.codePrefix,
    })
    .from(assetModels)
    .innerJoin(assetCategories, eq(assetCategories.id, assetModels.categoryId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(assetCategories.sortOrder), asc(assetModels.name))
  return rows.map((r) => ({
    ...r.m,
    categoryName: r.categoryName,
    group: r.group,
    codePrefix: r.codePrefix,
  }))
}

export async function createAssetModel(db: DB, ctx: AccessContext, input: unknown): Promise<AssetModel> {
  // Phiếu mua hàng được thêm sản phẩm mới ngay khi lập lô, nên Mua hàng cũng tạo được mẫu.
  if (!can(ctx, 'catalog') && !can(ctx, 'purchasing')) throw new ForbiddenError()
  const data = parseInput(modelInput, input)
  return db.transaction(async (tx) => {
    let categoryId = data.categoryId
    if (categoryId) {
      const [cat] = await tx
        .select({ id: assetCategories.id })
        .from(assetCategories)
        .where(eq(assetCategories.id, categoryId))
      if (!cat) throw new ValidationError('Loại tài sản không tồn tại', { categoryId: 'Loại tài sản không tồn tại' })
    } else if (data.categoryName) {
      const cat = await ensureCategoryByName(tx, ctx, data.categoryName, data.group ?? 'asset')
      categoryId = cat.id
    } else {
      throw new ValidationError('Chọn hoặc nhập loại sản phẩm', { categoryId: 'Chọn hoặc nhập loại sản phẩm' })
    }
    const [row] = await tx
      .insert(assetModels)
      .values({
        categoryId,
        name: data.name,
        brand: data.brand,
        model: data.model,
        unit: data.unit,
        defaultPrice: data.defaultPrice,
        note: data.note,
        isActive: data.isActive,
      })
      .returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'asset_model',
      entityId: row.id,
      summary: `Thêm mẫu chuẩn ${row.name}`,
      after: row,
    })
    return row
  })
}

export async function updateAssetModel(db: DB, ctx: AccessContext, id: string, input: unknown): Promise<AssetModel> {
  assertCan(ctx, 'catalog')
  const data = parseInput(modelPatch, input)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(assetModels).where(eq(assetModels.id, id))
    if (!before) throw new NotFoundError()
    let nextCategoryId = data.categoryId
    if (nextCategoryId) {
      const [cat] = await tx
        .select({ id: assetCategories.id })
        .from(assetCategories)
        .where(eq(assetCategories.id, nextCategoryId))
      if (!cat) throw new ValidationError('Loại tài sản không tồn tại', { categoryId: 'Loại tài sản không tồn tại' })
    } else if (data.categoryName) {
      const cat = await ensureCategoryByName(tx, ctx, data.categoryName, data.group ?? 'asset')
      nextCategoryId = cat.id
    }
    const patch = {
      ...(nextCategoryId ? { categoryId: nextCategoryId } : {}),
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.brand !== undefined ? { brand: data.brand } : {}),
      ...(data.model !== undefined ? { model: data.model } : {}),
      ...(data.unit !== undefined ? { unit: data.unit } : {}),
      ...(data.defaultPrice !== undefined ? { defaultPrice: data.defaultPrice } : {}),
      ...(data.note !== undefined ? { note: data.note } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    }
    const [after] = await tx
      .update(assetModels)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(assetModels.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'asset_model',
      entityId: id,
      summary: `Sửa mẫu chuẩn ${after.name}`,
      before,
      after,
    })
    return after
  })
}

/** Số tài sản, dòng vật tư, lô mua đang gắn mẫu. Chỉ đếm để không lộ danh sách ngoài phạm vi cơ sở. */
export async function getAssetModelUsage(db: DB, ctx: AccessContext, id: string) {
  if (!canView(ctx, 'catalog')) throw new ForbiddenError()
  const [[asset], [stock], [purchase]] = await Promise.all([
    db.select({ n: count() }).from(assets).where(eq(assets.modelId, id)),
    db.select({ n: count() }).from(stockItems).where(eq(stockItems.modelId, id)),
    db.select({ n: count() }).from(purchases).where(eq(purchases.modelId, id)),
  ])
  return { assets: asset.n, stock: stock.n, purchases: purchase.n }
}

export async function deleteAssetModel(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCanDelete(ctx, 'catalog')
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(assetModels).where(eq(assetModels.id, id))
    if (!before) throw new NotFoundError()
    const [[hasAsset], [hasStock], [hasPurchase]] = await Promise.all([
      tx.select({ id: assets.id }).from(assets).where(eq(assets.modelId, id)).limit(1),
      tx.select({ id: stockItems.id }).from(stockItems).where(eq(stockItems.modelId, id)).limit(1),
      tx.select({ id: purchases.id }).from(purchases).where(eq(purchases.modelId, id)).limit(1),
    ])
    if (hasAsset || hasStock || hasPurchase) {
      throw new ValidationError('Mẫu chuẩn đang được sử dụng, hãy ẩn thay vì xoá')
    }
    await tx.delete(assetModels).where(eq(assetModels.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'asset_model',
      entityId: id,
      summary: `Xoá mẫu chuẩn ${before.name}`,
      before,
    })
  })
}

/** Đồng bộ tài sản & vật tư chưa gắn danh mục vào bảng `asset_models` và tự gắn `modelId` + `categoryId`. */
export async function syncAssetsToCatalog(
  db: DB,
  ctx: AccessContext,
): Promise<{ modelsCreated: number; assetsLinked: number; stockLinked: number }> {
  assertCan(ctx, 'catalog')
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return { modelsCreated: 0, assetsLinked: 0, stockLinked: 0 }

  return db.transaction(async (tx) => {
    const assetConds = [isNull(assets.modelId), ne(assets.status, 'disposed')]
    const stockConds = [isNull(stockItems.modelId)]
    if (scope !== 'all') {
      assetConds.push(inArray(assets.facilityId, scope))
      stockConds.push(inArray(stockItems.facilityId, scope))
    }

    const unlinkedAssets = await tx
      .select()
      .from(assets)
      .where(and(...assetConds))
    const unlinkedStock = await tx
      .select()
      .from(stockItems)
      .where(and(...stockConds))
    const existingModels = await tx.select().from(assetModels)
    const existingCats = await tx.select().from(assetCategories)

    const catById = new Map(existingCats.map((c) => [c.id, c]))
    const catByKey = new Map(existingCats.map((c) => [c.name.trim().toLowerCase(), c]))
    const modelKey = (catId: string, name: string, brand: string, model: string) =>
      `${catId}|${name.trim().toLowerCase()}|${brand.trim().toLowerCase()}|${model.trim().toLowerCase()}`
    const modelByKey = new Map(existingModels.map((m) => [modelKey(m.categoryId, m.name, m.brand, m.model), m]))

    let modelsCreated = 0
    let assetsLinked = 0
    let stockLinked = 0

    const resolveCategory = async (categoryId: string | null, rawName: string, group: AssetGroup) => {
      if (categoryId && catById.has(categoryId)) return catById.get(categoryId)!
      const fallbackName = rawName.trim() || (group === 'stock' ? 'Vật tư' : 'Khác')
      const cached = catByKey.get(fallbackName.toLowerCase())
      if (cached) return cached
      const ensured = await ensureCategoryByName(tx as unknown as DB, ctx, fallbackName, group)
      catById.set(ensured.id, ensured)
      catByKey.set(ensured.name.trim().toLowerCase(), ensured)
      return ensured
    }

    const resolveModel = async (opts: {
      categoryId: string
      name: string
      brand: string
      model: string
      unit: string
      defaultPrice: number
    }) => {
      const k = modelKey(opts.categoryId, opts.name, opts.brand, opts.model)
      const existing = modelByKey.get(k)
      if (existing) return existing
      const [created] = await tx
        .insert(assetModels)
        .values({
          categoryId: opts.categoryId,
          name: opts.name.trim(),
          brand: opts.brand.trim(),
          model: opts.model.trim(),
          unit: opts.unit.trim() || 'cái',
          defaultPrice: Math.max(0, opts.defaultPrice),
        })
        .returning()
      modelByKey.set(k, created)
      modelsCreated++
      return created
    }

    const assetUpdates = new Map<string, { modelId: string; categoryId: string; category: string; ids: string[] }>()
    for (const a of unlinkedAssets) {
      const cat = await resolveCategory(a.categoryId, a.category, 'asset')
      const mdl = await resolveModel({
        categoryId: cat.id,
        name: a.name,
        brand: a.brand,
        model: a.model,
        unit: 'cái',
        defaultPrice: a.value,
      })
      const bucketKey = `${mdl.id}|${cat.id}`
      const bucket = assetUpdates.get(bucketKey) ?? { modelId: mdl.id, categoryId: cat.id, category: cat.name, ids: [] }
      bucket.ids.push(a.id)
      assetUpdates.set(bucketKey, bucket)
      assetsLinked++
    }
    for (const b of assetUpdates.values()) {
      await tx
        .update(assets)
        .set({ modelId: b.modelId, categoryId: b.categoryId, category: b.category, updatedAt: new Date() })
        .where(inArray(assets.id, b.ids))
    }

    const stockUpdates = new Map<string, { modelId: string; categoryId: string; category: string; ids: string[] }>()
    for (const s of unlinkedStock) {
      const cat = await resolveCategory(s.categoryId, s.category, 'stock')
      const mdl = await resolveModel({
        categoryId: cat.id,
        name: s.name,
        brand: '',
        model: '',
        unit: s.unit || 'cái',
        defaultPrice: 0,
      })
      const bucketKey = `${mdl.id}|${cat.id}`
      const bucket = stockUpdates.get(bucketKey) ?? { modelId: mdl.id, categoryId: cat.id, category: cat.name, ids: [] }
      bucket.ids.push(s.id)
      stockUpdates.set(bucketKey, bucket)
      stockLinked++
    }
    for (const b of stockUpdates.values()) {
      await tx
        .update(stockItems)
        .set({ modelId: b.modelId, categoryId: b.categoryId, category: b.category, updatedAt: new Date() })
        .where(inArray(stockItems.id, b.ids))
    }

    if (modelsCreated > 0 || assetsLinked > 0 || stockLinked > 0) {
      await recordAudit(tx, ctx, {
        action: 'update',
        entity: 'asset_model',
        entityId: ctx.userId,
        summary: `Đồng bộ Danh mục: +${modelsCreated} sản phẩm, gắn ${assetsLinked} tài sản, ${stockLinked} vật tư`,
        after: { modelsCreated, assetsLinked, stockLinked },
      })
    }

    return { modelsCreated, assetsLinked, stockLinked }
  })
}
