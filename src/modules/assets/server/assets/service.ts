import { and, asc, desc, eq, ilike, inArray, like, ne, sql } from 'drizzle-orm'
import { ASSET_CONDITION, ASSET_STATE_OPTIONS, toAssetConditionStatus } from '@/domain/asset-labels'
import { z } from 'zod'
import {
  assetCategories,
  assetModels,
  assetMoves,
  assets,
  facilities,
  handoverItems,
  handovers,
  maintenanceJobs,
  purchases,
  rooms,
} from '@/db'
import type { DB } from '@/db/client'
import {
  assertCan,
  assertCanDelete,
  assertCanView,
  can,
  canView,
  facilityScope,
  type AccessContext,
} from '@/domain/access'
import { NotFoundError, ValidationError } from '@/domain/errors'
import { buildSearchText, removeDiacritics } from '@/domain/text'
import { recordAudit } from '@/modules/platform'
import { ensureCategoryByName } from '../categories/service'

export type Asset = typeof assets.$inferSelect
export type LocationKind = 'room' | 'common' | 'warehouse' | 'unassigned'
export type Location = { kind: LocationKind; id: string }
import type { AssetStatus } from '@/domain/statuses'
export type { AssetStatus } from '@/domain/statuses'

const createInput = z.object({
  code: z.string().trim().min(1, 'Nhập mã tài sản'),
  name: z.string().trim().min(1, 'Nhập tên tài sản'),
  brand: z.string().trim().default(''),
  model: z.string().trim().default(''),
  category: z.string().trim().default(''),
  categoryId: z.string().uuid().nullable().optional(),
  categoryName: z.string().trim().optional(),
  modelId: z.string().uuid().nullable().optional(),
  locationNote: z.string().trim().default(''),
  // Không đặt mặc định: sửa tài sản không gửi ghi chú thì giữ nguyên ghi chú cũ.
  note: z.string().trim().max(2000, 'Ghi chú tối đa 2000 ký tự').optional(),
  purchaseId: z.string().uuid().nullable().optional(),
  value: z.number().int().min(0, 'Giá trị không hợp lệ').default(0),
  condition: z.string().trim().default(ASSET_CONDITION.good),
  facilityId: z.string().uuid(),
  location: z.object({ kind: z.enum(['room', 'common', 'warehouse', 'unassigned']), id: z.string().uuid() }),
})
const createBatchInput = createInput.omit({ code: true, purchaseId: true }).extend({
  code: z.string().trim().optional(),
  codePrefix: z.string().trim().optional(),
  quantity: z.number().int().min(1, 'Số lượng phải từ 1').max(500, 'Tối đa 500 tài sản mỗi lần'),
})
const updateInput = createInput
  .omit({ facilityId: true, location: true, purchaseId: true })
  .extend({ state: z.enum(ASSET_STATE_OPTIONS).optional() })
  .partial()

async function resolveModelFields(
  tx: Pick<DB, 'select'>,
  data: { categoryId?: string | null; modelId?: string | null; category?: string; brand?: string; model?: string },
) {
  let categoryId = data.categoryId ?? null
  let category = data.category ?? ''
  let brand = data.brand ?? ''
  let model = data.model ?? ''
  if (data.modelId) {
    const [m] = await tx
      .select({
        categoryId: assetModels.categoryId,
        brand: assetModels.brand,
        model: assetModels.model,
        catName: assetCategories.name,
      })
      .from(assetModels)
      .innerJoin(assetCategories, eq(assetCategories.id, assetModels.categoryId))
      .where(eq(assetModels.id, data.modelId))
    if (!m) throw new ValidationError('Mẫu chuẩn không tồn tại')
    categoryId = m.categoryId
    if (!category) category = m.catName
    if (!brand) brand = m.brand
    if (!model) model = m.model
  } else if (categoryId && !category) {
    const [c] = await tx
      .select({ name: assetCategories.name })
      .from(assetCategories)
      .where(eq(assetCategories.id, categoryId))
    if (!c) throw new ValidationError('Loại tài sản không tồn tại')
    category = c.name
  }
  return { categoryId, category, brand, model }
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input)
  if (!r.success) {
    const fieldErrors: Record<string, string> = {}
    for (const i of r.error.issues) fieldErrors[String(i.path[0] ?? '_')] ??= i.message
    throw new ValidationError(r.error.issues[0].message, fieldErrors)
  }
  return r.data
}

