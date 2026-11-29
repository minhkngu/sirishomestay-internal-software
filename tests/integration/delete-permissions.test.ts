import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { expenses, facilities, rooms, shortTermStays, tenants } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext, Permission } from '@/domain/access'
import { ForbiddenError } from '@/domain/errors'
import { deleteExpense } from '@/modules/cashbook/server/cashbook/service'
import { deleteTenants } from '@/modules/tenants/server/tenants/service'
import { createShortTermStay, deleteShortTermStay } from '@/modules/short-term/server/stays/service'
import { createTestDb } from '../helpers/db'

const context = (permissions: Permission[], facilityIds: string[]): AccessContext => ({
  userId: crypto.randomUUID(),
  email: 'test@example.com',
  fullName: 'Test',
  permissions: new Set(permissions),
  facilityIds: new Set(facilityIds),
  isAdmin: false,
})

describe('quyền Xoá tách khỏi quyền Dùng', () => {
  let db: DB
  let facilityId: string
  let roomId: string

  beforeEach(async () => {
    db = await createTestDb()
    const [fac] = await db.insert(facilities).values({ code: 'TD', name: 'Thảo Điền' }).returning()
    facilityId = fac.id
    const [room] = await db.insert(rooms).values({ facilityId, code: '101' }).returning()
    roomId = room.id
  })

  it('khoản chi: chỉ có quyền Thu chi thì không xoá được, thêm quyền Xoá thì xoá được', async () => {
    const [row] = await db
      .insert(expenses)
      .values({
        facilityId,
        category: 'repair',
        date: '2026-11-01',
        amount: 100000,
        method: 'cash',
        createdBy: crypto.randomUUID(),
      })
      .returning()
    await expect(deleteExpense(db, context(['cashbook'], [facilityId]), row.id)).rejects.toThrow(ForbiddenError)
    expect(await db.select().from(expenses).where(eq(expenses.id, row.id))).toHaveLength(1)
    await deleteExpense(db, context(['cashbook', 'cashbook_delete'], [facilityId]), row.id)
    expect(await db.select().from(expenses).where(eq(expenses.id, row.id))).toHaveLength(0)
  })

  it('khách thuê: thiếu quyền Xoá thì không xoá, kể cả khi xoá nhiều id', async () => {
    const [t] = await db
      .insert(tenants)
      .values({
        kind: 'vietnamese',
        fullName: 'Khách A',
        phone: '0909999222',
        idNumber: '079099000222',
        homeFacilityId: facilityId,
      })
      .returning()
    await expect(deleteTenants(db, context(['tenants'], [facilityId]), [t.id])).rejects.toThrow(ForbiddenError)
    expect(await db.select().from(tenants).where(eq(tenants.id, t.id))).toHaveLength(1)
    await deleteTenants(db, context(['tenants', 'tenants_delete'], [facilityId]), [t.id])
    expect(await db.select().from(tenants).where(eq(tenants.id, t.id))).toHaveLength(0)
  })

  it('hồ sơ khách ngắn hạn: thiếu quyền Xoá thì không xoá', async () => {
    const dung = context(['short_term_guests'], [facilityId])
    const stay = await createShortTermStay(db, dung, {
      facilityId,
      roomId,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-06',
      guests: [{ fullName: 'Nguyen Van A' }],
    })
    await expect(deleteShortTermStay(db, dung, { stayId: stay.id })).rejects.toThrow(ForbiddenError)
    expect(await db.select().from(shortTermStays).where(eq(shortTermStays.id, stay.id))).toHaveLength(1)
    await deleteShortTermStay(db, context(['short_term_guests', 'short_term_guests_delete'], [facilityId]), {
      stayId: stay.id,
    })
    expect(await db.select().from(shortTermStays).where(eq(shortTermStays.id, stay.id))).toHaveLength(0)
  })
})
