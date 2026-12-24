import { describe, expect, it } from 'vitest'
import {
  assertCan,
  assertCanDelete,
  assertCanView,
  can,
  canDelete,
  canOnRecord,
  canView,
  canViewOnRecord,
  ForbiddenError,
  NotFoundError,
  type AccessContext,
  type AccessTraceEntry,
  type Permission,
} from '@/domain/access'

const ctxWith = (permissions: Permission[], over: Partial<AccessContext> = {}) => {
  const seen: AccessTraceEntry[] = []
  const ctx: AccessContext = {
    userId: 'u',
    email: 'u@x.com',
    fullName: 'U',
    permissions: new Set(permissions),
    facilityIds: new Set(['f1']),
    isAdmin: false,
    trace: (e) => seen.push(e),
    ...over,
  }
  return { ctx, seen }
}

describe('Soi quyền: mỗi lần kiểm quyền ghi đúng một dòng', () => {
  it('được phép: ghi quyền, cơ sở và nguồn cấp', () => {
    const { ctx, seen } = ctxWith(['rooms'], { permissionSources: new Map([['rooms', ['Vai trò Lễ tân']]]) })
    expect(can(ctx, 'rooms', 'f1')).toBe(true)
    expect(seen).toEqual([
      {
        permission: 'rooms',
        kind: 'do',
        facilityId: 'f1',
        allowed: true,
        reason: 'granted',
        sources: ['Vai trò Lễ tân'],
      },
    ])
  })

  it('xem và xoá ghi một dòng dù bên trong kiểm nhiều quyền', () => {
    const { ctx, seen } = ctxWith(['rooms_view'])
    expect(canView(ctx, 'rooms')).toBe(true)
    expect(canDelete(ctx, 'rooms')).toBe(false)
    expect(seen.map((e) => [e.kind, e.allowed, e.reason])).toEqual([
      ['view', true, 'granted'],
      ['delete', false, 'missing_permission'],
    ])
  })

  it('assert ngoài phạm vi hoặc thiếu quyền vẫn ghi dòng bị chặn trước khi ném lỗi', () => {
    const { ctx, seen } = ctxWith(['rooms'])
    expect(() => assertCan(ctx, 'rooms', 'f2')).toThrow(NotFoundError)
    expect(() => assertCanView(ctx, 'invoices', 'f1')).toThrow(ForbiddenError)
    expect(() => assertCanDelete(ctx, 'rooms', 'f1')).toThrow(ForbiddenError)
    expect(seen.map((e) => [e.permission, e.allowed, e.reason])).toEqual([
      ['rooms', false, 'out_of_scope'],
      ['invoices', false, 'missing_permission'],
      ['rooms', false, 'missing_permission'],
    ])
  })

  it('bản ghi Chung: thiếu phạm vi tất cả cơ sở thì ghi là ngoài phạm vi', () => {
    const { ctx, seen } = ctxWith(['tenants'])
    expect(canOnRecord(ctx, 'tenants', null, 'all_facilities')).toBe(false)
    expect(canViewOnRecord(ctx, 'tenants', 'f1', 'all_facilities')).toBe(true)
    expect(seen.map((e) => [e.facilityId, e.kind, e.reason])).toEqual([
      [null, 'do', 'out_of_scope'],
      ['f1', 'view', 'granted'],
    ])
  })

  it('quản trị viên ghi lý do quản trị; không gắn trace thì không ảnh hưởng gì', () => {
    const { ctx, seen } = ctxWith([], { isAdmin: true })
    expect(can(ctx, 'settings')).toBe(true)
    expect(seen[0]).toMatchObject({ allowed: true, reason: 'admin' })
    expect(can({ ...ctx, trace: undefined }, 'settings')).toBe(true)
  })
})