/** Cơ sở của một vị trí; vị trí không tồn tại → NotFoundError. */
async function locationFacility(db: Pick<DB, 'select'>, loc: Location): Promise<string> {
  if (loc.kind === 'room') {
    const [r] = await db.select({ f: rooms.facilityId }).from(rooms).where(eq(rooms.id, loc.id))
    if (!r) throw new NotFoundError()
    return r.f
  }
  const [f] = await db.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, loc.id))
  if (!f) throw new NotFoundError()
  return f.id
}

export async function createAsset(db: DB, ctx: AccessContext, input: unknown): Promise<Asset> {
  const data = parse(createInput, input)
  assertCan(ctx, 'assets', data.facilityId)
  return db.transaction((tx) => createAssetInTransaction(tx as unknown as DB, ctx, input))
}

export async function createAssetInTransaction(
  tx: DB,
  ctx: AccessContext,
  input: unknown,
  permission: 'assets' | 'import' = 'assets',
): Promise<Asset> {
  const data = parse(createInput, input)
  assertCan(ctx, permission, data.facilityId)
  await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, data.facilityId)).for('update')
  if ((await locationFacility(tx, data.location)) !== data.facilityId)
    throw new ValidationError('Vị trí không thuộc cơ sở này')
  const [dup] = await tx.select({ id: assets.id }).from(assets).where(eq(assets.code, data.code))
  if (dup) throw new ValidationError('Mã tài sản đã tồn tại', { code: 'Mã tài sản đã tồn tại' })
  const { location, categoryName, ...rest } = data
  let categoryId = rest.categoryId
  let category = rest.category
  if (!rest.modelId && !categoryId && categoryName) {
    const cat = await ensureCategoryByName(tx, ctx, categoryName, 'asset')
    categoryId = cat.id
    if (!category) category = cat.name
  }
  const resolved = await resolveModelFields(tx, { ...rest, categoryId, category })
  const [a] = await tx
    .insert(assets)
    .values({
      ...rest,
      categoryId: resolved.categoryId,
      category: resolved.category,
      brand: resolved.brand,
      model: resolved.model,
      locationKind: location.kind,
      locationId: location.id,
      searchText: buildSearchText([data.code, data.name, resolved.brand, resolved.model, resolved.category]),
    })
    .returning()
  await recordAudit(tx, ctx, {
    action: 'create',
    entity: 'asset',
    entityId: a.id,
    facilityId: a.facilityId,
    summary: `Tạo tài sản ${a.code} — ${a.name}`,
    after: a,
  })
  return a
}

async function loadAsset(
  db: Pick<DB, 'select'>,
  ctx: AccessContext,
  id: string,
  permission: 'assets' | 'import' = 'assets',
  view = false,
): Promise<Asset> {
  const [a] = await db.select().from(assets).where(eq(assets.id, id))
  if (!a) throw new NotFoundError()
  ;(view ? assertCanView : assertCan)(ctx, permission, a.facilityId)
  return a
}

export const getAsset = (db: DB, ctx: AccessContext, id: string) => loadAsset(db, ctx, id, 'assets', true)

