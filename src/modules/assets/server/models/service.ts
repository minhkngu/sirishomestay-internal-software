import { and, asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { assetCategories, assetModels, assets, purchases, stockItems } from '@/db'
import type { DB } from '@/db/client'
import { assertCan, assertCanDelete, assertCanView, type AccessContext } from '@/domain/access'
import type { AssetGroup } from '@/domain/asset-labels'
import { NotFoundError, ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'

export type AssetModel = typeof assetModels.$inferSelect
export type AssetModelRow = AssetModel & {
  categoryName: string
  group: AssetGroup
  codePrefix: string
}

const modelInput = z.object({
  categoryId: z.string().uuid('Chọn loại tài sản'),
  name: z.string().trim().min(1, 'Nhập tên mẫu tài sản'),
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
  assertCanView(ctx, 'assets')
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
  assertCan(ctx, 'assets')
  const data = parseInput(modelInput, input)
  return db.transaction(async (tx) => {
    const [cat] = await tx
      .select({ id: assetCategories.id })
      .from(assetCategories)
      .where(eq(assetCategories.id, data.categoryId))
    if (!cat) throw new ValidationError('Loại tài sản không tồn tại', { categoryId: 'Loại tài sản không tồn tại' })
    const [row] = await tx.insert(assetModels).values(data).returning()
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
  assertCan(ctx, 'assets')
  const data = parseInput(modelPatch, input)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(assetModels).where(eq(assetModels.id, id))
    if (!before) throw new NotFoundError()
    if (data.categoryId) {
      const [cat] = await tx
        .select({ id: assetCategories.id })
        .from(assetCategories)
        .where(eq(assetCategories.id, data.categoryId))
      if (!cat) throw new ValidationError('Loại tài sản không tồn tại', { categoryId: 'Loại tài sản không tồn tại' })
    }
    const [after] = await tx
      .update(assetModels)
      .set({ ...data, updatedAt: new Date() })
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

export async function deleteAssetModel(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertCanDelete(ctx, 'assets')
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
