import { beforeEach, describe, expect, it } from 'vitest'
import { userProfiles } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import {
  addFinanceCashEntry,
  deleteFinanceCashEntry,
  getFinanceCash,
  spendFinanceCash,
} from '@/modules/cashbook/server/finance-cash/service'
import { createTestDb } from '../helpers/db'

describe('sổ tiền mặt của tài chính', () => {
  let db: DB
  let finance: AccessContext, staff: AccessContext

  async function user(name: string, permissions: Permission[]): Promise<AccessContext> {
    const userId = crypto.randomUUID()
    const email = `${userId}@test.invalid`
    await db.insert(userProfiles).values({ id: userId, email, fullName: name })
    return { userId, email, fullName: name, permissions: new Set(permissions), facilityIds: new Set(), isAdmin: false }
  }
  const entry = (kind: 'topup' | 'withdraw', amount: number, occurredOn = '2026-12-01') => ({
    kind,
    amount,
    occurredOn,
    note: '',
  })
  const spend = (amount: number, occurredOn = '2026-12-03') =>
    spendFinanceCash(db, finance, {
      amount,
      occurredOn,
      requestId: crypto.randomUUID(),
      requestCode: 'YC-0001',
      note: 'Sửa máy lạnh',
    })

  beforeEach(async () => {
    db = await createTestDb()
    finance = await user('Tài chính', ['payments_pay'])
    staff = await user('Nhân viên', ['payments'])
  })

  it('số dư = nạp - rút - chi, mỗi dòng kèm số dư sau nó, mới nhất trước', async () => {
    await addFinanceCashEntry(db, finance, entry('topup', 5_000_000))
    await spend(1_200_000)
    await addFinanceCashEntry(db, finance, entry('withdraw', 300_000, '2026-12-05'))
    const book = await getFinanceCash(db, finance)
    expect(book).toMatchObject({ balance: 3_500_000, totalIn: 5_000_000, totalOut: 1_500_000 })
    expect(book.rows.map((r) => [r.kind, r.balanceAfter])).toEqual([
      ['withdraw', 3_500_000],
      ['payment', 3_800_000],
      ['topup', 5_000_000],
    ])
  })

  it('rút hoặc chi vượt số dư thì từ chối và không ghi gì', async () => {
    await addFinanceCashEntry(db, finance, entry('topup', 1_000_000))
    await expect(addFinanceCashEntry(db, finance, entry('withdraw', 1_000_001))).rejects.toThrow(/không đủ/)
    await expect(spend(1_000_001)).rejects.toThrow(/Sổ tiền mặt không đủ: còn 1.000.000/)
    expect((await getFinanceCash(db, finance)).rows).toHaveLength(1)
    await spend(1_000_000)
    expect((await getFinanceCash(db, finance)).balance).toBe(0)
  })

  it('số tiền phải là số nguyên dương', async () => {
    await expect(addFinanceCashEntry(db, finance, entry('topup', 0))).rejects.toThrow()
    await expect(addFinanceCashEntry(db, finance, entry('topup', -5))).rejects.toThrow()
    await expect(addFinanceCashEntry(db, finance, entry('topup', 1.5))).rejects.toThrow()
  })

  it('xoá dòng nhập tay nhầm; dòng chi phiếu không xoá được; xoá dòng nạp đã tiêu thì từ chối', async () => {
    const topup = await addFinanceCashEntry(db, finance, entry('topup', 1_000_000))
    const spent = await spend(400_000)
    await expect(deleteFinanceCashEntry(db, finance, spent.id)).rejects.toThrow(/không xoá được/)
    await expect(deleteFinanceCashEntry(db, finance, topup.id)).rejects.toThrow(/số dư âm/)
    const extra = await addFinanceCashEntry(db, finance, entry('topup', 200_000))
    await deleteFinanceCashEntry(db, finance, extra.id)
    expect((await getFinanceCash(db, finance)).balance).toBe(600_000)
  })

  it('cần quyền Chi tiền để xem và ghi; quản trị luôn được', async () => {
    await expect(getFinanceCash(db, staff)).rejects.toThrow()
    await expect(addFinanceCashEntry(db, staff, entry('topup', 1000))).rejects.toThrow()
    const boss = { ...(await user('Quản trị', [])), isAdmin: true }
    await addFinanceCashEntry(db, boss, entry('topup', 1000))
    expect((await getFinanceCash(db, boss)).balance).toBe(1000)
  })
})