export async function updateAsset(
  db: DB,
  ctx: AccessContext,
  id: string,
  input: unknown,
  permission: 'assets' | 'import' = 'assets',
): Promise<Asset> {
  const data = parse(updateInput, input)
  return db.transaction(async (tx) => {
    const before = await loadAsset(tx, ctx, id, permission)
    if (data.code && data.code !== before.code) {
      const [dup] = await tx.select({ id: assets.id }).from(assets).where(eq(assets.code, data.code))
      if (dup) throw new ValidationError('Mã tài sản đã tồn tại', { code: 'Mã tài sản đã tồn tại' })
    }
    const { state, categoryName, ...restData } = data
    let nextCategoryId = restData.categoryId
    let nextCategory = restData.category
    if (!restData.modelId && !nextCategoryId && categoryName) {
      const cat = await ensureCategoryByName(tx, ctx, categoryName, 'asset')
      nextCategoryId = cat.id
      if (!nextCategory) nextCategory = cat.name
    }
    const resolved =
      restData.modelId !== undefined || nextCategoryId !== undefined
        ? await resolveModelFields(tx, {
            categoryId: nextCategoryId !== undefined ? nextCategoryId : before.categoryId,
            modelId: restData.modelId !== undefined ? restData.modelId : before.modelId,
            category: nextCategory ?? before.category,
            brand: restData.brand ?? before.brand,
            model: restData.model ?? before.model,
          })
        : {
            categoryId: before.categoryId,
            category: nextCategory ?? before.category,
            brand: restData.brand ?? before.brand,
            model: restData.model ?? before.model,
          }
    const stateSync = state ? toAssetConditionStatus(state) : null
    const patch = {
      ...restData,
      ...(stateSync ?? {}),
      categoryId: resolved.categoryId,
      category: resolved.category,
      brand: resolved.brand,
      model: resolved.model,
    }
    const merged = { ...before, ...patch }
    const [after] = await tx
      .update(assets)
      .set({
        ...patch,
        searchText: buildSearchText([merged.code, merged.name, merged.brand, merged.model, merged.category]),
        updatedAt: new Date(),
      })
      .where(eq(assets.id, id))
      .returning()
    if (stateSync?.status === 'disposed' && before.status !== 'disposed') {
      await tx.insert(assetMoves).values({
        assetId: id,
        fromKind: before.locationKind,
        fromId: before.locationId,
        toKind: before.locationKind,
        toId: before.locationId,
        movedBy: ctx.userId,
        reason: 'Thanh lý',
      })
    }
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'asset',
      entityId: id,
      facilityId: after.facilityId,
      summary: `Sửa tài sản ${after.code}`,
      before,
      after,
    })
    return after
  })
}

export async function listAssets(
  db: DB,
  ctx: AccessContext,
  opts: { facilityId?: string; facilityIds?: string[]; location?: Location; q?: string; status?: AssetStatus },
): Promise<Asset[]> {
  assertCanView(ctx, 'assets', opts.facilityId)
  const scope = facilityScope(ctx)
  if (scope !== 'all' && scope.length === 0) return []
  const conds = []
  if (scope !== 'all') conds.push(inArray(assets.facilityId, scope))
  if (opts.facilityId) conds.push(eq(assets.facilityId, opts.facilityId))
  if (opts.facilityIds?.length)
    conds.push(
      inArray(
        assets.facilityId,
        opts.facilityIds.filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)),
      ),
    )
  if (opts.location) conds.push(eq(assets.locationKind, opts.location.kind), eq(assets.locationId, opts.location.id))
  conds.push(opts.status ? eq(assets.status, opts.status) : ne(assets.status, 'disposed'))
  const q = opts.q ? removeDiacritics(opts.q).toLowerCase().replace(/\s+/g, ' ').trim() : ''
  if (q) conds.push(ilike(assets.searchText, `%${q.replace(/[%_\\]/g, '\\$&')}%`))
  return db
    .select()
    .from(assets)
    .where(and(...conds))
    .orderBy(asc(assets.code))
}

/** Chuyển nhiều món cùng lúc; tất cả hoặc không món nào. Mỗi món ghi một dòng lịch sử + nhật ký. */
export async function moveAssets(
  db: DB,
  ctx: AccessContext,
  assetIds: string[],
  to: Location,
  reason: string,
  locationNote?: string,
): Promise<void> {
  if (assetIds.length === 0) throw new ValidationError('Chọn ít nhất một tài sản')
  await db.transaction((tx) => moveAssetsInTransaction(tx as unknown as DB, ctx, assetIds, to, reason, locationNote))
}

