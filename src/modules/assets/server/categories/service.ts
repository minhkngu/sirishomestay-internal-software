import { and, asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { assetCategories, assetModels, assets, purchases, stockItems } from '@/db'
import type { DB } from '@/db/client'
import { assertGlobalSettings, canView, type AccessContext } from '@/domain/access'
import type { AssetGroup } from '@/domain/asset-labels'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import { parseInput } from '@/lib/zod-errors'
import { recordAudit } from '@/modules/platform'

export type AssetCategory = typeof assetCategories.$inferSelect

const categoryInput = z.object({
  name: z.string().trim().min(1, 'Nhập tên loại tài sản'),
  group: z.enum(['asset', 'stock']),
  codePrefix: z
    .string()
    .trim()
    .max(10, 'Tiền tố tối đa 10 ký tự')
    .transform((s) => s.toUpperCase())
    .default(''),
  sortOrder: z.number().int().default(0),
  isActive: z.boolean().default(true),
})

const categoryPatch = categoryInput.partial()

export async function listAssetCategories(
  db: DB,
  ctx: AccessContext,
  opts: { includeInactive?: boolean; group?: AssetGroup } = {},
): Promise<AssetCategory[]> {
  if (!canView(ctx, 'assets') && !canView(ctx, 'catalog') && !canView(ctx, 'purchasing') && !canView(ctx, 'settings'))
    throw new ForbiddenError()
  const conds = []
  if (!opts.includeInactive) conds.push(eq(assetCategories.isActive, true))
  if (opts.group) conds.push(eq(assetCategories.group, opts.group))
  return db
    .select()
    .from(assetCategories)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(assetCategories.sortOrder), asc(assetCategories.name))
}

export async function createAssetCategory(db: DB, ctx: AccessContext, input: unknown): Promise<AssetCategory> {
  assertGlobalSettings(ctx)
  const data = parseInput(categoryInput, input)
  return db.transaction(async (tx) => {
    const [dup] = await tx
      .select({ id: assetCategories.id })
      .from(assetCategories)
      .where(eq(assetCategories.name, data.name))
    if (dup) throw new ValidationError('Tên loại tài sản đã tồn tại', { name: 'Tên loại tài sản đã tồn tại' })
    const [row] = await tx.insert(assetCategories).values(data).returning()
    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'asset_category',
      entityId: row.id,
      summary: `Thêm loại tài sản ${row.name}`,
      after: row,
    })
    return row
  })
}

/** Tìm loại theo tên (không phân biệt hoa thường); chưa có thì tự tạo mới trong transaction. */
export async function ensureCategoryByName(
  tx: DB,
  ctx: AccessContext,
  rawName: string,
  group: AssetGroup = 'asset',
): Promise<AssetCategory> {
  const name = rawName.trim()
  if (!name) throw new ValidationError('Nhập tên loại', { categoryName: 'Nhập tên loại' })
  const rows = await tx.select().from(assetCategories)
  const existing = rows.find((c) => c.name.trim().toLowerCase() === name.toLowerCase())
  if (existing) {
    if (!existing.isActive) {
      const [reactivated] = await tx
        .update(assetCategories)
        .set({ isActive: true, updatedAt: new Date() })
        .where(eq(assetCategories.id, existing.id))
        .returning()
      return reactivated
    }
    return existing
  }
  const [created] = await tx.insert(assetCategories).values({ name, group, codePrefix: '' }).returning()
  await recordAudit(tx, ctx, {
    action: 'create',
    entity: 'asset_category',
    entityId: created.id,
    summary: `Tự tạo loại ${created.name}`,
    after: created,
  })
  return created
}

export async function updateAssetCategory(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
): Promise<AssetCategory> {
  assertGlobalSettings(ctx)
  const data = parseInput(categoryPatch, input)
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(assetCategories).where(eq(assetCategories.id, id))
    if (!before) throw new NotFoundError()
    if (data.name && data.name !== before.name) {
      const [dup] = await tx
        .select({ id: assetCategories.id })
        .from(assetCategories)
        .where(eq(assetCategories.name, data.name))
      if (dup) throw new ValidationError('Tên loại tài sản đã tồn tại', { name: 'Tên loại tài sản đã tồn tại' })
    }
    if (data.group && data.group !== before.group) {
      const [[hasModel], [hasAsset], [hasStock], [hasPurchase]] = await Promise.all([
        tx.select({ id: assetModels.id }).from(assetModels).where(eq(assetModels.categoryId, id)).limit(1),
        tx.select({ id: assets.id }).from(assets).where(eq(assets.categoryId, id)).limit(1),
        tx.select({ id: stockItems.id }).from(stockItems).where(eq(stockItems.categoryId, id)).limit(1),
        tx.select({ id: purchases.id }).from(purchases).where(eq(purchases.categoryId, id)).limit(1),
      ])
      if (hasModel || hasAsset || hasStock || hasPurchase) {
        throw new ValidationError('Loại tài sản đã phát sinh dữ liệu, không đổi nhóm được')
      }
    }
    const [after] = await tx
      .update(assetCategories)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(assetCategories.id, id))
      .returning()
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'asset_category',
      entityId: id,
      summary: `Sửa loại tài sản ${after.name}`,
      before,
      after,
    })
    return after
  })
}

export async function deleteAssetCategory(db: DB, ctx: AccessContext, id: string): Promise<void> {
  assertGlobalSettings(ctx)
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(assetCategories).where(eq(assetCategories.id, id))
    if (!before) throw new NotFoundError()
    const [[hasModel], [hasAsset], [hasStock], [hasPurchase]] = await Promise.all([
      tx.select({ id: assetModels.id }).from(assetModels).where(eq(assetModels.categoryId, id)).limit(1),
      tx.select({ id: assets.id }).from(assets).where(eq(assets.categoryId, id)).limit(1),
      tx.select({ id: stockItems.id }).from(stockItems).where(eq(stockItems.categoryId, id)).limit(1),
      tx.select({ id: purchases.id }).from(purchases).where(eq(purchases.categoryId, id)).limit(1),
    ])
    if (hasModel || hasAsset || hasStock || hasPurchase) {
      throw new ValidationError('Loại tài sản đang được sử dụng, hãy ẩn thay vì xoá')
    }
    await tx.delete(assetCategories).where(eq(assetCategories.id, id))
    await recordAudit(tx, ctx, {
      action: 'delete',
      entity: 'asset_category',
      entityId: id,
      summary: `Xoá loại tài sản ${before.name}`,
      before,
    })
  })
}
