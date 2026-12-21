import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, shortTermCashCategories, shortTermCashTransactions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, NotFoundError, type AccessContext, type Permission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import { eq } from 'drizzle-orm'
import {
  deleteAssetPurchaseCash,
  recordAssetPurchaseCash,
  updateAssetPurchaseCash,
} from '@/modules/short-term/server/cash-fund/asset-purchase'
import {
  createCashTransaction,
  deleteCashTransaction,
  listCashFundOverview,
  listCashLinkHistory,
  reimburseStaffAdvances,
  updateCashTransaction,
} from '@/modules/short-term/server/cash-fund/service'
import { createTestDb } from '../helpers/db'

const USER = '00000000-0000-4000-8000-000000000011'
const ctxOf = (perms: Permission[], facilityIds: string[]): AccessContext => ({
  userId: USER,
  email: 'u@siris.vn',
  fullName: 'U',
  permissions: new Set(perms),
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

describe('chi mua hàng từ quỹ tiền mặt', () => {
  let db: DB
  let fa: string
  let fb: string
  const purchaseId = crypto.randomUUID()

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values({ id: USER, email: 'u@siris.vn', fullName: 'U' })
    fa = (await db.insert(facilities).values({ code: 'A', name: 'A' }).returning())[0].id
    fb = (await db.insert(facilities).values({ code: 'B', name: 'B' }).returning())[0].id
  })

  const spend = (ctx: AccessContext, facilityId = fa, amount = 5_000_000) =>
    recordAssetPurchaseCash(db, ctx, {
      purchaseId,
      facilityId,
      purchaseKind: 'deposit',
      amount,
      occurredOn: '2026-11-20',
      note: '',
      assetLabel: 'Máy lạnh',
    })

  const categoryOf = async (linkType: 'incident' | 'purchase') =>
    (await db.select().from(shortTermCashCategories).where(eq(shortTermCashCategories.linkType, linkType)))[0]

  it('người chỉ có quyền Mua hàng chi được và số dư quỹ giảm đúng', async () => {
    const buyer = ctxOf(['purchasing'], [fa])
    const before = (await listCashFundOverview(db, ctxOf(['short_term_cash'], [fa]))).summary.currentBalance
    const row = await spend(buyer)
    expect(row.kind).toBe('cash_out')
    expect(row.purchaseKind).toBe('deposit')
    expect(row.purchaseId).toBe(purchaseId)
    const after = (await listCashFundOverview(db, ctxOf(['short_term_cash'], [fa]))).summary.currentBalance
    expect(before - after).toBe(5_000_000)
    await expect(listCashFundOverview(db, buyer)).rejects.toThrow(ForbiddenError)
  })

  it('cơ sở ngoài phạm vi bị chặn', async () => {
    await expect(spend(ctxOf(['purchasing'], [fa]), fb)).rejects.toThrow(NotFoundError)
  })

  it('số tiền không dương bị từ chối', async () => {
    await expect(spend(ctxOf(['purchasing'], [fa]), fa, 0)).rejects.toThrow(ValidationError)
  })

  it('màn quỹ chung không sửa hay xoá được khoản chi mua hàng', async () => {
    const row = await spend(ctxOf(['purchasing'], [fa]))
    const cash = ctxOf(['short_term_cash', 'short_term_cash_delete'], [fa])
    await expect(deleteCashTransaction(db, cash, row.id)).rejects.toThrow(ValidationError)
    await expect(
      updateCashTransaction(db, cash, row.id, {
        kind: 'cash_out',
        amount: 1,
        occurredOn: '2026-11-20',
        facilityId: fa,
        categoryId: row.categoryId,
        note: '',
      }),
    ).rejects.toThrow(ValidationError)
    expect(
      await db.select().from(shortTermCashTransactions).where(eq(shortTermCashTransactions.id, row.id)),
    ).toHaveLength(1)
  })

  it('xoá khoản chi cần quyền Xoá Mua hàng và trả lại số dư', async () => {
    const row = await spend(ctxOf(['purchasing'], [fa]))
    await expect(deleteAssetPurchaseCash(db, ctxOf(['purchasing'], [fa]), row.id)).rejects.toThrow(ForbiddenError)
    const before = (await listCashFundOverview(db, ctxOf(['short_term_cash'], [fa]))).summary.currentBalance
    await deleteAssetPurchaseCash(db, ctxOf(['purchasing', 'purchasing_delete'], [fa]), row.id)
    const after = (await listCashFundOverview(db, ctxOf(['short_term_cash'], [fa]))).summary.currentBalance
    expect(after - before).toBe(5_000_000)
  })

  it('nhân viên ứng mua hàng: không trừ quỹ, hoàn rồi thì không sửa hay xoá được', async () => {
    const buyer = ctxOf(['purchasing', 'purchasing_delete'], [fa])
    const cash = ctxOf(['short_term_cash'], [fa])
    const before = (await listCashFundOverview(db, cash)).summary.currentBalance
    const row = await recordAssetPurchaseCash(db, buyer, {
      purchaseId,
      facilityId: fa,
      purchaseKind: 'payment',
      amount: 400_000,
      occurredOn: '2026-11-20',
      assetLabel: 'Máy lạnh',
      advancedByUserId: USER,
    })
    expect(row).toMatchObject({ kind: 'staff_advance', advancedByUserId: USER, purchaseId })
    expect((await listCashFundOverview(db, cash)).summary.currentBalance).toBe(before)
    await reimburseStaffAdvances(db, cash, {
      ids: [row.id],
      reimbursedOn: '2026-11-21',
      reimbursementMethod: 'external',
    })
    await expect(deleteAssetPurchaseCash(db, buyer, row.id)).rejects.toThrow('đã hoàn')
  })

  it('khoản nhân viên ứng gắn được sự cố', async () => {
    const repair = await categoryOf('incident')
    const incidentId = crypto.randomUUID()
    const row = await createCashTransaction(db, ctxOf(['short_term_cash'], [fa]), {
      kind: 'staff_advance',
      amount: 300_000,
      occurredOn: '2026-11-20',
      facilityId: fa,
      categoryId: repair.id,
      incidentId,
      advancedByUserId: USER,
      note: '',
    })
    expect(row.incidentId).toBe(incidentId)
  })

  it('sửa số tiền và loại ở màn mua hàng', async () => {
    const buyer = ctxOf(['purchasing'], [fa])
    const row = await spend(buyer)
    const upd = await updateAssetPurchaseCash(db, buyer, row.id, {
      purchaseKind: 'payment',
      amount: 7_000_000,
      occurredOn: '2026-11-21',
      note: 'trả đủ',
    })
    expect(upd.amount).toBe(7_000_000)
    expect(upd.purchaseKind).toBe('payment')
  })

  it('chi Sửa chữa gắn được sự cố; nội dung khác thì bỏ qua sự cố', async () => {
    const cash = ctxOf(['short_term_cash'], [fa])
    const repair = await categoryOf('incident')
    const incidentId = crypto.randomUUID()
    const row = await createCashTransaction(db, cash, {
      kind: 'cash_out',
      amount: 200_000,
      occurredOn: '2026-11-20',
      facilityId: fa,
      categoryId: repair.id,
      incidentId,
      note: 'Thay vòi nước',
    })
    expect(row.incidentId).toBe(incidentId)
    const other = (await db.select().from(shortTermCashCategories).where(eq(shortTermCashCategories.name, 'Khác')))[0]
    const plain = await createCashTransaction(db, cash, {
      kind: 'cash_out',
      amount: 50_000,
      occurredOn: '2026-11-20',
      facilityId: fa,
      categoryId: other.id,
      incidentId,
      note: '',
    })
    expect(plain.incidentId).toBeNull()
  })

  it('chi Mua sắm phải chọn món hàng, không đi đường chi chung', async () => {
    const cash = ctxOf(['short_term_cash'], [fa])
    const purchase = await categoryOf('purchase')
    await expect(
      createCashTransaction(db, cash, {
        kind: 'cash_out',
        amount: 100_000,
        occurredOn: '2026-11-20',
        facilityId: fa,
        categoryId: purchase.id,
        note: '',
      }),
    ).rejects.toThrow(ValidationError)
  })

  it('lịch sử chi theo món hàng lấy đủ mọi tháng', async () => {
    const buyer = ctxOf(['purchasing'], [fa])
    await spend(buyer)
    await recordAssetPurchaseCash(db, buyer, {
      purchaseId,
      facilityId: fa,
      purchaseKind: 'payment',
      amount: 1_000_000,
      occurredOn: '2026-10-05',
      note: 'đợt 2',
      assetLabel: 'Máy lạnh',
    })
    const history = await listCashLinkHistory(db, ctxOf(['short_term_cash'], [fa]), {
      incidentIds: [],
      assetIds: [purchaseId],
    })
    expect(history[purchaseId].map((r) => r.occurredOn)).toEqual(['2026-10-05', '2026-11-20'])
  })
})
