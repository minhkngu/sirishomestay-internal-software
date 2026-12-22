import { describe, it, expect } from 'vitest'
import { seesAllFacilities, type AccessContext } from '@/domain/access'

const ctx = (patch: Partial<AccessContext>): AccessContext => ({
  userId: 'u1',
  email: 'u@x.com',
  fullName: 'U',
  permissions: new Set(),
  facilityIds: new Set(),
  isAdmin: false,
  ...patch,
})

describe('seesAllFacilities', () => {
  it('quản trị viên luôn thấy tất cả', () => {
    expect(seesAllFacilities(ctx({ isAdmin: true }))).toBe(true)
  })

  it('thiếu tổng số cơ sở thì không coi là thấy tất cả', () => {
    expect(seesAllFacilities(ctx({ facilityIds: new Set(['a', 'b']) }))).toBe(false)
  })

  it('có 2 trên 3 cơ sở thì chưa đủ', () => {
    expect(seesAllFacilities(ctx({ facilityIds: new Set(['a', 'b']), facilityCount: 3 }))).toBe(false)
  })

  it('có 3 trên 3 cơ sở thì đủ', () => {
    expect(seesAllFacilities(ctx({ facilityIds: new Set(['a', 'b', 'c']), facilityCount: 3 }))).toBe(true)
  })

  it('hệ thống chưa có cơ sở nào thì không ai (ngoài quản trị viên) thấy tất cả', () => {
    expect(seesAllFacilities(ctx({ facilityCount: 0 }))).toBe(false)
  })
})
