import { beforeEach, describe, expect, it } from 'vitest'
import {
  auditLogs,
  facilities,
  hrEmployees,
  rooms,
  shortTermCashTransactions,
  shortTermGuestCreditUsages,
  userFacilities,
  userPermissions,
  userProfiles,
} from '@/db'
import type { DB } from '@/db/client'
import { ForbiddenError, NotFoundError, type AccessContext } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import {
  collectBoxCash,
  createCashCategory,
  createCashTransaction,
  createGuestCredit,
  deleteCashTransaction,
  deleteGuestCreditUsage,
  listCashCategories,
  listCashFundOverview,
  listCashFundStaff,
  listGuestCredits,
  reimburseStaffAdvance,
  reimburseStaffAdvances,
  returnCashChange,
  undoReimburseStaffAdvance,
  undoReturnCashChange,
  updateCashCategory,
  updateCashTransaction,
  applyGuestCredit,
  updateGuestCredit,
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

  it('mục cố định gắn sự cố, mua hàng không sửa hay ngừng dùng được', async () => {
    const linked = (await listCashCategories(db, adminCtx())).find((c) => c.linkType)!
    await expect(updateCashCategory(db, adminCtx(), linked.id, { isActive: false })).rejects.toThrow(ValidationError)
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

    // 7. Rút khỏi quỹ 1.000.000 -> còn 4.550.000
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

  it('xử lý tiền trong hộp (in_box) và thối tiền cho khách (từ hộp / từ quỹ / NV ứng)', async () => {
    const cats = await listCashCategories(db, adminCtx())
    const inCat = cats.find((c) => c.direction === 'in')!

    // 1. Khách bỏ 500k vào hộp, cần thối 100k -> quỹ chưa đổi, hộp = 500k, chờ thối = 100k
    const tx1 = await createCashTransaction(db, staffCtx([f1]), {
      kind: 'cash_in',
      amount: 500_000,
      occurredOn: '2026-11-28',
      facilityId: f1,
      categoryId: inCat.id,
      fundStatus: 'in_box',
      changeDueAmount: 100_000,
    })

    let ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(0)
    expect(ov.summary.inBoxTotal).toBe(500_000)
    expect(ov.summary.pendingChangeTotal).toBe(100_000)

    // Nộp từ hộp vào quỹ & trừ luôn tiền thối -> quỹ +400k, hộp 0, chờ thối 0
    await collectBoxCash(db, adminCtx(), tx1.id, {
      collectedOn: '2026-11-28',
      deductChangeFromBox: true,
    })
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(400_000)
    expect(ov.summary.inBoxTotal).toBe(0)
    expect(ov.summary.pendingChangeTotal).toBe(0)

    // 2. Khách bỏ 500k vào hộp, cần thối 100k -> NV ứng tiền thối -> tự tạo khoản staff_advance
    const tx2 = await createCashTransaction(db, staffCtx([f1]), {
      kind: 'cash_in',
      amount: 500_000,
      occurredOn: '2026-11-28',
      facilityId: f1,
      categoryId: inCat.id,
      fundStatus: 'in_box',
      changeDueAmount: 100_000,
    })

    const returned = await returnCashChange(db, staffCtx([f1]), tx2.id, {
      method: 'staff_advance',
      staffUserId: STAFF_ID,
      returnedOn: '2026-11-28',
    })
    expect(returned.changeReturnAdvanceTxId).toBeTruthy()

    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.pendingAdvanceTotal).toBe(100_000)
    expect(ov.summary.pendingChangeTotal).toBe(0)

    // Nộp 500k từ hộp vào quỹ -> quỹ +500k = 900k
    await collectBoxCash(db, adminCtx(), tx2.id, { collectedOn: '2026-11-28' })
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(900_000)

    // Huỷ thối -> xoá luôn khoản staff_advance liên kết
    await undoReturnCashChange(db, adminCtx(), tx2.id)
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.pendingAdvanceTotal).toBe(0)
    expect(ov.summary.pendingChangeTotal).toBe(100_000)

    // Thối từ quỹ tiền mặt -> trừ 100k còn 800k
    await returnCashChange(db, adminCtx(), tx2.id, {
      method: 'cash_fund',
      returnedOn: '2026-11-28',
    })
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(800_000)
    expect(ov.summary.pendingChangeTotal).toBe(0)
  })

  it('theo dõi tiền dư của khách (chuyển khoản dư & tiền thối giữ lại) và trừ nhiều lần', async () => {
    const cats = await listCashCategories(db, adminCtx())
    const inCat = cats.find((c) => c.direction === 'in')!

    // 1. Khách chuyển khoản dư 300k (không cần gắn toà) -> quỹ tiền mặt giữ nguyên 0đ
    const c1 = await createGuestCredit(db, staffCtx([f1]), {
      guestName: 'Chị Hoa',
      guestContact: '0901234567',
      source: 'bank_transfer',
      originalAmount: 300_000,
      occurredOn: '2026-11-28',
      note: 'Chuyển khoản dư để dành lần sau',
    })
    let credits = await listGuestCredits(db, staffCtx([f1]))
    expect(credits).toHaveLength(1)
    expect(credits[0].remainingAmount).toBe(300_000)
    let ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(0)

    // Dùng một phần 120k -> còn 180k, quỹ tiền mặt vẫn 0đ
    await applyGuestCredit(db, staffCtx([f1]), c1.id, {
      kind: 'apply',
      amount: 120_000,
      usedOn: '2026-11-28',
      note: 'Trừ tiền phòng đợt 2',
    })
    credits = await listGuestCredits(db, staffCtx([f1]))
    expect(credits[0].remainingAmount).toBe(180_000)

    // Hoàn 180k còn lại bằng tiền mặt từ quỹ -> còn 0đ, quỹ -180k
    const u2 = await applyGuestCredit(db, staffCtx([f1]), c1.id, {
      kind: 'refund_cash',
      amount: 180_000,
      usedOn: '2026-11-28',
    })
    credits = await listGuestCredits(db, staffCtx([f1]))
    expect(credits[0].remainingAmount).toBe(0)
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(-180_000)

    // Xoá lần hoàn tiền mặt -> trả lại 180k số dư khách & xoá phiếu chi quỹ
    await deleteGuestCreditUsage(db, adminCtx(), u2.id)
    credits = await listGuestCredits(db, staffCtx([f1]))
    expect(credits[0].remainingAmount).toBe(180_000)
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(0)

    // 2. Thu tiền mặt 500k (đã vào quỹ), tiền thối 100k giữ lại cho khách
    const tx = await createCashTransaction(db, staffCtx([f1]), {
      kind: 'cash_in',
      amount: 500_000,
      occurredOn: '2026-11-28',
      facilityId: f1,
      categoryId: inCat.id,
      fundStatus: 'in_fund',
      changeDueAmount: 100_000,
    })
    const ret = await returnCashChange(db, staffCtx([f1]), tx.id, {
      method: 'guest_credit',
      guestName: 'Anh Nam',
      returnedOn: '2026-11-28',
    })
    expect(ret.changeReturnCreditId).toBeTruthy()
    ov = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(ov.summary.currentBalance).toBe(500_000)

    // Huỷ thối -> xoá luôn khoản tiền dư liên kết
    await undoReturnCashChange(db, adminCtx(), tx.id)
    credits = await listGuestCredits(db, staffCtx([f1]))
    expect(credits.some((c) => c.id === ret.changeReturnCreditId)).toBe(false)
  })

  it('sửa khoản tiền dư: không cho số tiền nhỏ hơn phần đã dùng', async () => {
    const c = await createGuestCredit(db, staffCtx([f1]), {
      guestName: 'Chị Hoa',
      guestContact: '0901234567',
      source: 'bank_transfer',
      originalAmount: 300_000,
      occurredOn: '2026-11-28',
    })
    await applyGuestCredit(db, staffCtx([f1]), c.id, { kind: 'apply', amount: 120_000, usedOn: '2026-11-28' })
    const base = { guestName: 'Chị Hoa B', guestContact: '', occurredOn: '2026-11-29', note: 'Đã sửa' }
    await expect(updateGuestCredit(db, staffCtx([f1]), c.id, { ...base, originalAmount: 100_000 })).rejects.toThrow(
      ValidationError,
    )
    const row = await updateGuestCredit(db, staffCtx([f1]), c.id, { ...base, originalAmount: 250_000 })
    expect(row).toMatchObject({ guestName: 'Chị Hoa B', originalAmount: 250_000, occurredOn: '2026-11-29' })
  })
  it('tiền có 500.000, dùng 150.000 rồi gỡ lần dùng trở lại 500.000', async () => {
    const credit = await createGuestCredit(db, staffCtx([f1]), {
      guestName: 'Khách',
      source: 'bank_transfer',
      originalAmount: 500000,
      occurredOn: '2026-11-28',
    })
    const usage = await applyGuestCredit(db, staffCtx([f1]), credit.id, {
      kind: 'apply',
      amount: 150000,
      usedOn: '2026-11-28',
    })
    expect((await listGuestCredits(db, adminCtx())).find((row) => row.id === credit.id)?.remainingAmount).toBe(350000)
    await expect(
      applyGuestCredit(db, staffCtx([f1]), credit.id, { kind: 'apply', amount: 350001, usedOn: '2026-11-28' }),
    ).rejects.toThrow(ValidationError)
    await deleteGuestCreditUsage(db, adminCtx(), usage.id)
    expect((await listGuestCredits(db, adminCtx())).find((row) => row.id === credit.id)?.remainingAmount).toBe(500000)
  })

  it('lỗi trước commit hoàn tác cả lần dùng, phiếu chi và nhật ký', async () => {
    await listCashCategories(db, adminCtx())
    const credit = await createGuestCredit(db, staffCtx([f1]), {
      guestName: 'Khách',
      source: 'bank_transfer',
      originalAmount: 500000,
      occurredOn: '2026-11-28',
    })
    const before = await db.select().from(auditLogs)
    const failing = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop === 'transaction')
          return async (fn: (tx: DB) => Promise<unknown>) =>
            target.transaction(async (tx) => {
              await fn(tx as unknown as DB)
              throw new Error('Lỗi thử trước commit')
            })
        return Reflect.get(target, prop, receiver)
      },
    })
    await expect(
      applyGuestCredit(failing, staffCtx([f1]), credit.id, {
        kind: 'refund_cash',
        amount: 150000,
        usedOn: '2026-11-28',
      }),
    ).rejects.toThrow('Lỗi thử trước commit')
    expect(await db.select().from(shortTermGuestCreditUsages)).toHaveLength(0)
    expect(await db.select().from(shortTermCashTransactions)).toHaveLength(0)
    expect(await db.select().from(auditLogs)).toHaveLength(before.length)
    expect((await listGuestCredits(db, adminCtx())).find((row) => row.id === credit.id)?.remainingAmount).toBe(500000)
  })

  it('ghi khoản ứng cho nhân viên chưa có tài khoản và tách riêng từng người ở danh sách chờ hoàn', async () => {
    const [outCat] = (await listCashCategories(db, adminCtx())).filter((c) => c.direction === 'out' && !c.linkType)
    const people = await db
      .insert(hrEmployees)
      .values([
        { fullName: 'Buồng phòng A', group: 'housekeeping', startDate: '2026-01-01' },
        { fullName: 'Buồng phòng B', group: 'housekeeping', startDate: '2026-01-01' },
        { fullName: 'Đã nghỉ', group: 'housekeeping', startDate: '2025-01-01', endDate: '2025-12-31' },
      ])
      .returning()
    const options = (await listCashFundStaff(db, adminCtx())).map((item) => item.id)
    expect(options).toContain(`employee:${people[0].id}`)
    expect(options).not.toContain(`employee:${people[2].id}`)

    const advance = (employeeId: string) =>
      createCashTransaction(db, staffCtx([f1]), {
        kind: 'staff_advance',
        amount: 100_000,
        occurredOn: '2026-11-15',
        facilityId: f1,
        categoryId: outCat.id,
        advancedByEmployeeId: employeeId,
      })
    const row = await advance(people[0].id)
    await advance(people[1].id)
    expect(row).toMatchObject({ advancedByUserId: null, advancedByEmployeeId: people[0].id })
    await expect(advance(people[2].id)).rejects.toThrow(ValidationError)

    const overview = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(overview.summary.pendingByStaff.map((item) => item.fullName).sort()).toEqual([
      'Buồng phòng A',
      'Buồng phòng B',
    ])
  })

  it('hoàn nhiều khoản ứng một lượt, một khoản lỗi thì không khoản nào đổi', async () => {
    const [outCat] = (await listCashCategories(db, adminCtx())).filter((c) => c.direction === 'out' && !c.linkType)
    const advance = () =>
      createCashTransaction(db, staffCtx([f1]), {
        kind: 'staff_advance',
        amount: 100_000,
        occurredOn: '2026-11-15',
        facilityId: f1,
        categoryId: outCat.id,
        advancedByUserId: STAFF_ID,
      })
    const first = await advance()
    const second = await advance()
    await reimburseStaffAdvance(db, adminCtx(), second.id, { reimbursementMethod: 'external' })

    await expect(
      reimburseStaffAdvances(db, adminCtx(), { ids: [first.id, second.id], reimbursementMethod: 'external' }),
    ).rejects.toThrow(ValidationError)
    let overview = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(overview.summary.pendingAdvanceCount).toBe(1)

    const third = await advance()
    expect(
      await reimburseStaffAdvances(db, adminCtx(), { ids: [first.id, third.id], reimbursementMethod: 'cash_fund' }),
    ).toBe(2)
    overview = await listCashFundOverview(db, adminCtx(), { month: '2026-11' })
    expect(overview.summary.pendingAdvanceCount).toBe(0)
  })
})