export async function moveAssetsInTransaction(
  tx: DB,
  ctx: AccessContext,
  assetIds: string[],
  to: Location,
  reason: string,
  locationNote?: string,
): Promise<void> {
  if (assetIds.length === 0) throw new ValidationError('Chọn ít nhất một tài sản')
  const initial = await tx.select().from(assets).where(inArray(assets.id, assetIds))
  const destFacility = await locationFacility(tx, to)
  // Khóa cả cơ sở đi và cơ sở đến theo thứ tự cố định để tránh deadlock
  const facilityIds = [...new Set([...initial.map((a) => a.facilityId), destFacility])].sort()
  for (const id of facilityIds)
    await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, id)).for('update')
  const found = await tx.select().from(assets).where(inArray(assets.id, assetIds))
  if (found.length !== new Set(assetIds).size) throw new NotFoundError()
  // Tài sản vừa bị chuyển sang cơ sở chưa được khóa giữa lúc đọc và khóa
  if (found.some((a) => !facilityIds.includes(a.facilityId)))
    throw new ValidationError('Tài sản vừa thay đổi, vui lòng thử lại')
  for (const a of found) assertCan(ctx, 'assets', a.facilityId)
  assertCan(ctx, 'assets', destFacility)
  for (const a of found) {
    if (a.status === 'disposed') throw new ValidationError(`Tài sản ${a.code} đã thanh lý, không chuyển được`)
  }
  for (const a of found) {
    await tx
      .update(assets)
      .set({
        locationKind: to.kind,
        locationId: to.id,
        facilityId: destFacility,
        locationNote: to.kind === 'common' ? (locationNote?.trim() ?? '') : '',
        updatedAt: new Date(),
      })
      .where(eq(assets.id, a.id))
    await tx.insert(assetMoves).values({
      assetId: a.id,
      fromKind: a.locationKind,
      fromId: a.locationId,
      toKind: to.kind,
      toId: to.id,
      movedBy: ctx.userId,
      reason: reason.trim(),
    })
    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'asset_move',
      entityId: a.id,
      facilityId: a.facilityId,
      summary: `Chuyển tài sản ${a.code}`,
      before: { kind: a.locationKind, id: a.locationId },
      after: { kind: to.kind, id: to.id, facilityId: destFacility, reason },
    })
    // Chuyển liên cơ sở: ghi thêm một dòng cho cơ sở đến để người chỉ có quyền ở đó cũng thấy
    if (a.facilityId !== destFacility)
      await recordAudit(tx, ctx, {
        action: 'update',
        entity: 'asset_move',
        entityId: a.id,
        facilityId: destFacility,
        summary: `Nhận tài sản ${a.code} từ cơ sở khác`,
        before: { kind: a.locationKind, id: a.locationId, facilityId: a.facilityId },
        after: { kind: to.kind, id: to.id, facilityId: destFacility, reason },
      })
  }
}

export async function setAssetStatus(db: DB, ctx: AccessContext, id: string, status: AssetStatus): Promise<void> {
  await db.transaction((tx) => setAssetStatusInTransaction(tx as unknown as DB, ctx, id, status))
}

/** Lỗi khoá ngoại (23503) có thể nằm ở `cause` của lỗi do driver bọc. */
function isForeignKeyViolation(e: unknown): boolean {
  for (
    let cur = e as { code?: string; cause?: unknown } | undefined, i = 0;
    cur && i < 4;
    cur = cur.cause as typeof cur, i++
  )
    if (cur.code === '23503') return true
  return false
}

/**
 * Xoá tài sản từ danh sách: cần quyền Xoá. Tài sản đã có lịch sử (bàn giao, sự cố, mua hàng) thì chặn
 * và gợi ý thanh lý, để lịch sử không mất dấu.
 */
export async function deleteAsset(db: DB, ctx: AccessContext, id: string): Promise<void> {
  const [row] = await db.select().from(assets).where(eq(assets.id, id))
  if (!row) throw new NotFoundError()
  assertCanDelete(ctx, 'assets', row.facilityId)
  try {
    await db.transaction(async (tx) => {
      await deleteAssetInTransaction(tx as unknown as DB, ctx, id)
    })
  } catch (e) {
    if (isForeignKeyViolation(e))
      throw new ValidationError('Tài sản đã có lịch sử sử dụng (sự cố, mua hàng, di chuyển), hãy thanh lý thay vì xoá')
    throw e
  }
}

