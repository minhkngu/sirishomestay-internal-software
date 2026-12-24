import { beforeEach, describe, expect, it } from 'vitest'
import { facilities, rooms } from '@/db'
import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import { createShortTermStay, listShortTermStays } from '@/modules/short-term/server/stays/service'
import { createTestDb } from '../helpers/db'

const admin: AccessContext = {
  userId: '00000000-0000-0000-0000-000000000001',
  email: 'admin@siris.vn',
  fullName: 'Admin',
  permissions: new Set(['settings']),
  facilityIds: new Set(),
  isAdmin: true,
}

/** P09B bước 04: danh sách Lượt ở ngắn hạn quản lý theo mã lượt, không phải danh bạ thứ hai. */
describe('danh sách lượt ở ngắn hạn (P09B)', () => {
  let db: DB
  let f1: string
  let r1: string

  beforeEach(async () => {
    db = await createTestDb()
    ;[{ id: f1 }] = await db.insert(facilities).values({ code: 'F1', name: 'Cơ sở 1' }).returning()
    ;[{ id: r1 }] = await db.insert(rooms).values({ facilityId: f1, code: '101' }).returning()
  })

  it('nhiều người cùng lượt chỉ ra một dòng, có đủ tên để tìm người đi cùng', async () => {
    await createShortTermStay(db, admin, {
      facilityId: f1,
      roomId: r1,
      checkInDate: '2026-11-01',
      checkOutDate: '2026-11-05',
      guests: [{ fullName: 'Kim Chính', isPrimary: true }, { fullName: 'Park Cùng' }, { fullName: 'Lee Cùng' }],
    })
    const rows = await listShortTermStays(db, admin)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ primaryGuestName: 'Kim Chính', guestCount: 3, roomCode: '101' })
    expect([...rows[0].companionNames].sort()).toEqual(['Lee Cùng', 'Park Cùng'])
  })

  it('một người ở hai lần ra hai lượt; lượt thiếu phòng hoặc ngày vẫn hiện để cảnh báo', async () => {
    for (const d of ['2026-01-01', '2026-06-01'])
      await createShortTermStay(db, admin, {
        facilityId: f1,
        roomId: r1,
        checkInDate: d,
        checkOutDate: d.replace('-01', '-03'),
        guests: [{ fullName: 'Kim Chính' }],
      })
    await createShortTermStay(db, admin, { facilityId: f1, guests: [{ fullName: 'Chưa xếp' }] })
    const rows = await listShortTermStays(db, admin)
    expect(rows.filter((r) => r.primaryGuestName === 'Kim Chính')).toHaveLength(2)
    const loose = rows.find((r) => r.primaryGuestName === 'Chưa xếp')!
    expect(loose.roomId).toBeNull()
    expect(loose.checkInDate).toBeNull()
    expect(loose.companionNames).toEqual([])
  })
})
