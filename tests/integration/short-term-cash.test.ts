import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, rooms, userFacilities, userPermissions, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, NotFoundError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import {
  createCashCategory,
  createCashTransaction,
  deleteCashTransaction,
  listCashCategories,
  listCashFundOverview,
  reimburseStaffAdvance,
  undoReimburseStaffAdvance,
  updateCashCategory,
  updateCashTransaction,
} from '@/modules/short-term/server/cash-fund/service'
import { createTestDb } from '../helpers/db'

const ADMIN_ID = '00000000-0000-4000-8000-000000000001'
const STAFF_ID = '00000000-0000-4000-8000-000000000002'
const OUTSIDER_ID = '00000000-0000-4000-8000-000000000003'

const adminCtx = (): AccessContext => ({
  userId: ADMIN_ID,
  email: 'admin@siris.vn',
  fullName: 'Quản lý',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
})

const staffCtx = (facilityIds: string[]): AccessContext => ({
  userId: STAFF_ID,
  email: 'staff@siris.vn',
  fullName: 'Lễ tân',
  permissions: new Set(['short_term_cash']),
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

const outsiderCtx = (facilityIds: string[]): AccessContext => ({
  userId: OUTSIDER_ID,
  email: 'outsider@siris.vn',
  fullName: 'Khác',
  permissions: new Set(['short_term_guests']),
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

describe('short-term cash fund integration', () => {
  let db: DB
  let f1: string
  let f2: string
  let r1: string

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(userProfiles).values([
      { id: ADMIN_ID, email: 'admin@siris.vn', fullName: 'Quản lý' },
      { id: STAFF_ID, email: 'staff@siris.vn', fullName: 'Lễ tân' },
      { id: OUTSIDER_ID, email: 'outsider@siris.vn', fullName: 'Khác' },
    ])
    const [fac1] = await db.insert(facilities).values({ code: 'S1', name: 'Toà 1' }).returning()
    const [fac2] = await db.insert(facilities).values({ code: 'S2', name: 'Toà 2' }).returning()
    f1 = fac1.id
    f2 = fac2.id
    const [rm1] = await db.insert(rooms).values({ facilityId: f1, code: '101' }).returning()
    r1 = rm1.id
    await db.insert(userFacilities).values({ userId: STAFF_ID, facilityId: f1 })
    await db.insert(userPermissions).values({ userId: STAFF_ID, permission: 'short_term_cash' })
  })

  it('có sẵn nội dung thu/chi mặc định và kiểm tra phân quyền danh mục', async () => {
    const seeded = await listCashCategories(db, staffCtx([f1]))
    expect(seeded.filter((c) => c.direction === 'in').length).toBeGreaterThanOrEqual(4)
    expect(seeded.filter((c) => c.direction === 'out').length).toBeGreaterThanOrEqual(3)

    await expect(listCashCategories(db, outsiderCtx([f1]))).rejects.toThrow(ForbiddenError)
    await expect(createCashCategory(db, staffCtx([f1]), { direction: 'in', name: 'Thu mới' })).rejects.toThrow(
      ForbiddenError,
    )

    const created = await createCashCategory(db, adminCtx(), { direction: 'in', name: 'Thu mới' })
    expect(created.name).toBe('Thu mới')

    const updated = await updateCashCategory(db, adminCtx(), created.id, { isActive: false })
    expect(updated.isActive).toBe(false)
  })

  it('kiểm tra đúng chiều nội dung thu/chi và phạm vi cơ sở', async () => {
    const cats = await listCashCategories(db, adminCtx())
    const inCat = cats.find((c) => c.direction === 'in')!
    const outCat = cats.find((c) => c.direction === 'out')!

    // Sai chiều nội dung
    await expect(
      createCashTransaction(db, staffCtx([f1]), {
        kind: 'cash_in',
        amount: 100_000,
        occurredOn: '2026-11-28',
        facilityId: f1,
        categoryId: outCat.id,
      }),
    ).rejects.toThrow(ValidationError)

    await expect(
      createCashTransaction(db, staffCtx([f1]), {
        kind: 'cash_out',
        amount: 100_000,
        occurredOn: '2026-11-28',
        facilityId: f1,
        categoryId: inCat.id,
      }),
    ).rejects.toThrow(ValidationError)

    // Ngoài cơ sở được cấp -> NotFoundError
    await expect(
      createCashTransaction(db, staffCtx([f1]), {
        kind: 'cash_in',
        amount: 100_000,
        occurredOn: '2026-11-28',
        facilityId: f2,
        categoryId: inCat.id,
      }),
    ).rejects.toThrow(NotFoundError)

    // Người không có quyền short_term_cash -> ForbiddenError
    await expect(listCashFundOverview(db, outsiderCtx([f1]))).rejects.toThrow(ForbiddenError)
  })

  it('tính đúng tồn quỹ qua nạp/rút, thu/chi, nhân viên ứng & hoàn ứng', async () => {
    const cats = await listCashCategories(db, adminCtx())
    const inCat = cats.find((c) => c.direction === 'in')!
    const outCat = cats.find((c) => c.direction === 'out')!

    // 1. Nạp quỹ 5.000.000
    await createCashTransaction(db, adminCtx(), {
      kind: 'fund_topup',
      amount: 5_000_000,
      occurredOn: '2026-11-01',
      note: 'Vốn đầu kỳ',
    })

    // 2. Thu tiền mặt 1.200.000 tại toà S1 phòng 101
    await createCashTransaction(db, staffCtx([f1]), {
      kind: 'cash_in',
      amount: 1_200_000,
      occurredOn: '2026-11-10',
      facilityId: f1,
      roomId: r1,
      categoryId: inCat.id,
    })

    // 3. Chi từ quỹ 200.000
    await createCashTransaction(db, staffCtx([f1]), {
      kind: 'cash_out',
      amount: 200_000,
      occurredOn: '2026-11-12',
      facilityId: f1,
      categoryId: outCat.id,
    })

    // 4. Nhân viên ứng 450.000 (không trừ quỹ)
    const adv = await createCashTransaction(db, staffCtx([f1]), {
      kind: 'staff_advance',
      amount: 450_000,
      occurredOn: '2026-11-15',
      facilityId: f1,
      categoryId: outCat.id,
      advancedByUserId: STAFF_ID,
      note: 'Hoàn tiền khách trả phòng sớm',
    })

    let ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(6_000_000)
    expect(ov.summary.pendingAdvanceTotal).toBe(450_000)

    // 5. Hoàn ngoài quỹ (chuyển khoản) -> tồn quỹ giữ nguyên 6.000.000
    await reimburseStaffAdvance(db, adminCtx(), adv.id, {
      reimbursementMethod: 'external',
      reimbursedOn: '2026-11-16',
    })
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(6_000_000)
    expect(ov.summary.pendingAdvanceTotal).toBe(0)

    // 6. Huỷ hoàn rồi hoàn từ quỹ tiền mặt -> trừ 450.000 còn 5.550.000
    await undoReimburseStaffAdvance(db, adminCtx(), adv.id)
    await reimburseStaffAdvance(db, adminCtx(), adv.id, {
      reimbursementMethod: 'cash_fund',
      reimbursedOn: '2026-11-17',
    })
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(5_550_000)

    // 7. Rút/nộp quỹ 1.000.000 -> còn 4.550.000
    const withdraw = await createCashTransaction(db, adminCtx(), {
      kind: 'fund_withdraw',
      amount: 1_000_000,
      occurredOn: '2026-11-20',
    })
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(4_550_000)

    // 8. Sửa & xoá giao dịch rút quỹ -> trả lại 5.550.000
    await updateCashTransaction(db, adminCtx(), withdraw.id, {
      kind: 'fund_withdraw',
      amount: 500_000,
      occurredOn: '2026-11-20',
    })
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(5_050_000)

    await deleteCashTransaction(db, adminCtx(), withdraw.id)
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(5_550_000)
  })
})
