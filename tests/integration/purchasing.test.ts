import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { assets, facilities, rooms, shortTermCashTransactions, stockLevels, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, NotFoundError, type AccessContext, type Permission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { createAssetCategory, createAssetModel } from '@/modules/assets'
import {
  allocatePurchaseAssets,
  createPurchase,
  deletePurchase,
  deletePurchaseSpend,
  getPurchaseDetail,
  getPurchaseForAsset,
  listPurchases,
  receivePurchase,
  spendOnPurchase,
} from '@/modules/purchasing'
import { revertPurchaseReceive, unallocatePurchaseAssets } from '@/modules/purchasing/server/purchases/service'
import { listCashFundOverview } from '@/modules/short-term/server/cash-fund/service'
import { createTestDb } from '../helpers/db'

const USER = '00000000-0000-4000-8000-000000000021'
const ctxOf = (perms: Permission[], facilityIds: string[], isAdmin = false): AccessContext => ({
  userId: USER,
  email: 'u@siris.vn',
  fullName: 'Lan',
  permissions: new Set(perms),
  facilityIds: new Set(facilityIds),
  isAdmin,
})

describe('mua hàng theo lô 1-N', () => {
  let db: DB
  let fa: string
  let fb: string
  let room: string
  let acModelId: string
  let stockModelId: string

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: USER, email: 'u@siris.vn', fullName: 'Lan' })
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
    room = (await db.insert(rooms).values({ facilityId: fa, code: '201' }).returning())[0].id

    const admin = ctxOf([], [], true)
    const acCat = await createAssetCategory(db, admin, { name: 'Máy lạnh', group: 'asset', codePrefix: 'ML' })
    const stockCat = await createAssetCategory(db, admin, { name: 'Dụng cụ lau chùi', group: 'stock' })
    acModelId = (
      await createAssetModel(db, admin, {
        categoryId: acCat.id,
        name: 'Máy lạnh Daikin 1HP',
        brand: 'Daikin',
        model: 'FTKB25',
        defaultPrice: 8_000_000,
      })
    ).id
    stockModelId = (
      await createAssetModel(db, admin, {
        categoryId: stockCat.id,
        name: 'Cây lau nhà công nghiệp',
        brand: '3M',
        model: 'Mop-01',
        unit: 'cây',
        defaultPrice: 250_000,
      })
    ).id
  })

  const balance = async () => (await listCashFundOverview(db, ctxOf(['short_term_cash'], [fa]))).summary.currentBalance

  it('luồng đủ lô 10 máy lạnh: tạo, cọc, thanh toán, nhập kho sinh 10 tài sản, phân bổ từng phần và truy xuất ngược', async () => {
    const buyer = ctxOf(['assets', 'purchasing'], [fa])
    const start = await balance()
    const { purchaseId } = await createPurchase(db, buyer, {
      modelId: acModelId,
      facilityId: fa,
      quantity: 10,
      expectedPrice: 80_000_000,
    })
    await spendOnPurchase(db, buyer, {
      purchaseId,
      purchaseKind: 'deposit',
      amount: 30_000_000,
      occurredOn: '2026-11-20',
    })
    await spendOnPurchase(db, buyer, {
      purchaseId,
      purchaseKind: 'payment',
      amount: 50_000_000,
      occurredOn: '2026-11-25',
    })
    await receivePurchase(db, buyer, { purchaseId, receivedOn: '2026-11-27' })
    expect(start - (await balance())).toBe(80_000_000)

    // Nhập kho lần 2 bị chặn
    await expect(receivePurchase(db, buyer, { purchaseId, receivedOn: '2026-11-28' })).rejects.toThrow(ValidationError)

    const generated = await db.select().from(assets).where(eq(assets.purchaseId, purchaseId))
    expect(generated).toHaveLength(10)
    expect(generated[0]).toMatchObject({ brand: 'Daikin', model: 'FTKB25', locationKind: 'unassigned' })

    // Phân bổ 3 cái vào phòng 201 -> trạng thái vẫn là 'received' (3/10 đã xếp)
    await allocatePurchaseAssets(db, buyer, {
      purchaseId,
      assetIds: generated.slice(0, 3).map((a) => a.id),
      to: { kind: 'room', id: room },
    })
    const midDetail = await getPurchaseDetail(db, buyer, purchaseId)
    expect(midDetail.item.allocatedCount).toBe(3)
    expect(midDetail.item.status).toBe('received')

    // Phân bổ 7 cái còn lại vào kho -> 'allocated'
    await allocatePurchaseAssets(db, buyer, {
      purchaseId,
      assetIds: generated.slice(3).map((a) => a.id),
      to: { kind: 'warehouse', id: fa },
    })
    const detail = await getPurchaseDetail(db, buyer, purchaseId)
    expect(detail.item.allocatedCount).toBe(10)
    expect(detail.item.status).toBe('allocated')
    expect(detail.events.map((e) => e.type).sort()).toEqual(
      ['allocated', 'allocated', 'created', 'deposit', 'payment', 'received'].sort(),
    )

    // Truy xuất từ bất kỳ 1 trong 10 máy lạnh đều ra đúng lô 10 cái
    const traced = await getPurchaseForAsset(db, buyer, generated[4].id)
    expect(traced?.item.id).toBe(purchaseId)
    expect(traced?.item.quantity).toBe(10)
  })

  it('hoàn phân bổ đưa tài sản đã xếp về chưa xếp, rồi mới hoàn tác nhận hàng được', async () => {
    const buyer = ctxOf(['assets', 'purchasing'], [fa])
    const { purchaseId } = await createPurchase(db, buyer, {
      modelId: acModelId,
      facilityId: fa,
      quantity: 4,
      expectedPrice: 40_000_000,
    })
    await receivePurchase(db, buyer, { purchaseId, receivedOn: '2026-11-27' })
    const generated = await db.select().from(assets).where(eq(assets.purchaseId, purchaseId))
    await allocatePurchaseAssets(db, buyer, {
      purchaseId,
      assetIds: generated.slice(0, 3).map((a) => a.id),
      to: { kind: 'room', id: room },
    })
    // Còn tài sản đã xếp thì chưa hoàn tác nhận hàng được
    await expect(revertPurchaseReceive(db, buyer, purchaseId)).rejects.toThrow('bấm Hoàn phân bổ')

    await unallocatePurchaseAssets(db, buyer, purchaseId)
    const after = await db.select().from(assets).where(eq(assets.purchaseId, purchaseId))
    expect(after.every((a) => a.locationKind === 'unassigned')).toBe(true)
    const detail = await getPurchaseDetail(db, buyer, purchaseId)
    expect(detail.item.allocatedCount).toBe(0)
    expect(detail.events.map((e) => e.type)).not.toContain('allocated')
    // Không còn gì để hoàn nữa
    await expect(unallocatePurchaseAssets(db, buyer, purchaseId)).rejects.toThrow(ValidationError)

    await revertPurchaseReceive(db, buyer, purchaseId)
    expect((await getPurchaseDetail(db, buyer, purchaseId)).item.status).toBe('ordered')
  })

  it('lô vật tư/dụng cụ: nhập kho cộng thẳng +N vào kho Vật tư, không sinh N mã tài sản', async () => {
    const buyer = ctxOf(['assets', 'purchasing'], [fa])
    const { purchaseId } = await createPurchase(db, buyer, {
      modelId: stockModelId,
      facilityId: fa,
      quantity: 20,
      expectedPrice: 5_000_000,
    })
    await receivePurchase(db, buyer, { purchaseId, receivedOn: '2026-11-27' })

    expect(await db.select().from(assets).where(eq(assets.purchaseId, purchaseId))).toHaveLength(0)
    const detail = await getPurchaseDetail(db, buyer, purchaseId)
    expect(detail.item.stockItemId).toBeTruthy()
    expect(detail.item.status).toBe('allocated')
    const [lvl] = await db.select().from(stockLevels).where(eq(stockLevels.itemId, detail.item.stockItemId!))
    expect(lvl.quantity).toBe(20)
  })

  it('người không có quyền Quỹ tiền mặt không đọc được quỹ; cơ sở khác bị chặn', async () => {
    const buyer = ctxOf(['assets', 'purchasing'], [fa])
    await expect(listCashFundOverview(db, buyer)).rejects.toThrow(ForbiddenError)
    await expect(createPurchase(db, buyer, { modelId: acModelId, facilityId: fb, quantity: 1 })).rejects.toThrow(
      NotFoundError,
    )
  })

  it('quyền Mua hàng tách khỏi Tài sản: chỉ một trong hai thì không đủ để mua và nhập kho', async () => {
    const assetOnly = ctxOf(['assets', 'assets_view', 'assets_delete'], [fa])
    await expect(listPurchases(db, assetOnly, {})).rejects.toThrow(ForbiddenError)
    await expect(createPurchase(db, assetOnly, { modelId: acModelId, facilityId: fa, quantity: 1 })).rejects.toThrow(
      ForbiddenError,
    )

    const buyOnly = ctxOf(['purchasing', 'purchasing_delete'], [fa])
    const { purchaseId } = await createPurchase(db, buyOnly, { modelId: acModelId, facilityId: fa, quantity: 2 })
    expect(await listPurchases(db, buyOnly, {})).toHaveLength(1)
    // Nhận hàng sinh tài sản nên người chỉ có quyền Mua hàng chưa nhập kho được.
    await expect(receivePurchase(db, buyOnly, { purchaseId, receivedOn: '2026-11-27' })).rejects.toThrow(ForbiddenError)
    expect(await db.select().from(assets).where(eq(assets.purchaseId, purchaseId))).toHaveLength(0)
    // Người chỉ xem tài sản không thấy lô mua; người xem mua hàng thì thấy nguồn gốc từ tài sản.
    await receivePurchase(db, ctxOf(['assets', 'purchasing'], [fa]), { purchaseId, receivedOn: '2026-11-27' })
    const [asset] = await db.select().from(assets).where(eq(assets.purchaseId, purchaseId))
    const assetViewer = ctxOf(['assets_view'], [fa])
    await expect(getPurchaseForAsset(db, assetViewer, asset.id)).rejects.toThrow(ForbiddenError)
    await expect(listPurchases(db, assetViewer, {})).rejects.toThrow(ForbiddenError)
    const buyViewer = ctxOf(['purchasing_view'], [fa])
    expect((await getPurchaseForAsset(db, buyViewer, asset.id))?.item.id).toBe(purchaseId)
    // Xoá lô cần quyền Xoá Mua hàng, quyền Xoá tài sản không thay được.
    await expect(deletePurchase(db, ctxOf(['purchasing', 'assets_delete'], [fa]), purchaseId)).rejects.toThrow(
      ForbiddenError,
    )
  })

  it('xoá khoản chi trả lại số dư quỹ và xoá dòng lịch sử', async () => {
    const buyer = ctxOf(['assets', 'assets_delete', 'purchasing', 'purchasing_delete'], [fa])
    const start = await balance()
    const { purchaseId } = await createPurchase(db, buyer, {
      modelId: acModelId,
      facilityId: fa,
      quantity: 1,
      expectedPrice: 8_000_000,
    })
    const cash = await spendOnPurchase(db, buyer, {
      purchaseId,
      purchaseKind: 'deposit',
      amount: 1_000_000,
      occurredOn: '2026-11-20',
    })
    await deletePurchaseSpend(db, buyer, cash.id)
    expect(await balance()).toBe(start)
    expect(
      await db.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, cash.id)),
    ).toHaveLength(0)
    expect((await getPurchaseDetail(db, buyer, purchaseId)).events.map((e) => e.type)).toEqual(['created'])
  })

  it('xoá lô hàng còn khoản chi hoặc đã nhập kho bị chặn; chưa chi và chưa nhập thì xoá được', async () => {
    const buyer = ctxOf(['assets', 'assets_delete', 'purchasing', 'purchasing_delete'], [fa])
    const { purchaseId } = await createPurchase(db, buyer, { modelId: acModelId, facilityId: fa, quantity: 2 })
    const cash = await spendOnPurchase(db, buyer, {
      purchaseId,
      purchaseKind: 'deposit',
      amount: 500_000,
      occurredOn: '2026-11-20',
    })
    await expect(deletePurchase(db, buyer, purchaseId)).rejects.toThrow(ValidationError)
    await deletePurchaseSpend(db, buyer, cash.id)
    await deletePurchase(db, buyer, purchaseId)
    expect(await listPurchases(db, buyer)).toHaveLength(0)
  })

  it('nhập kho khi chưa trả đủ được; phân bổ khi chưa nhập kho thì lỗi', async () => {
    const buyer = ctxOf(['assets', 'purchasing'], [fa])
    const { purchaseId } = await createPurchase(db, buyer, {
      modelId: acModelId,
      facilityId: fa,
      quantity: 1,
      expectedPrice: 8_000_000,
    })
    await expect(allocatePurchaseAssets(db, buyer, { purchaseId, to: { kind: 'room', id: room } })).rejects.toThrow(
      ValidationError,
    )
    await spendOnPurchase(db, buyer, {
      purchaseId,
      purchaseKind: 'deposit',
      amount: 1_000_000,
      occurredOn: '2026-11-20',
    })
    await receivePurchase(db, buyer, { purchaseId, receivedOn: '2026-11-27' })
    expect((await listPurchases(db, buyer, { status: 'received' }))[0].summary.remaining).toBe(7_000_000)
    await expect(
      allocatePurchaseAssets(db, buyer, {
        purchaseId,
        assetIds: [],
        to: { kind: 'room', id: room },
      }),
    ).rejects.toThrow(ValidationError)
  })

  it('lô Chung (không thuộc cơ sở nào): chỉ người có phạm vi tất cả cơ sở được tạo, xoá; người một cơ sở thì không', async () => {
    const one = ctxOf(['assets', 'purchasing', 'purchasing_delete'], [fa])
    const both = ctxOf(['assets', 'purchasing', 'purchasing_delete'], [fa, fb])
    const all = { ...ctxOf(['assets', 'purchasing', 'purchasing_delete'], [fa]), allFacilities: true }
    const input = { modelId: acModelId, quantity: 1, unitPrice: 8_000_000 }
    await expect(createPurchase(db, one, input)).rejects.toThrow(NotFoundError)
    const { purchaseId } = await createPurchase(db, all, input)
    // Người một cơ sở vẫn xem được lô Chung như trước nhưng không xoá được
    expect((await listPurchases(db, one)).some((p) => p.id === purchaseId)).toBe(true)
    await expect(deletePurchase(db, one, purchaseId)).rejects.toThrow(NotFoundError)
    expect((await createPurchase(db, { ...both, facilityCount: 2 } as AccessContext, input)).purchaseId).toBeTruthy()
    await deletePurchase(db, all, purchaseId)
  })
})
