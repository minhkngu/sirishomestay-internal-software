import { beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { feeTypes, meters, facilities, rooms } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { ForbiddenError, ValidationError } from '@/domain/errors'
import {
  archiveFeeTypesBulk,
  createFeeType,
  createFeeUnit,
  deleteFeeTypesBulk,
  updateFeeTypesBulk,
} from '@/modules/facilities/server/fees/service'
import { createTestDb } from '../helpers/db'

const admin: AccessContext = {
  userId: crypto.randomUUID(),
  email: 'a@x.com',
  fullName: 'A',
  permissions: new Set(),
  facilityIds: new Set(),
  isAdmin: true,
}

describe('sửa hàng loạt loại phí', () => {
  let db: DB
  let unitId: string
  let otherUnitId: string
  let ids: string[]
  const price = async (id: string) => (await db.select().from(feeTypes).where(eq(feeTypes.id, id)))[0].defaultPrice

  beforeEach(async () => {
    db = await createTestDb()
    unitId = (await createFeeUnit(db, admin, { name: 'phòng' })).id
    otherUnitId = (await createFeeUnit(db, admin, { name: 'xe' })).id
    ids = []
    for (const [name, defaultPrice] of [
      ['Rác', 20000],
      ['Internet', 150000],
    ] as const)
      ids.push(
        (
          await createFeeType(db, admin, {
            name,
            unitId,
            defaultPrice,
            billing: 'monthly_fixed',
            quantityFrom: 'room',
          })
        ).id,
      )
  })

  it('đặt một giá mới cho tất cả và đổi đơn vị, mỗi loại phí một dòng nhật ký', async () => {
    const r = await updateFeeTypesBulk(db, admin, {
      ids,
      unitId: otherUnitId,
      price: { mode: 'set', value: 50000 },
    })
    expect(r.updated).toBe(2)
    for (const id of ids) {
      const [row] = await db.select().from(feeTypes).where(eq(feeTypes.id, id))
      expect(row).toMatchObject({ defaultPrice: 50000, unitId: otherUnitId, billing: 'monthly_fixed' })
    }
  })

  it('tăng giảm theo phần trăm, làm tròn đồng', async () => {
    await updateFeeTypesBulk(db, admin, { ids, price: { mode: 'percent', value: 10 } })
    expect(await price(ids[0])).toBe(22000)
    expect(await price(ids[1])).toBe(165000)
    await updateFeeTypesBulk(db, admin, { ids, price: { mode: 'percent', value: -50 } })
    expect(await price(ids[0])).toBe(11000)
  })

  it('không chọn thay đổi nào hoặc giảm quá 100% thì từ chối và không đổi gì', async () => {
    await expect(updateFeeTypesBulk(db, admin, { ids })).rejects.toThrow(ValidationError)
    await expect(updateFeeTypesBulk(db, admin, { ids, price: { mode: 'percent', value: -120 } })).rejects.toThrow(
      ValidationError,
    )
    expect(await price(ids[0])).toBe(20000)
  })

  it('lưu trữ hàng loạt; xoá hàng loạt bỏ qua phí đang gắn đồng hồ và báo lý do', async () => {
    const [fac] = await db.insert(facilities).values({ code: 'A', name: 'A' }).returning()
    const [room] = await db.insert(rooms).values({ facilityId: fac.id, code: '101' }).returning()
    await db
      .insert(meters)
      .values({ roomId: room.id, utility: 'other', feeTypeId: ids[0], installedOn: '2026-01-01', startReading: 0 })
    const del = await deleteFeeTypesBulk(db, admin, { ids })
    expect(del.done).toBe(1)
    expect(del.skipped).toHaveLength(1)
    expect(del.skipped[0].name).toBe('Rác')
    const arch = await archiveFeeTypesBulk(db, admin, { ids: [ids[0]] })
    expect(arch.done).toBe(1)
    expect((await db.select().from(feeTypes).where(eq(feeTypes.id, ids[0])))[0].isActive).toBe(false)
  })

  it('người không có quyền Cài đặt bị chặn', async () => {
    const staff: AccessContext = { ...admin, isAdmin: false, permissions: new Set(['invoices']) }
    await expect(updateFeeTypesBulk(db, staff, { ids, billing: 'per_occurrence' })).rejects.toThrow(ForbiddenError)
    await expect(deleteFeeTypesBulk(db, staff, { ids })).rejects.toThrow(ForbiddenError)
  })
})
