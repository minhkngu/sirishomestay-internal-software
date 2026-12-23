import { describe, it, expect, beforeAll } from 'vitest'
import {
  amenities,
  assetCategories,
  facilities,
  leases,
  purchases,
  roomAmenities,
  rooms,
  shortTermCashTransactions,
  tenants,
  tenantWalletEntries,
  userProfiles,
  userPermissions,
} from '@/db'
import { createTestDb } from '../helpers/db'
import type { DB } from '@/db/client'

async function dbError(p: Promise<unknown>): Promise<string> {
  try {
    await p
  } catch (e) {
    const err = e as Error & { cause?: Error }
    return `${err.message} ${err.cause?.message ?? ''}`
  }
  throw new Error('Mong đợi lỗi nhưng câu lệnh thành công')
}

describe('schema', () => {
  let db: DB
  let fA: string
  let fB: string
  beforeAll(async () => {
    db = await createTestDb()
    const [a] = await db.insert(facilities).values({ code: 'A', name: 'Cơ sở A' }).returning()
    const [b] = await db.insert(facilities).values({ code: 'B', name: 'Cơ sở B' }).returning()
    fA = a.id
    fB = b.id
  })

  it('rejects duplicate room code within one facility, allows it across facilities', async () => {
    await db.insert(rooms).values({ facilityId: fA, code: '101' })
    expect(await dbError(db.insert(rooms).values({ facilityId: fA, code: '101' }))).toMatch(/unique|duplicate/i)
    await expect(db.insert(rooms).values({ facilityId: fB, code: '101' })).resolves.toBeDefined()
  })

  it('lưu giường của phòng và chặn gắn trùng một tiện ích hai lần', async () => {
    const [room] = await db.insert(rooms).values({ facilityId: fA, code: 'G1', beds: 2 }).returning()
    expect(room.beds).toBe(2)
    const [wifi] = await db.insert(amenities).values({ name: 'Wifi' }).returning()
    expect(wifi.isActive).toBe(true)
    await db.insert(roomAmenities).values({ roomId: room.id, amenityId: wifi.id })
    expect(await dbError(db.insert(roomAmenities).values({ roomId: room.id, amenityId: wifi.id }))).toMatch(
      /unique|duplicate/i,
    )
  })

  it('rejects a foreign tenant without passport number', async () => {
    const msg = await dbError(
      db.insert(tenants).values({ kind: 'foreign', homeFacilityId: fA, fullName: 'John', phone: '+14155550100' }),
    )
    expect(msg).toMatch(/check/i)
  })

  it('rejects an unknown permission value', async () => {
    const [u] = await db
      .insert(userProfiles)
      .values({ id: crypto.randomUUID(), email: 'x@example.com', fullName: 'X' })
      .returning()
    const msg = await dbError(db.insert(userPermissions).values({ userId: u.id, permission: 'superuser' }))
    expect(msg).toMatch(/check/i)
  })

  it('cho dùng chung số điện thoại, vẫn bắt CCCD duy nhất và cho công ty không có điện thoại', async () => {
    await db.insert(tenants).values({
      kind: 'vietnamese',
      homeFacilityId: fA,
      fullName: 'A',
      phone: '+84901111111',
      idNumber: '012345678901',
    })
    await expect(
      db.insert(tenants).values({
        kind: 'vietnamese',
        homeFacilityId: fA,
        fullName: 'B',
        phone: '+84901111111',
        idNumber: '012345678903',
      }),
    ).resolves.toBeDefined()
    const msg = await dbError(
      db.insert(tenants).values({
        kind: 'vietnamese',
        homeFacilityId: fA,
        fullName: 'C',
        phone: '+84902222222',
        idNumber: '012345678901',
      }),
    )
    expect(msg).toMatch(/unique|duplicate/i)
    await db.insert(tenants).values({ kind: 'company', homeFacilityId: fA, companyName: 'C1', taxCode: '0100000001' })
    await expect(
      db.insert(tenants).values({ kind: 'company', homeFacilityId: fA, companyName: 'C2', taxCode: '0100000002' }),
    ).resolves.toBeDefined()
  })

  it('sổ ví khách: sourceKey duy nhất và hợp đồng có cột transferFromLeaseId', async () => {
    const [t] = await db
      .insert(tenants)
      .values({ kind: 'vietnamese', fullName: 'Khách ví', phone: '+84901234567', idNumber: '012345678902' })
      .returning()
    const row = {
      tenantId: t.id,
      facilityId: fA,
      amount: 5_000_000,
      kind: 'overpay' as const,
      date: '2026-12-01',
      sourceKey: 'overpay:test-1',
    }
    await db.insert(tenantWalletEntries).values(row)
    expect(await dbError(db.insert(tenantWalletEntries).values(row))).toMatch(/unique|duplicate/i)
    expect(Object.keys(leases)).toContain('transferFromLeaseId')
  })

  it('loại tài sản, lô mua hàng và khoản chi mua hàng theo purchaseId', async () => {
    const [cat] = await db
      .insert(assetCategories)
      .values({ name: 'Máy lạnh', group: 'asset', codePrefix: 'ML' })
      .returning()
    expect(cat.group).toBe('asset')
    expect(await dbError(db.insert(assetCategories).values({ name: 'Máy lạnh', group: 'asset' }))).toMatch(
      /unique|duplicate/i,
    )
    expect(await dbError(db.insert(assetCategories).values({ name: 'Sai nhóm', group: 'other' as 'asset' }))).toMatch(
      /check/i,
    )

    const [p] = await db
      .insert(purchases)
      .values({
        code: 'MH-9001',
        facilityId: fA,
        categoryId: cat.id,
        name: 'Máy lạnh Daikin',
        quantity: 2,
        expectedPrice: 16_000_000,
        createdBy: crypto.randomUUID(),
      })
      .returning()
    expect(
      await dbError(
        db.insert(purchases).values({
          code: 'MH-9002',
          facilityId: fA,
          name: 'Số lượng 0',
          quantity: 0,
          createdBy: crypto.randomUUID(),
        }),
      ),
    ).toMatch(/check/i)

    const [u] = await db
      .insert(userProfiles)
      .values({ id: crypto.randomUUID(), email: 'cash@example.com', fullName: 'Cash User' })
      .returning()
    const [cash] = await db
      .insert(shortTermCashTransactions)
      .values({
        kind: 'cash_out',
        amount: 5_000_000,
        occurredOn: '2026-12-01',
        facilityId: fA,
        purchaseId: p.id,
        purchaseKind: 'deposit',
        recordedBy: u.id,
      })
      .returning()
    expect(cash.purchaseId).toBe(p.id)
  })
})
