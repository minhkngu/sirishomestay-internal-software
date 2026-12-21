import { describe, it, expect, beforeEach } from 'vitest'
import { facilities, rooms, auditLogs, stockMoves } from '@/db'
import {
  createAsset,
  createAssetsBatchInTransaction,
  updateAsset,
  listAssets,
  listAssetsByPurchase,
  getAsset,
  getAssetReplacementHistory,
  moveAssets,
  replaceAsset,
  assetHistory,
  setAssetStatus,
  deleteAsset,
} from '@/modules/assets/server/assets/service'
import { createAssetCategory, createAssetModel } from '@/modules/assets'
import { listStock, receiveStockFromPurchaseInTransaction } from '@/modules/assets/server/stock/service'
import { eq } from 'drizzle-orm'
import { ForbiddenError, NotFoundError, ValidationError } from '@/domain/errors'
import type { AccessContext, Permission } from '@/domain/access'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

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

describe('assets', () => {
  let db: DB
  let fa: string
  let fb: string
  let r301: string
  let r302: string
  const admin = ctxOf([], [], true)
  const hung = () => ctxOf(['assets'], [fb])
  const lan = () => ctxOf(['assets'], [fa])

  beforeEach(async () => {
    db = await createTestDb()
    fa = (await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'BT', name: 'Bình Thạnh' }).returning())[0].id
    r301 = (await db.insert(rooms).values({ facilityId: fb, code: '301' }).returning())[0].id
    await db.insert(rooms).values({ facilityId: fb, code: '302' })
    r302 = (await db.insert(rooms).values({ facilityId: fa, code: '101' }).returning())[0].id
  })
  const mk = (code: string, over: Record<string, unknown> = {}) =>
    createAsset(db, hung(), {
      code,
      name: 'Máy lạnh',
      category: 'Điện lạnh',
      value: 8_000_000,
      condition: 'Tốt',
      facilityId: fb,
      location: { kind: 'warehouse', id: fb },
      ...over,
    })

  it('tạo tài sản; trùng mã báo lỗi tiếng Việt', async () => {
    const a = await mk('AC-01')
    expect(a).toMatchObject({
      code: 'AC-01',
      locationKind: 'warehouse',
      locationId: fb,
      facilityId: fb,
      status: 'in_use',
    })
    await expect(mk('AC-01')).rejects.toThrow('Mã tài sản đã tồn tại')
  })

  it('chuyển 2 máy lạnh từ kho sang phòng 301 → vị trí đổi và có 2 dòng lịch sử', async () => {
    const a = await mk('AC-01')
    const b = await mk('AC-02')
    await moveAssets(db, hung(), [a.id, b.id], { kind: 'room', id: r301 }, 'Lắp cho khách mới')
    const after = await listAssets(db, hung(), { location: { kind: 'room', id: r301 } })
    expect(after.map((x) => x.code).sort()).toEqual(['AC-01', 'AC-02'])
    for (const x of [a, b]) {
      const h = await assetHistory(db, hung(), x.id)
      expect(h.moves).toHaveLength(1)
      expect(h.moves[0]).toMatchObject({
        fromKind: 'warehouse',
        toKind: 'room',
        toId: r301,
        reason: 'Lắp cho khách mới',
      })
    }
    expect((await db.select().from(auditLogs)).filter((l) => l.entity === 'asset_move')).toHaveLength(2)
  })

  it('admin chuyển sang phòng cơ sở khác → đổi vị trí và facilityId, ghi lịch sử', async () => {
    const a = await mk('AC-01')
    await moveAssets(db, admin, [a.id], { kind: 'room', id: r302 }, 'x')
    expect(await getAsset(db, admin, a.id)).toMatchObject({ locationKind: 'room', locationId: r302, facilityId: fa })
    expect((await assetHistory(db, admin, a.id)).moves[0]).toMatchObject({ toKind: 'room', toId: r302 })
  })

  it('chuyển liên cơ sở ghi nhật ký cho cả cơ sở đi và cơ sở đến', async () => {
    const a = await mk('AC-01')
    await moveAssets(db, admin, [a.id], { kind: 'room', id: r302 }, 'x')
    const logs = (await db.select().from(auditLogs)).filter((l) => l.entity === 'asset_move' && l.entityId === a.id)
    expect(logs.map((l) => l.facilityId).sort()).toEqual([fa, fb].sort())
  })

  it('thiếu quyền ở cơ sở đích → từ chối, không đổi gì', async () => {
    const a = await mk('AC-01')
    await expect(moveAssets(db, hung(), [a.id], { kind: 'room', id: r302 }, 'x')).rejects.toThrow(NotFoundError)
    expect(await getAsset(db, hung(), a.id)).toMatchObject({ locationKind: 'warehouse', facilityId: fb })
  })

  it('tài sản đã thanh lý không chuyển được sang cơ sở khác', async () => {
    const a = await mk('AC-01')
    await setAssetStatus(db, admin, a.id, 'disposed')
    await expect(moveAssets(db, admin, [a.id], { kind: 'room', id: r302 }, 'x')).rejects.toThrow(ValidationError)
  })

  it('chuyển cùng lúc nhiều món mà một món không tồn tại → NotFoundError, không đổi gì', async () => {
    const a = await mk('AC-01')
    await expect(moveAssets(db, hung(), [a.id, crypto.randomUUID()], { kind: 'room', id: r301 }, 'x')).rejects.toThrow(
      NotFoundError,
    )
    expect((await getAsset(db, hung(), a.id)).locationKind).toBe('warehouse')
  })

  it('người của cơ sở khác → NotFoundError; thiếu nhóm quyền → ForbiddenError', async () => {
    const a = await mk('AC-01')
    await expect(getAsset(db, lan(), a.id)).rejects.toThrow(NotFoundError)
    await expect(moveAssets(db, lan(), [a.id], { kind: 'common', id: fb }, 'x')).rejects.toThrow(NotFoundError)
    expect(await listAssets(db, lan(), {})).toHaveLength(0)
    await expect(getAsset(db, ctxOf(['meters'], [fb]), a.id)).rejects.toThrow(ForbiddenError)
    await expect(
      createAsset(db, ctxOf(['invoices'], [fb]), {
        code: 'X',
        name: 'X',
        category: 'c',
        value: 1,
        condition: 'Tốt',
        facilityId: fb,
        location: { kind: 'warehouse', id: fb },
      }),
    ).rejects.toThrow(ForbiddenError)
  })

  it('lọc theo vị trí, từ khoá không dấu, trạng thái; báo hỏng / thanh lý', async () => {
    const a = await mk('AC-01', { name: 'Máy lạnh Daikin' })
    await mk('TV-01', { name: 'Tivi Samsung', category: 'Điện tử' })
    expect((await listAssets(db, hung(), { q: 'may lanh' })).map((x) => x.code)).toEqual(['AC-01'])
    expect((await listAssets(db, hung(), { q: 'TV' })).map((x) => x.code)).toEqual(['TV-01'])
    await setAssetStatus(db, hung(), a.id, 'broken')
    expect((await listAssets(db, hung(), { status: 'broken' })).map((x) => x.code)).toEqual(['AC-01'])
    await setAssetStatus(db, hung(), a.id, 'disposed')
    expect((await listAssets(db, hung(), {})).map((x) => x.code)).toEqual(['TV-01']) // đã thanh lý mặc định ẩn
    expect(await listAssets(db, hung(), { status: 'disposed' })).toHaveLength(1)
  })

  it('sửa thông tin tài sản', async () => {
    const a = await mk('AC-01')
    const u = await updateAsset(db, hung(), a.id, { condition: 'Trầy xước', value: 7_000_000 })
    expect(u).toMatchObject({ condition: 'Trầy xước', value: 7_000_000 })
  })

  it('ghi chú tài sản: lưu được, sửa thông tin khác không làm mất, quá dài bị từ chối', async () => {
    const a = await mk('NOTE-01')
    expect(a.note).toBe('')
    const withNote = await updateAsset(db, hung(), a.id, { note: '  Đã thay gas tháng 10  ' })
    expect(withNote.note).toBe('Đã thay gas tháng 10')
    const other = await updateAsset(db, hung(), a.id, { value: 5_000_000 })
    expect(other.note).toBe('Đã thay gas tháng 10')
    const cleared = await updateAsset(db, hung(), a.id, { note: '' })
    expect(cleared.note).toBe('')
    await expect(updateAsset(db, hung(), a.id, { note: 'x'.repeat(2001) })).rejects.toThrow(ValidationError)
  })

  it('xoá tài sản cần quyền Xoá; tài sản đã có lịch sử thì chặn', async () => {
    const a = await mk('DEL-01')
    await expect(deleteAsset(db, hung(), a.id)).rejects.toThrow(ForbiddenError)
    const canDel = ctxOf(['assets', 'assets_delete'], [fb])
    await deleteAsset(db, canDel, a.id)
    await expect(getAsset(db, canDel, a.id)).rejects.toThrow(NotFoundError)
    // Đã chuyển vị trí (có lịch sử) → có thể bị khoá ngoại; xoá được hay không thì lịch sử không được mất lặng lẽ
    const b = await mk('DEL-02')
    await moveAssets(db, hung(), [b.id], { kind: 'room', id: r301 }, 'Lắp')
    await expect(deleteAsset(db, ctxOf(['assets', 'assets_delete'], [fa]), b.id)).rejects.toThrow()
  })

  it('createAssetsBatchInTransaction sinh đủ N tài sản theo tiền tố và bỏ qua mã đã tồn tại', async () => {
    const cat = await createAssetCategory(db, admin, { name: 'Máy lạnh', group: 'asset', codePrefix: 'ML' })
    const model = await createAssetModel(db, admin, {
      categoryId: cat.id,
      name: 'Daikin 1HP',
      brand: 'Daikin',
      model: 'FTKB25',
      defaultPrice: 8_000_000,
    })
    await mk('ML-0001')
    await mk('ML-0002')
    const purchaseId = crypto.randomUUID()
    const created = await db.transaction((tx) =>
      createAssetsBatchInTransaction(tx as unknown as DB, hung(), {
        facilityId: fb,
        quantity: 3,
        codePrefix: 'ML',
        name: 'Daikin 1HP',
        category: 'Máy lạnh',
        categoryId: cat.id,
        modelId: model.id,
        brand: 'Daikin',
        model: 'FTKB25',
        value: 8_000_000,
        purchaseId,
      }),
    )
    expect(created.map((x) => x.code)).toEqual(['ML-0003', 'ML-0004', 'ML-0005'])
    expect(created.every((x) => x.purchaseId === purchaseId && x.locationKind === 'unassigned')).toBe(true)
    const byPurchase = await listAssetsByPurchase(db, hung(), purchaseId)
    expect(byPurchase).toHaveLength(3)
    await expect(deleteAsset(db, ctxOf(['assets', 'assets_delete'], [fb]), created[0].id)).rejects.toThrow(
      ValidationError,
    )
  })

  it('receiveStockFromPurchaseInTransaction tạo mới rồi cộng dồn đúng stock_item theo modelId', async () => {
    const cat = await createAssetCategory(db, admin, { name: 'Đồ vải', group: 'stock' })
    const model = await createAssetModel(db, admin, {
      categoryId: cat.id,
      name: 'Bộ ga giường',
      brand: 'Everon',
      model: 'Cotton-16',
      unit: 'bộ',
    })
    const first = await db.transaction((tx) =>
      receiveStockFromPurchaseInTransaction(tx as unknown as DB, hung(), {
        facilityId: fb,
        modelId: model.id,
        categoryId: cat.id,
        name: 'Bộ ga giường',
        category: 'Đồ vải',
        unit: 'bộ',
        quantity: 10,
        purchaseCode: 'MH-0001',
      }),
    )
    const second = await db.transaction((tx) =>
      receiveStockFromPurchaseInTransaction(tx as unknown as DB, hung(), {
        facilityId: fb,
        modelId: model.id,
        categoryId: cat.id,
        name: 'Bộ ga giường',
        category: 'Đồ vải',
        unit: 'bộ',
        quantity: 5,
        purchaseCode: 'MH-0002',
      }),
    )
    expect(second.stockItemId).toBe(first.stockItemId)
    const levels = await listStock(db, hung(), { facilityId: fb })
    expect(levels).toHaveLength(1)
    expect(levels[0]).toMatchObject({ itemId: first.stockItemId, quantity: 15, locationKind: 'warehouse' })
    const moves = await db.select().from(stockMoves).where(eq(stockMoves.itemId, first.stockItemId))
    expect(moves).toHaveLength(2)
  })

  it('replaceAsset chuyển máy cũ về kho, đưa máy mới vào đúng phòng và lưu lịch sử thay thế', async () => {
    const oldAsset = await mk('ML-OLD')
    await moveAssets(db, hung(), [oldAsset.id], { kind: 'room', id: r301 }, 'Lắp phòng 301')
    const newAsset = await mk('ML-NEW')
    const otherFac = await createAsset(db, lan(), {
      code: 'ML-TD',
      name: 'Máy lạnh',
      facilityId: fa,
      location: { kind: 'warehouse', id: fa },
    })
    const inRoom = await mk('ML-R301-2')
    await moveAssets(db, hung(), [inRoom.id], { kind: 'room', id: r301 }, 'Lắp phòng 301')
    const inCommon = await createAsset(db, hung(), {
      code: 'ML-COM',
      name: 'Máy lạnh sảnh',
      facilityId: fb,
      location: { kind: 'common', id: fb },
    })
    const brokenSpare = await mk('ML-BROKEN')
    await setAssetStatus(db, hung(), brokenSpare.id, 'broken')
    const disposedOld = await mk('ML-DISP')
    await setAssetStatus(db, hung(), disposedOld.id, 'disposed')

    await expect(
      replaceAsset(db, hung(), oldAsset.id, { newAssetId: oldAsset.id, oldStatus: 'broken' }),
    ).rejects.toThrow(ValidationError)
    await expect(
      replaceAsset(db, hung(), oldAsset.id, { newAssetId: otherFac.id, oldStatus: 'broken' }),
    ).rejects.toThrow(NotFoundError)
    await expect(replaceAsset(db, hung(), oldAsset.id, { newAssetId: inRoom.id, oldStatus: 'broken' })).rejects.toThrow(
      ValidationError,
    )
    await expect(
      replaceAsset(db, hung(), oldAsset.id, { newAssetId: inCommon.id, oldStatus: 'broken' }),
    ).rejects.toThrow(ValidationError)
    await expect(
      replaceAsset(db, hung(), oldAsset.id, { newAssetId: brokenSpare.id, oldStatus: 'broken' }),
    ).rejects.toThrow(ValidationError)
    await expect(
      replaceAsset(db, hung(), disposedOld.id, { newAssetId: newAsset.id, oldStatus: 'disposed' }),
    ).rejects.toThrow(ValidationError)

    const res = await replaceAsset(db, hung(), oldAsset.id, {
      newAssetId: newAsset.id,
      oldStatus: 'broken',
      reason: 'Hư block nén',
    })
    expect(res.oldAsset).toMatchObject({ status: 'broken', locationKind: 'warehouse', locationId: fb })
    expect(res.newAsset).toMatchObject({ locationKind: 'room', locationId: r301, replacedAssetId: oldAsset.id })

    // Tài sản đã có lịch sử thay thế không xoá được
    await expect(deleteAsset(db, ctxOf(['assets', 'assets_delete'], [fb]), oldAsset.id)).rejects.toThrow(
      ValidationError,
    )
    await expect(deleteAsset(db, ctxOf(['assets', 'assets_delete'], [fb]), res.newAsset.id)).rejects.toThrow(
      ValidationError,
    )

    const oldHist = await getAssetReplacementHistory(db, hung(), oldAsset.id)
    expect(oldHist.replacedFrom).toBeNull()
    expect(oldHist.replacedBy.map((x) => x.id)).toEqual([newAsset.id])

    const newHist = await getAssetReplacementHistory(db, hung(), newAsset.id)
    expect(newHist.replacedFrom?.id).toBe(oldAsset.id)
    expect(newHist.replacedBy).toHaveLength(0)
  })
})
