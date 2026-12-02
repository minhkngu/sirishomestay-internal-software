import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { assets, facilities, rooms, shortTermCashTransactions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, NotFoundError, type AccessContext, type Permission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import {
  allocatePurchase,
  createPurchase,
  deletePurchase,
  deletePurchaseSpend,
  getPurchaseDetail,
  listPurchases,
  receivePurchase,
  spendOnPurchase,
} from '@/modules/purchasing'
import { listCashFundOverview } from '@/modules/short-term/server/cash-fund/service'
import { createTestDb } from '../helpers/db'

const USER = '00000000-0000-4000-8000-000000000021'
const ctxOf = (perms: Permission[], facilityIds: string[]): AccessContext => ({
  userId: USER,
  email: 'u@siris.vn',
  fullName: 'Lan',
  permissions: new Set(perms),
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

describe('mua hàng gắn tài sản', () => {
  let db: DB
  let fa: string
  let fb: string
  let room: string

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: USER, email: 'u@siris.vn', fullName: 'Lan' })
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
    room = (await db.insert(rooms).values({ facilityId: fa, code: '201' }).returning())[0].id
  })

  const balance = async () => (await listCashFundOverview(db, ctxOf(['short_term_cash'], [fa]))).summary.currentBalance

  it('luồng đủ: tạo, cọc, thanh toán, nhập kho, phân bổ', async () => {
    const buyer = ctxOf(['assets'], [fa])
    const start = await balance()
    const { assetId } = await createPurchase(db, buyer, {
      name: 'Máy lạnh Daikin',
      facilityId: fa,
      quantity: 2,
      expectedPrice: 12_000_000,
    })
    await spendOnPurchase(db, buyer, { assetId, purchaseKind: 'deposit', amount: 5_000_000, occurredOn: '2026-11-20' })
    await spendOnPurchase(db, buyer, { assetId, purchaseKind: 'payment', amount: 3_000_000, occurredOn: '2026-11-25' })
    await receivePurchase(db, buyer, { assetId, receivedOn: '2026-11-27' })
    await allocatePurchase(db, buyer, { assetId, to: { kind: 'room', id: room } })
    expect(start - (await balance())).toBe(8_000_000)
    const [asset] = await db.select().from(assets).where(eq(assets.id, assetId))
    expect(asset.locationKind).toBe('room')
    expect(asset.locationId).toBe(room)
    const detail = await getPurchaseDetail(db, buyer, assetId)
    expect(detail.events.map((e) => e.type).sort()).toEqual(
      ['allocated', 'created', 'deposit', 'payment', 'received'].sort(),
    )
    expect(detail.item.quantity).toBe(2)
    expect(detail.item.summary.remaining).toBe(4_000_000)
    expect(detail.item.status).toBe('allocated')
  })

  it('người chỉ có quyền Tài sản không đọc được quỹ; cơ sở khác bị chặn', async () => {
    const buyer = ctxOf(['assets'], [fa])
    await expect(listCashFundOverview(db, buyer)).rejects.toThrow(ForbiddenError)
    await expect(createPurchase(db, buyer, { name: 'Nệm', facilityId: fb })).rejects.toThrow(NotFoundError)
  })

  it('xoá khoản chi trả lại số dư quỹ và xoá dòng lịch sử', async () => {
    const buyer = ctxOf(['assets', 'assets_delete'], [fa])
    const start = await balance()
    const { assetId } = await createPurchase(db, buyer, { name: 'Nệm', facilityId: fa, expectedPrice: 3_500_000 })
    const cash = await spendOnPurchase(db, buyer, {
      assetId,
      purchaseKind: 'deposit',
      amount: 1_000_000,
      occurredOn: '2026-11-20',
    })
    await deletePurchaseSpend(db, buyer, cash.id)
    expect(await balance()).toBe(start)
    expect(
      await db.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, cash.id)),
    ).toHaveLength(0)
    expect((await getPurchaseDetail(db, buyer, assetId)).events.map((e) => e.type)).toEqual(['created'])
  })

  it('xoá món hàng còn khoản chi bị chặn, hết khoản chi thì xoá được', async () => {
    const buyer = ctxOf(['assets', 'assets_delete'], [fa])
    const { assetId } = await createPurchase(db, buyer, { name: 'Nệm', facilityId: fa })
    const cash = await spendOnPurchase(db, buyer, {
      assetId,
      purchaseKind: 'deposit',
      amount: 500_000,
      occurredOn: '2026-11-20',
    })
    await expect(deletePurchase(db, buyer, assetId)).rejects.toThrow(ValidationError)
    await deletePurchaseSpend(db, buyer, cash.id)
    await deletePurchase(db, buyer, assetId)
    expect(await listPurchases(db, buyer)).toHaveLength(0)
  })

  it('nhập kho khi chưa trả đủ được; phân bổ khi chưa nhập kho thì lỗi', async () => {
    const buyer = ctxOf(['assets'], [fa])
    const { assetId } = await createPurchase(db, buyer, { name: 'Nệm', facilityId: fa, expectedPrice: 3_500_000 })
    await expect(allocatePurchase(db, buyer, { assetId, to: { kind: 'room', id: room } })).rejects.toThrow(
      ValidationError,
    )
    await spendOnPurchase(db, buyer, { assetId, purchaseKind: 'deposit', amount: 1_000_000, occurredOn: '2026-11-20' })
    await receivePurchase(db, buyer, { assetId, receivedOn: '2026-11-27' })
    expect((await listPurchases(db, buyer, { status: 'received' }))[0].summary.remaining).toBe(2_500_000)
  })
})