/** Xoá một tài sản chưa dùng ở đâu (chưa vào biên bản bàn giao). Dùng khi huỷ món hàng mua nhầm. */
export async function deleteAssetInTransaction(tx: DB, ctx: AccessContext, id: string): Promise<void> {
  const a = await loadAsset(tx, ctx, id)
  if (a.purchaseId) throw new ValidationError('Tài sản gắn với lô mua hàng, hãy thanh lý thay vì xoá')
  if (a.replacedAssetId) throw new ValidationError('Tài sản đã có lịch sử thay thế, hãy thanh lý thay vì xoá')
  const [[usedHandover], [usedMaint], [usedReplacement], [usedMove]] = await Promise.all([
    tx.select({ id: handoverItems.id }).from(handoverItems).where(eq(handoverItems.assetId, id)).limit(1),
    tx.select({ id: maintenanceJobs.id }).from(maintenanceJobs).where(eq(maintenanceJobs.assetId, id)).limit(1),
    tx.select({ id: assets.id }).from(assets).where(eq(assets.replacedAssetId, id)).limit(1),
    tx.select({ id: assetMoves.id }).from(assetMoves).where(eq(assetMoves.assetId, id)).limit(1),
  ])
  if (usedHandover) throw new ValidationError('Tài sản đã nằm trong biên bản bàn giao, không xoá được')
  if (usedMaint || usedReplacement || usedMove) {
    throw new ValidationError('Tài sản đã có lịch sử bảo trì, thay thế hoặc di chuyển; hãy thanh lý thay vì xoá')
  }
  await tx.delete(assets).where(eq(assets.id, id))
  await recordAudit(tx, ctx, {
    action: 'delete',
    entity: 'asset',
    entityId: id,
    facilityId: a.facilityId,
    summary: `Xoá tài sản ${a.code} — ${a.name}`,
    before: a,
  })
}

export async function setAssetStatusInTransaction(
  tx: DB,
  ctx: AccessContext,
  id: string,
  status: AssetStatus,
): Promise<void> {
  const first = await loadAsset(tx, ctx, id)
  await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, first.facilityId)).for('update')
  const before = await loadAsset(tx, ctx, id)
  await tx.update(assets).set({ status, updatedAt: new Date() }).where(eq(assets.id, id))
  if (status === 'disposed' && before.status !== 'disposed')
    await tx.insert(assetMoves).values({
      assetId: id,
      fromKind: before.locationKind,
      fromId: before.locationId,
      toKind: before.locationKind,
      toId: before.locationId,
      movedBy: ctx.userId,
      reason: 'Thanh lý',
    })
  await recordAudit(tx, ctx, {
    action: 'update',
    entity: 'asset',
    entityId: id,
    facilityId: before.facilityId,
    summary: `Đổi trạng thái tài sản ${before.code} → ${status}`,
    before: { status: before.status },
    after: { status },
  })
}

/** Lịch sử của tài sản: di chuyển (bàn giao). */
export async function assetHistory(db: DB, ctx: AccessContext, id: string) {
  await loadAsset(db, ctx, id, 'assets', true)
  const moves = await db.select().from(assetMoves).where(eq(assetMoves.assetId, id)).orderBy(desc(assetMoves.movedAt))
  const hs = await db
    .select({
      date: handovers.date,
      kind: handovers.kind,
      condition: handoverItems.condition,
      damaged: handoverItems.damaged,
      missing: handoverItems.missing,
      penalty: handoverItems.penalty,
    })
    .from(handoverItems)
    .innerJoin(handovers, eq(handovers.id, handoverItems.handoverId))
    .where(eq(handoverItems.assetId, id))
    .orderBy(desc(handovers.date))
  return { moves, handovers: hs }
}

/** Nhãn vị trí: "Phòng <mã>" (hoặc "?" khi không có phòng) hoặc tên cơ sở (chuỗi rỗng khi không có cơ sở). Quyền do trang gọi kiểm trước. */
export async function assetLocationLabel(
  db: DB,
  ctx: AccessContext,
  kind: 'room' | 'facility',
  id: string,
): Promise<string> {
  // Cố ý không lọc theo phạm vi cơ sở: trang gọi đã kiểm quyền trước.
  void ctx
  if (kind === 'room') {
    const [r] = await db.select().from(rooms).where(eq(rooms.id, id))
    return r ? `Phòng ${r.code}` : '?'
  }
  const [f] = await db.select().from(facilities).where(eq(facilities.id, id))
  return f?.name ?? ''
}

