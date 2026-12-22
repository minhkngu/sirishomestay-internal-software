import { beforeEach, describe, expect, it } from 'vitest'
import type { DB } from '@/db/client'
import { facilities, rooms } from '@/db'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import {
  addExpense,
  deleteExpense,
  listCashbook,
  listExpenseDetails,
  removeRequestExpenses,
  updateExpense,
} from '@/modules/cashbook/server/cashbook/service'
import { createTestDb } from '../helpers/db'

const context = (permissions: Permission[], facilityIds: string[], over: Partial<AccessContext> = {}) => ({
  userId: crypto.randomUUID(),
  email: 'test@example.com',
  fullName: 'Test',
  permissions: new Set(permissions),
  facilityIds: new Set(facilityIds),
  facilityCount: 2,
  isAdmin: false,
  ...over,
})

describe('khoản chi chung (không thuộc cơ sở)', () => {
  let db: DB, a: string, b: string, roomA: string
  const admin = () => context([], [], { isAdmin: true })
  const one = () => context(['cashbook', 'cashbook_delete'], [a])
  const all = () => context(['cashbook', 'cashbook_delete'], [a, b])
  const expense = (over: Record<string, unknown> = {}) => ({
    facilityId: null,
    category: 'other',
    date: '2026-12-10',
    amount: 900000,
    method: 'transfer',
    payee: 'Đối tác',
    note: 'Khoản chung',
    ...over,
  })

  beforeEach(async () => {
    db = await createTestDb()
    const [fa] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    const [fb] = await db.insert(facilities).values({ code: 'BT', name: 'Bình Thạnh' }).returning()
    a = fa.id
    b = fb.id
    const [room] = await db.insert(rooms).values({ facilityId: a, code: '301' }).returning()
    roomA = room.id
  })

  it('quản trị viên thêm được khoản chi chung', async () => {
    const row = await addExpense(db, admin(), expense())
    expect(row.facilityId).toBeNull()
  })

  it('người chỉ có một cơ sở không thêm được khoản chung', async () => {
    await expect(addExpense(db, one(), expense())).rejects.toBeInstanceOf(ForbiddenError)
  })

  it('người xem được tất cả toà (không phải quản trị) thêm, sửa, xoá được khoản chung', async () => {
    const ctx = all()
    const row = await addExpense(db, ctx, expense())
    const after = await updateExpense(db, ctx, row.id, expense({ amount: 1000000 }))
    expect(after.amount).toBe(1000000)
    await deleteExpense(db, ctx, row.id)
    const { rows } = await listCashbook(db, admin(), { month: '2026-12' })
    expect(rows.filter((r) => r.source === 'expense')).toHaveLength(0)
  })

  it('người một cơ sở không sửa hay xoá được khoản chung', async () => {
    const row = await addExpense(db, admin(), expense())
    await expect(updateExpense(db, one(), row.id, expense({ amount: 1 }))).rejects.toBeInstanceOf(Error)
    await expect(deleteExpense(db, one(), row.id)).rejects.toBeInstanceOf(Error)
  })

  it('sổ quỹ: quản trị viên và người xem tất cả toà thấy dòng chung, người một cơ sở không thấy', async () => {
    await addExpense(db, admin(), expense())
    await addExpense(db, admin(), expense({ facilityId: a, note: 'Của Thảo Điền' }))
    const common = (rows: { source: string; facilityId: string | null }[]) =>
      rows.filter((r) => r.source === 'expense' && r.facilityId === null).length
    expect(common((await listCashbook(db, admin(), { month: '2026-12' })).rows)).toBe(1)
    expect(common((await listCashbook(db, all(), { month: '2026-12' })).rows)).toBe(1)
    const mine = (await listCashbook(db, one(), { month: '2026-12' })).rows
    expect(common(mine)).toBe(0)
    expect(mine.filter((r) => r.source === 'expense')).toHaveLength(1)
  })

  it('lọc theo một cơ sở thì không hiện dòng chung, kể cả với người xem tất cả toà', async () => {
    await addExpense(db, admin(), expense())
    const { rows } = await listCashbook(db, all(), { month: '2026-12', facilityId: a })
    expect(rows.filter((r) => r.source === 'expense')).toHaveLength(0)
  })

  it('chi tiết khoản chi để sửa cũng theo cùng phạm vi', async () => {
    await addExpense(db, admin(), expense())
    expect(await listExpenseDetails(db, all(), '2026-12')).toHaveLength(1)
    expect(await listExpenseDetails(db, one(), '2026-12')).toHaveLength(0)
  })

  it('chọn phòng khi không có cơ sở bị từ chối', async () => {
    await expect(addExpense(db, admin(), expense({ roomId: roomA }))).rejects.toBeInstanceOf(ValidationError)
  })

  it('removeRequestExpenses gỡ dòng chung khớp số tiền', async () => {
    const requestId = crypto.randomUUID()
    await addExpense(db, admin(), expense({ paymentRequestId: requestId, note: 'PC-1 · Tổng' }))
    const removed = await removeRequestExpenses(db, admin(), {
      requestId,
      code: 'PC-1',
      lines: [{ facilityId: null, amount: 900000 }],
    })
    expect(removed).toBe(1)
  })
})
