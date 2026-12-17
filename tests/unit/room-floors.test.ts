import { describe, expect, it } from 'vitest'
import { withFloorOptions } from '@/modules/facilities/domain/room-floors'

describe('withFloorOptions', () => {
  it('gợi ý tầng đang có trong cùng cơ sở, không trùng, xếp theo số', () => {
    const rooms = withFloorOptions([
      { facilityId: 'a', floor: '10', manage: {} },
      { facilityId: 'a', floor: '2', manage: {} },
      { facilityId: 'a', floor: '2', manage: {} },
      { facilityId: 'a', floor: null, manage: {} },
      { facilityId: 'b', floor: 'G', manage: {} },
    ])
    expect(rooms[0].manage).toEqual({ floorOptions: ['2', '10'] })
    expect(rooms[4].manage).toEqual({ floorOptions: ['G'] })
  })

  it('giữ nguyên phòng không có phần sửa nhanh', () => {
    const room: { floor: string; manage?: { floorOptions?: string[] } } = { floor: '1' }
    expect(withFloorOptions([room])[0]).toBe(room)
  })
})
