import { describe, it, expect, beforeEach } from 'vitest'
import { assets, facilities, purchases } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import {
  createAssetCategory,
  createAssetModel,
  deleteAssetCategory,
  deleteAssetModel,
  getAssetModelUsage,
  listAssetCategories,
  listAssetModels,
  updateAssetCategory,
  updateAssetModel,
} from '@/modules/assets'
import { createTestDb } from '../helpers/db'

function ctxOf(perms: Permission[], facilityIds: string[] = [], isAdmin = false): AccessContext {
  return {
    userId: crypto.randomUUID(),
    email: 'a@x.com',
    fullName: 'A',
    permissions: new Set(perms),
    facilityIds: new Set(facilityIds),
    isAdmin,
  }
}

describe('asset-catalog', () => {
  let db: DB
  let fa: string
  const settingsCtx = () => ctxOf(['settings'], [], true)
  const assetCtx = () => ctxOf(['catalog'], [fa])
  const assetDelCtx = () => ctxOf(['catalog', 'catalog_delete'], [fa])
  const assetViewCtx = () => ctxOf(['assets_view'], [fa])

  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning())[0].id
  })

  it('người có quyền settings tạo/sửa/ẩn loại theo 2 nhóm; quyền assets chỉ đọc được danh sách loại', async () => {
    const ml = await createAssetCategory(db, settingsCtx(), { name: 'Máy lạnh', group: 'asset', codePrefix: 'ML' })
    const tm = await createAssetCategory(db, settingsCtx(), {
      name: 'Thang máy',
      group: 'asset',
      codePrefix: 'TM',
    })
    const dv = await createAssetCategory(db, settingsCtx(), { name: 'Đồ vải', group: 'stock' })
    expect(ml.group).toBe('asset')
    expect(tm.group).toBe('asset')
    expect(dv.group).toBe('stock')

    await expect(createAssetCategory(db, assetCtx(), { name: 'Tủ lạnh', group: 'asset' })).rejects.toThrow(
      ForbiddenError,
    )
    await expect(updateAssetCategory(db, assetCtx(), ml.id, { name: 'Máy lạnh 2' })).rejects.toThrow(ForbiddenError)
    await expect(deleteAssetCategory(db, assetCtx(), ml.id)).rejects.toThrow(ForbiddenError)

    const list = await listAssetCategories(db, assetViewCtx())
    expect(list.map((c) => c.name)).toContain('Máy lạnh')

    await updateAssetCategory(db, settingsCtx(), dv.id, { isActive: false })
    expect((await listAssetCategories(db, assetViewCtx())).some((c) => c.id === dv.id)).toBe(false)
    expect((await listAssetCategories(db, settingsCtx(), { includeInactive: true })).some((c) => c.id === dv.id)).toBe(
      true,
    )
  })

  it('chặn trùng tên loại tài sản', async () => {
    await createAssetCategory(db, settingsCtx(), { name: 'Máy lạnh', group: 'asset', codePrefix: 'ML' })
    await expect(createAssetCategory(db, settingsCtx(), { name: 'Máy lạnh', group: 'asset' })).rejects.toThrow(
      ValidationError,
    )
  })

  it('quản lý danh mục mẫu chuẩn (hãng, model) và vẫn giữ dữ liệu khi ẩn mẫu', async () => {
    const cat = await createAssetCategory(db, settingsCtx(), {
      name: 'Máy lạnh',
      group: 'asset',
      codePrefix: 'ML',
    })
    const m = await createAssetModel(db, assetCtx(), {
      categoryId: cat.id,
      name: 'Máy lạnh Daikin 1HP',
      brand: 'Daikin',
      model: 'FTKB25',
      unit: 'cái',
      defaultPrice: 8_500_000,
    })
    expect(m.brand).toBe('Daikin')
    expect(m.model).toBe('FTKB25')

    await updateAssetModel(db, assetCtx(), m.id, { defaultPrice: 9_000_000, isActive: false })
    expect(await listAssetModels(db, assetViewCtx())).toHaveLength(0)
    const all = await listAssetModels(db, assetViewCtx(), { includeInactive: true })
    expect(all).toHaveLength(1)
    expect(all[0].defaultPrice).toBe(9_000_000)
    expect(all[0].categoryName).toBe('Máy lạnh')
    expect(all[0].group).toBe('asset')
  })

  it('chặn xoá loại hoặc mẫu đã có dữ liệu tham chiếu (mẫu, tài sản, lô mua)', async () => {
    const cat = await createAssetCategory(db, settingsCtx(), {
      name: 'Camera',
      group: 'asset',
      codePrefix: 'CAM',
    })
    const model = await createAssetModel(db, assetCtx(), {
      categoryId: cat.id,
      name: 'Camera Hikvision',
      brand: 'Hikvision',
      model: 'DS-2CD',
    })
    // Loại đã có mẫu -> không xoá được và không đổi nhóm được
    await expect(deleteAssetCategory(db, settingsCtx(), cat.id)).rejects.toThrow(ValidationError)
    await expect(updateAssetCategory(db, settingsCtx(), cat.id, { group: 'stock' })).rejects.toThrow(ValidationError)

    // Xoá mẫu cần quyền assets_delete; mẫu chưa gắn tài sản/lô -> xoá được
    const model2 = await createAssetModel(db, assetCtx(), {
      categoryId: cat.id,
      name: 'Camera Dahua',
      brand: 'Dahua',
      model: 'DH-1',
    })
    await expect(deleteAssetModel(db, assetCtx(), model2.id)).rejects.toThrow(ForbiddenError)
    await deleteAssetModel(db, assetDelCtx(), model2.id)

    // Mẫu đã gắn tài sản -> không xoá được
    await db.insert(assets).values({
      code: 'CAM-0001',
      name: 'Camera hành lang',
      facilityId: fa,
      locationKind: 'common',
      locationId: fa,
      categoryId: cat.id,
      modelId: model.id,
    })
    await expect(deleteAssetModel(db, assetDelCtx(), model.id)).rejects.toThrow(ValidationError)

    // Mẫu gắn vào lô mua -> cũng không xoá được
    const model3 = await createAssetModel(db, assetCtx(), {
      categoryId: cat.id,
      name: 'Camera Ezviz',
      brand: 'Ezviz',
      model: 'C6N',
    })
    await db.insert(purchases).values({
      code: 'MH-0099',
      facilityId: fa,
      modelId: model3.id,
      categoryId: cat.id,
      name: 'Camera Ezviz',
      trackingGroup: 'asset',
      quantity: 4,
      createdBy: crypto.randomUUID(),
    })
    await expect(deleteAssetModel(db, assetDelCtx(), model3.id)).rejects.toThrow(ValidationError)

    // Trước khi xoá xem được mẫu đang gắn vào bao nhiêu tài sản, vật tư, lô mua (chỉ số đếm).
    expect(await getAssetModelUsage(db, assetCtx(), model.id)).toEqual({ assets: 1, stock: 0, purchases: 0 })
    expect(await getAssetModelUsage(db, assetCtx(), model3.id)).toEqual({ assets: 0, stock: 0, purchases: 1 })
    await expect(getAssetModelUsage(db, assetViewCtx(), model.id)).rejects.toThrow(ForbiddenError)
  })

  it('quyền Danh mục tách khỏi Tài sản và Mua hàng: chỉ Danh mục sửa, xoá mẫu; Tài sản, Mua hàng vẫn xem để chọn', async () => {
    const cat = await createAssetCategory(db, settingsCtx(), { name: 'Camera', group: 'asset', codePrefix: 'CAM' })
    const assetsOnly = ctxOf(['assets', 'assets_delete'], [fa])
    const buyer = ctxOf(['purchasing'], [fa])
    const nobody = ctxOf(['meters'], [fa])
    const model = await createAssetModel(db, assetCtx(), { categoryId: cat.id, name: 'Camera Ezviz' })

    // Tài sản không sửa, xoá, đồng bộ danh mục; chỉ xem.
    await expect(updateAssetModel(db, assetsOnly, model.id, { name: 'Đổi tên' })).rejects.toThrow(ForbiddenError)
    await expect(deleteAssetModel(db, assetsOnly, model.id)).rejects.toThrow(ForbiddenError)
    await expect(createAssetModel(db, assetsOnly, { categoryId: cat.id, name: 'Mẫu mới' })).rejects.toThrow(
      ForbiddenError,
    )
    expect((await listAssetModels(db, assetsOnly)).map((m) => m.id)).toContain(model.id)
    expect((await listAssetCategories(db, assetsOnly)).map((c) => c.id)).toContain(cat.id)

    // Mua hàng thêm được sản phẩm mới khi lập lô, nhưng không sửa hay xoá mẫu có sẵn.
    const added = await createAssetModel(db, buyer, { categoryId: cat.id, name: 'Camera thêm khi mua' })
    expect(added.name).toBe('Camera thêm khi mua')
    await expect(updateAssetModel(db, buyer, model.id, { name: 'Đổi tên' })).rejects.toThrow(ForbiddenError)
    expect((await listAssetModels(db, buyer)).length).toBeGreaterThan(0)

    // Quyền Xem danh mục chỉ xem; người không liên quan không xem được.
    const viewer = ctxOf(['catalog_view'], [fa])
    expect((await listAssetModels(db, viewer)).map((m) => m.id)).toContain(model.id)
    await expect(updateAssetModel(db, viewer, model.id, { name: 'Đổi tên' })).rejects.toThrow(ForbiddenError)
    await expect(listAssetModels(db, nobody)).rejects.toThrow(ForbiddenError)
  })
})
