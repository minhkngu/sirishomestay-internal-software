import '@/modules/registrations'
import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { facilities, financeCashEntries, hrSalaryAdvances, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { payApprovedAdvance } from '@/modules/approvals/server/pay-advance'
import { getApprovals } from '@/modules/approvals'
import { addFinanceCashEntry, deleteFinanceCashEntry, getFinanceCash } from '@/modules/cashbook'
import { saveEmployee } from '@/modules/hr'
import {
  approveSalaryAdvance,
  deleteSalaryAdvance,
  requestSalaryAdvance,
  setSalaryAdvanceStatus,
  updateSalaryAdvance,
  listPayableAdvances,
} from '@/modules/hr-payroll'
import { addDays, todayVN } from '@/domain/dates'
import { createTestDb } from '../helpers/db'
import { MemoryStorage } from '@/modules/platform/server/storage/memory'

describe('chi khoản ứng lương từ trang Duyệt', () => {
  let db: DB, facilityId: string, employeeId: string
  let hr: AccessContext, payer: AccessContext, staff: AccessContext, reviewer: AccessContext

  async function user(name: string, permissions: Permission[]): Promise<AccessContext> {
    const userId = crypto.randomUUID()
    const email = `${userId}@test.invalid`
    await db.insert(userProfiles).values({ id: userId, email, fullName: name })
    return {
      userId,
      email,
      fullName: name,
      permissions: new Set(permissions),
      facilityIds: new Set([facilityId]),
      isAdmin: false,
    }
  }

  beforeEach(async () => {
    db = await createTestDb()
    facilityId = (await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning())[0]!.id
    hr = await user('Hà', ['hr', 'hr_payroll'])
    payer = await user('Kế toán', ['payments_pay'])
    reviewer = await user('Duyệt', ['hr_advance_approve'])
    staff = await user('Nhân viên', [])
    employeeId = (
      await saveEmployee(db, hr, {
        fullName: 'Nhân viên',
        group: 'customer_service',
        startDate: '2026-01-01',
        userProfileId: staff.userId,
      })
    ).id
  })

  const approved = async () => {
    const { id } = await requestSalaryAdvance(db, staff, {
      amount: '2000000',
      paidOn: addDays(todayVN(), 2),
      method: 'cash',
      reason: 'Việc gia đình',
    })
    await approveSalaryAdvance(db, reviewer, id)
    return id
  }
  const topup = (amount: number) =>
    addFinanceCashEntry(db, payer, { kind: 'topup', amount, occurredOn: todayVN(), note: '' })
  const statusOf = async (id: string) =>
    (await db.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, id)))[0]!.status
  const pay = (ctx: AccessContext, id: string, source = 'finance_cash') =>
    payApprovedAdvance(db, ctx, { id, source, paidOn: todayVN() })

  it('kế toán chỉ có quyền chi trừ đúng Quỹ kế toán; trang Duyệt không giao việc chi', async () => {
    const id = await approved()
    await topup(3_000_000)
    expect((await getApprovals(db, payer)).todo).toHaveLength(0)

    await pay(payer, id)
    expect(await statusOf(id)).toBe('paid')
    const book = await getFinanceCash(db, payer)
    expect(book.balance).toBe(1_000_000)
    expect(book.rows[0]).toMatchObject({ kind: 'advance', advanceId: id, amount: 2_000_000 })
    expect((await getApprovals(db, payer)).history).toMatchObject([{ id, stateLabel: 'Đã duyệt' }])
    await expect(deleteFinanceCashEntry(db, payer, book.rows[0]!.id)).rejects.toThrow('Ứng lương')
  })

  it('Đề nghị chi liệt kê khoản chờ chi cho người được chi; chi xong thì rời danh sách', async () => {
    const id = await approved()
    await topup(3_000_000)
    expect(await listPayableAdvances(db, payer)).toMatchObject([{ id, amount: 2_000_000, method: 'cash' }])
    expect(await listPayableAdvances(db, reviewer)).toEqual([])

    await pay(payer, id)
    expect(await listPayableAdvances(db, payer)).toEqual([])
  })

  it('quỹ thiếu tiền: khoản ứng và số dư giữ nguyên', async () => {
    const id = await approved()
    await topup(1_000_000)
    await expect(pay(payer, id)).rejects.toThrow('không đủ')
    expect(await statusOf(id)).toBe('pending')
    expect((await getFinanceCash(db, payer)).balance).toBe(1_000_000)
  })

  it('bấm chi hai lần chỉ trừ quỹ một khoản', async () => {
    const id = await approved()
    await topup(5_000_000)
    await pay(hr, id)
    await expect(pay(hr, id)).rejects.toThrow('đã được chi')
    expect(await db.select().from(financeCashEntries)).toHaveLength(2)
  })

  it('chuyển khoản và tiền mặt ngoài quỹ không đụng Quỹ kế toán', async () => {
    const id = await approved()
    await pay(payer, id, 'transfer')
    const [row] = await db.select().from(hrSalaryAdvances).where(eq(hrSalaryAdvances.id, id))
    expect(row).toMatchObject({ status: 'paid', method: 'transfer', paidOn: todayVN() })
    expect(await db.select().from(financeCashEntries)).toHaveLength(0)
  })

  it('người chỉ duyệt không chi được và thấy đơn đã duyệt ở Lịch sử', async () => {
    const id = await approved()
    await expect(pay(reviewer, id, 'transfer')).rejects.toThrow()
    const { todo, history } = await getApprovals(db, reviewer)
    expect(todo).toHaveLength(0)
    expect(history).toMatchObject([{ id, state: 'done', stateLabel: 'Đã duyệt' }])
  })

  it('đã trừ quỹ thì không sửa số tiền; chuyển về chờ chi hoặc xoá thì hoàn quỹ', async () => {
    const id = await approved()
    await topup(5_000_000)
    await pay(hr, id)
    await expect(
      updateSalaryAdvance(db, hr, { id, employeeId, paidOn: todayVN(), amount: '1000000', method: 'cash' }),
    ).rejects.toThrow('Quỹ kế toán')

    await setSalaryAdvanceStatus(db, hr, { id, status: 'pending' })
    expect((await getFinanceCash(db, payer)).balance).toBe(5_000_000)

    await pay(hr, id)
    await deleteSalaryAdvance(db, hr, new MemoryStorage(), id)
    expect((await getFinanceCash(db, payer)).balance).toBe(5_000_000)
  })
})
