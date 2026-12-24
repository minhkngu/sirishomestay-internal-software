import { describe, expect, it } from 'vitest'
import type { AccessContext } from '@/domain/access'
import { canManageAsMember, splitMembers, successorOf } from '@/domain/members'

const ctx = (userId: string, isAdmin = false): AccessContext => ({
  userId,
  email: `${userId}@x.com`,
  fullName: userId,
  permissions: new Set(),
  facilityIds: new Set(),
  isAdmin,
})

describe('người tham gia công việc, sự cố', () => {
  const members = { assignee: ['a'], follower: ['f', 'boss'] }

  it('người thực hiện sửa được; người theo dõi không; admin có tên thì sửa được', () => {
    expect(canManageAsMember(ctx('a'), members)).toBe(true)
    expect(canManageAsMember(ctx('f'), members)).toBe(false)
    expect(canManageAsMember(ctx('boss', true), members)).toBe(true)
    expect(canManageAsMember(ctx('other', true), members)).toBe(false)
  })

  it('mỗi người chỉ giữ một vai trò', () => {
    expect(() => splitMembers(['a'], ['a'])).toThrow('Mỗi người chỉ giữ một vai trò')
  })

  it('người thực hiện cuối cùng nghỉ thì người theo dõi được thêm sớm nhất lên thay', () => {
    const row = (userId: string, role: 'assignee' | 'follower', active = true) => ({ userId, role, active })
    expect(successorOf([row('a', 'assignee'), row('f1', 'follower', false), row('f2', 'follower')], 'a')).toBe('f2')
    expect(successorOf([row('a', 'assignee'), row('b', 'assignee'), row('f', 'follower')], 'a')).toBeNull()
    expect(successorOf([row('a', 'assignee')], 'a')).toBeNull()
  })
})