/** Tài sản chọn được khi tạo hợp đồng: người có quyền tài sản thấy theo quyền, người khác thấy tài sản chưa thanh lý của các cơ sở được truyền vào. */
export async function listContractAssetOptions(db: DB, ctx: AccessContext, facilityIds: string[]): Promise<Asset[]> {
  if (can(ctx, 'assets')) return listAssets(db, ctx, {})
  if (!facilityIds.length) return []
  return db
    .select()
    .from(assets)
    .where(and(inArray(assets.facilityId, facilityIds), ne(assets.status, 'disposed')))
}

/** Tập assetId có gắn lô mua hàng. */
export async function listPurchasedAssetIds(db: DB, assetIds: string[]): Promise<Set<string>> {
  if (!assetIds.length) return new Set()
  const rows = await db
    .select({ id: assets.id, purchaseId: assets.purchaseId })
    .from(assets)
    .where(inArray(assets.id, assetIds))
  return new Set(rows.filter((r) => !!r.purchaseId).map((r) => r.id))
}

/** Thông tin lô mua hàng của một tài sản (nếu có). */
export async function getAssetPurchaseInfo(db: DB, assetId: string) {
  const [row] = await db
    .select({
      purchaseId: purchases.id,
      code: purchases.code,
      quantity: purchases.quantity,
      state: purchases.state,
    })
    .from(assets)
    .innerJoin(purchases, eq(purchases.id, assets.purchaseId))
    .where(eq(assets.id, assetId))
  return row ?? null
}

async function allocateAssetCodes(tx: DB, prefixRaw: string | undefined, quantity: number): Promise<string[]> {
  const prefix = (prefixRaw?.trim() || 'TS').toUpperCase()
  await tx.execute(sql`select pg_advisory_xact_lock(71001)`)
  const existing = await tx
    .select({ code: assets.code })
    .from(assets)
    .where(like(assets.code, `${prefix}-%`))
  const used = new Set(existing.map((r) => r.code))
  const codes: string[] = []
  for (let n = 1; codes.length < quantity; n++) {
    const code = `${prefix}-${String(n).padStart(4, '0')}`
    if (!used.has(code)) {
      used.add(code)
      codes.push(code)
    }
  }
  return codes
}

/** Sinh hàng loạt N tài sản có sẵn (không qua mua hàng) từ danh mục. */
export async function createExistingAssetsBatch(db: DB, ctx: AccessContext, input: unknown): Promise<Asset[]> {
  const data = parse(createBatchInput, input)
  assertCan(ctx, 'assets', data.facilityId)
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as DB
    const [fac] = await tx
      .select({ id: facilities.id })
      .from(facilities)
      .where(eq(facilities.id, data.facilityId))
      .for('update')
    if (!fac) throw new NotFoundError()
    if ((await locationFacility(tx, data.location)) !== data.facilityId) {
      throw new ValidationError('Vị trí không thuộc cơ sở này')
    }

    let categoryId = data.categoryId ?? null
    let category = data.category
    if (!data.modelId && !categoryId && data.categoryName) {
      const cat = await ensureCategoryByName(tx, ctx, data.categoryName, 'asset')
      categoryId = cat.id
      if (!category) category = cat.name
    }
    const resolved = await resolveModelFields(tx, { ...data, categoryId, category })

    let codes: string[]
    if (data.quantity === 1 && data.code) {
      const [dup] = await tx.select({ id: assets.id }).from(assets).where(eq(assets.code, data.code))
      if (dup) throw new ValidationError('Mã tài sản đã tồn tại', { code: 'Mã tài sản đã tồn tại' })
      codes = [data.code]
    } else {
      codes = await allocateAssetCodes(tx, data.codePrefix, data.quantity)
    }

    const rows = await tx
      .insert(assets)
      .values(
        codes.map((code) => ({
          code,
          name: data.name,
          brand: resolved.brand,
          model: resolved.model,
          category: resolved.category,
          categoryId: resolved.categoryId,
          modelId: data.modelId ?? null,
          locationNote: data.locationNote,
          value: data.value,
          condition: data.condition,
          locationKind: data.location.kind,
          locationId: data.location.id,
          facilityId: data.facilityId,
          purchaseId: null,
          searchText: buildSearchText([code, data.name, resolved.brand, resolved.model, resolved.category]),
        })),
      )
      .returning()

    await recordAudit(tx, ctx, {
      action: 'create',
      entity: 'asset',
      entityId: rows[0].id,
      facilityId: data.facilityId,
      summary:
        rows.length === 1
          ? `Tạo tài sản ${rows[0].code} — ${rows[0].name}`
          : `Tạo ${rows.length} tài sản có sẵn (${codes[0]}…${codes[codes.length - 1]})`,
      after: { count: rows.length, codes },
    })
    return rows
  })
}

