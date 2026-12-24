import '@/modules/registrations'
import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { facilities, tenants, userProfiles } from '@/db'
import type { DB } from '@/db/client'
import { NotFoundError, type AccessContext, type Permission } from '@/domain/access'
import { ValidationError } from '@/domain/errors'
import {
  createCashTransaction,
  deleteCashTransaction,
  createGuestCredit,
} from '@/modules/short-term/server/cash-fund/service'
import { deleteTenants, updateTenant } from '@/modules/tenants/server/tenants/service'
import { createTestDb } from '../helpers/db'

const STAFF = '00000000-0000-4000-8000-0000000000aa'
const PERMS: Permission[] = ['short_term_cash', 'short_term_cash_delete', 'tenants', 'tenants_delete']

describe('bản ghi không thuộc cơ sở nào', () => {
  let db: DB
  let facilityId: string
  let admin: AccessContext
  let oneFacility: AccessContext
  let allFacilities: AccessContext

  beforeEach(async () => {
    db = await createTestDb()
    facilityId = (await db.insert(facilities).values({ code: 'A', name: 'Toà A' }).returning())[0]!.id
    const adminId = crypto.randomUUID()
    await db.insert(userProfiles).values([
      { id: adminId, email: 'a@x.com', fullName: 'Admin', isAdmin: true },
      { id: STAFF, email: 's@x.com', fullName: 'Nhân viên' },
    ])
    admin = {
      userId: adminId,
      email: 'a@x.com',
      fullName: 'Admin',
      permissions: new Set(),
      facilityIds: new Set(),
      isAdmin: true,
    }
    oneFacility = {
      userId: STAFF,
      email: 's@x.com',
      fullName: 'Nhân viên',
      permissions: new Set(PERMS),
      facilityIds: new Set([facilityId]),
      facilityCount: 2,
      isAdmin: false,
    }
    allFacilities = { ...oneFacility, allFacilities: true }
  })

  const fundTopup = { kind: 'fund_topup', amount: 500000, occurredOn: '2026-12-01', note: 'Nạp quỹ chung' }

  it('quỹ tiền mặt: người một cơ sở không ghi hay xoá khoản Chung; người tất cả cơ sở làm được', async () => {
    const own = await createCashTransaction(db, oneFacility, fundTopup)
    expect(own.facilityId).toBe(facilityId)
    const tx = await createCashTransaction(db, allFacilities, fundTopup)
    await expect(deleteCashTransaction(db, oneFacility, tx.id)).rejects.toThrow(NotFoundError)
    await expect(deleteCashTransaction(db, allFacilities, tx.id)).resolves.toBeUndefined()
  })

  it('tiền dư khách: một cơ sở thì ghi vào cơ sở đó, nhiều cơ sở không phải tất cả thì phải chọn', async () => {
    const credit = { guestName: 'Khách lẻ', originalAmount: 100000, occurredOn: '2026-12-01' }
    expect((await createGuestCredit(db, oneFacility, credit)).facilityId).toBe(facilityId)
    const two = { ...oneFacility, facilityIds: new Set([facilityId, crypto.randomUUID()]), facilityCount: 3 }
    await expect(createGuestCredit(db, two, credit)).rejects.toThrow(ValidationError)
  })

  const customer = async (home: string | null) =>
    (
      await db
        .insert(tenants)
        .values({
          kind: 'foreign',
          profileStatus: 'needs_info',
          fullName: 'Khách',
          homeFacilityId: home,
          searchText: 'khach',
        })
        .returning()
    )[0]!

  it('sửa khách mà bỏ trống cơ sở: người thường giữ cơ sở cũ, không làm hồ sơ mất cơ sở', async () => {
    const t = await customer(facilityId)
    await updateTenant(db, oneFacility, t.id, { kind: 'foreign', fullName: 'Khách đổi tên', homeFacilityId: null })
    const [after] = await db.select().from(tenants).where(eq(tenants.id, t.id))
    expect(after).toMatchObject({ fullName: 'Khách đổi tên', homeFacilityId: facilityId })
  })

  it('hồ sơ mất cơ sở: chỉ quản trị xoá được, kể cả người có tất cả cơ sở cũng không', async () => {
    const t = await customer(null)
    await expect(deleteTenants(db, allFacilities, [t.id])).rejects.toThrow(NotFoundError)
    await expect(deleteTenants(db, admin, [t.id])).resolves.toBe(1)
  })
})
