import { describe, expect, it } from 'vitest'
import { isHydrated } from '@/modules/platform/ui/react-hydrated'

/** Cờ của React: 2 = đang gắn (Placement), 4096 = đang hydrate (Hydrating). */
type Fiber = { flags: number; alternate: Fiber | null; return: Fiber | null }

const fiber = (parent: Fiber | null, flags = 0, alternate: Fiber | null = null): Fiber => ({
  flags,
  alternate,
  return: parent,
})
const node = (f: Fiber) => ({ __reactFiber$abc123: f })

describe('isHydrated', () => {
  it('nút HTML máy chủ React chưa nhận thì chưa được đụng vào', () => {
    expect(isHydrated({})).toBe(false)
  })

  it('đã nhận nhưng còn nằm trong đoạn đang hydrate, chưa commit, thì chưa được đụng vào', () => {
    const boundary = fiber(null)
    const hydrating = fiber(boundary, 4096)
    expect(isHydrated(node(fiber(fiber(hydrating))))).toBe(false)
  })

  it('đoạn đã commit thì gắn thêm được', () => {
    expect(isHydrated(node(fiber(fiber(fiber(null)))))).toBe(true)
  })

  it('đã từng cập nhật (có alternate) thì chắc chắn đã gắn, không xét cờ phía trên', () => {
    const above = fiber(null, 4096)
    expect(isHydrated(node(fiber(above, 0, fiber(null))))).toBe(true)
  })
})