/** Sinh hàng loạt N tài sản khi nhập kho lô mua hàng; bỏ qua mọi mã đã tồn tại. */
export async function createAssetsBatchInTransaction(
  tx: DB,
  ctx: AccessContext,
  input: {
    facilityId: string
    quantity: number
    codePrefix?: string
    name: string
    category?: string
    categoryId?: string | null
    modelId?: string | null
    brand?: string
    model?: string
    value?: number
    purchaseId: string
  },
): Promise<Asset[]> {
  assertCan(ctx, 'assets', input.facilityId)
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1) throw new ValidationError('Số lượng phải từ 1')
  const [fac] = await tx
    .select({ id: facilities.id })
    .from(facilities)
    .where(eq(facilities.id, input.facilityId))
    .for('update')
  if (!fac) throw new NotFoundError()

  const codes = await allocateAssetCodes(tx, input.codePrefix, input.quantity)
  const brand = input.brand ?? ''
  const model = input.model ?? ''
  const category = input.category ?? ''
  const value = input.value ?? 0
  const rows = await tx
    .insert(assets)
    .values(
      codes.map((code) => ({
        code,
        name: input.name,
        brand,
        model,
        category,
        categoryId: input.categoryId ?? null,
        modelId: input.modelId ?? null,
        value,
        condition: ASSET_CONDITION.good,
        locationKind: 'unassigned',
        locationId: input.facilityId,
        facilityId: input.facilityId,
        purchaseId: input.purchaseId,
        searchText: buildSearchText([code, input.name, brand, model, category]),
      })),
    )
    .returning()
  await recordAudit(tx, ctx, {
    action: 'create',
    entity: 'asset',
    entityId: input.purchaseId,
    facilityId: input.facilityId,
    summary: `Nhập kho ${rows.length} tài sản (${codes[0]}…${codes[codes.length - 1]})`,
    after: { purchaseId: input.purchaseId, count: rows.length, codes },
  })
  return rows
}

/** Danh sách tài sản sinh ra từ một lô mua hàng: người xem được tài sản hoặc xem được mua hàng đều đọc được. */
export async function listAssetsByPurchase(db: DB, ctx: AccessContext, purchaseId: string): Promise<Asset[]> {
  if (!canView(ctx, 'assets')) assertCanView(ctx, 'purchasing')
  const scope = facilityScope(ctx)
  const conds = [eq(assets.purchaseId, purchaseId)]
  if (scope !== 'all') {
    if (!scope.length) return []
    conds.push(inArray(assets.facilityId, scope))
  }
  return db
    .select()
    .from(assets)
    .where(and(...conds))
    .orderBy(asc(assets.code))
}

const replaceInput = z.object({
  newAssetId: z.string().uuid('Chọn tài sản thay thế'),
  oldStatus: z.enum(['broken', 'disposed']).default('broken'),
  reason: z.string().trim().default(''),
})

/** Thay thế tài sản cũ bằng tài sản dự phòng cùng cơ sở: đưa máy cũ về kho, đưa máy mới vào đúng vị trí máy cũ và ghi liên kết. */
export async function replaceAsset(
  db: DB,
  ctx: AccessContext,
  oldAssetId: string,
  input: unknown,
): Promise<{ oldAsset: Asset; newAsset: Asset }> {
  const data = parse(replaceInput, input)
  if (data.newAssetId === oldAssetId) throw new ValidationError('Không thể thay thế tài sản bằng chính nó')
  return db.transaction(async (tx) => {
    const oldFirst = await loadAsset(tx as unknown as DB, ctx, oldAssetId)
    await tx.select({ id: facilities.id }).from(facilities).where(eq(facilities.id, oldFirst.facilityId)).for('update')
    const oldAsset = await loadAsset(tx as unknown as DB, ctx, oldAssetId)
    if (oldAsset.status === 'disposed') throw new ValidationError('Tài sản đã thanh lý, không thể thay thế')
    const newAsset = await loadAsset(tx as unknown as DB, ctx, data.newAssetId)
    if (newAsset.facilityId !== oldAsset.facilityId) throw new NotFoundError()
    if (newAsset.status !== 'in_use') throw new ValidationError('Tài sản thay thế phải đang hoạt động tốt')
    if (newAsset.locationKind !== 'warehouse' && newAsset.locationKind !== 'unassigned')
      throw new ValidationError('Chỉ thay thế bằng tài sản dự phòng đang ở kho hoặc chưa xếp')

    const reason = data.reason || `Thay thế cho ${oldAsset.code}`
    const [updatedOld] = await tx
      .update(assets)
      .set({
        status: data.oldStatus,
        locationKind: 'warehouse',
        locationId: oldAsset.facilityId,
        locationNote: '',
        updatedAt: new Date(),
      })
      .where(eq(assets.id, oldAsset.id))
      .returning()

    if (oldAsset.locationKind !== 'warehouse' || oldAsset.locationId !== oldAsset.facilityId) {
      await tx.insert(assetMoves).values({
        assetId: oldAsset.id,
        fromKind: oldAsset.locationKind,
        fromId: oldAsset.locationId,
        toKind: 'warehouse',
        toId: oldAsset.facilityId,
        movedBy: ctx.userId,
        reason: `Thay thế bởi ${newAsset.code}${data.reason ? ` · ${data.reason}` : ''}`,
      })
    }

    const [updatedNew] = await tx
      .update(assets)
      .set({
        locationKind: oldAsset.locationKind,
        locationId: oldAsset.locationId,
        locationNote: oldAsset.locationNote,
        replacedAssetId: oldAsset.id,
        updatedAt: new Date(),
      })
      .where(eq(assets.id, newAsset.id))
      .returning()

    await tx.insert(assetMoves).values({
      assetId: newAsset.id,
      fromKind: newAsset.locationKind,
      fromId: newAsset.locationId,
      toKind: oldAsset.locationKind,
      toId: oldAsset.locationId,
      movedBy: ctx.userId,
      reason,
    })

    await recordAudit(tx, ctx, {
      action: 'update',
      entity: 'asset',
      entityId: oldAsset.id,
      facilityId: oldAsset.facilityId,
      summary: `Thay thế ${oldAsset.code} bằng ${newAsset.code}`,
      before: { oldStatus: oldAsset.status, newLocation: newAsset.locationKind },
      after: { oldStatus: data.oldStatus, newAssetId: newAsset.id },
    })

    return { oldAsset: updatedOld, newAsset: updatedNew }
  })
}

/** Lịch sử thay thế của tài sản: máy trước đó (replacedFrom) và các máy sau này thay thế nó (replacedBy). */
export async function getAssetReplacementHistory(
  db: DB,
  ctx: AccessContext,
  assetId: string,
): Promise<{ replacedFrom: Asset | null; replacedBy: Asset[] }> {
  const current = await loadAsset(db, ctx, assetId, 'assets', true)
  const scope = facilityScope(ctx)
  const inScope = (a: Asset) => scope === 'all' || scope.includes(a.facilityId)
  const replacedFromRaw = current.replacedAssetId
    ? ((await db.select().from(assets).where(eq(assets.id, current.replacedAssetId)))[0] ?? null)
    : null
  const replacedFrom = replacedFromRaw && inScope(replacedFromRaw) ? replacedFromRaw : null
  const replacedBy = (
    await db.select().from(assets).where(eq(assets.replacedAssetId, assetId)).orderBy(desc(assets.createdAt))
  ).filter(inScope)
  return { replacedFrom, replacedBy }
}
