import { describe, it, expect } from 'vitest'
import {
  can,
  canDelete,
  assertCanDelete,
  missingUsePermissions,
  DELETE_PERMISSION_OF,
  USE_PERMISSIONS,
  PERMISSION_GROUPS,
  assertCan,
  facilityScope,
  canViewTenantIdentity,
  maskId,
  NotFoundError,
  ForbiddenError,
  PERMISSIONS,
  PERMISSION_LABELS,
  type AccessContext,
  type Permission,
} from '@/domain/access'

const A = 'facility-a'
const B = 'facility-b'

function ctx(perms: Permission[], facilities: string[], isAdmin = false): AccessContext {
  return {
    userId: 'u1',
    email: 'u@x.com',
    fullName: 'U',
    permissions: new Set(perms),
    facilityIds: new Set(facilities),
    isAdmin,
  }
}

describe('access', () => {
  it('has a Vietnamese label for each permission', () => {
    for (const p of PERMISSIONS) expect(PERMISSION_LABELS[p]).toBeTruthy()
  })
  it('quyền Liên hệ, Bảo trì, Tài sản có bản Xoá riêng và nằm trong nhóm vận hành', () => {
    expect(DELETE_PERMISSION_OF.contacts).toBe('contacts_delete')
    expect(DELETE_PERMISSION_OF.maintenance).toBe('maintenance_delete')
    expect(DELETE_PERMISSION_OF.assets).toBe('assets_delete')
    const group = PERMISSION_GROUPS.find((g) => g.section === 'assets_incidents')
    expect(group?.items).toEqual(expect.arrayContaining(['contacts', 'maintenance']))
  })
  it('can: cần đúng nhóm quyền và đúng cơ sở', () => {
    const c = ctx(['meters'], [A])
    expect(can(c, 'meters', A)).toBe(true)
    expect(can(c, 'meters', B)).toBe(false)
    expect(can(c, 'invoices', A)).toBe(false)
    expect(can(c, 'meters')).toBe(true)
  })
  it('admin thấy mọi thứ', () => {
    const c = ctx([], [], true)
    expect(can(c, 'invoices', B)).toBe(true)
    expect(can(c, 'tenants', A)).toBe(true)
    expect(facilityScope(c)).toBe('all')
  })
  it('facilityScope trả danh sách cơ sở của người thường', () => {
    expect((facilityScope(ctx(['meters'], [A, B])) as string[]).sort()).toEqual([A, B])
  })
  it('assertCan: sai cơ sở → NotFoundError, thiếu quyền → ForbiddenError', () => {
    const c = ctx(['meters'], [A])
    expect(() => assertCan(c, 'meters', B)).toThrow(NotFoundError)
    expect(() => assertCan(c, 'invoices', A)).toThrow(ForbiddenError)
    expect(() => assertCan(c, 'meters', A)).not.toThrow()
  })
  it('assertCan: cơ sở ngoài phạm vi và thiếu quyền → NotFoundError (không lộ sự tồn tại)', () => {
    expect(() => assertCan(ctx(['meters'], [A]), 'invoices', B)).toThrow(NotFoundError)
  })
  it('canViewTenantIdentity cần tenants tại cơ sở đó', () => {
    expect(canViewTenantIdentity(ctx(['tenants'], [A]), A)).toBe(true)
    expect(canViewTenantIdentity(ctx(['tenants'], [A]), B)).toBe(false)
    expect(canViewTenantIdentity(ctx(['invoices'], [A]), A)).toBe(false)
    expect(canViewTenantIdentity(ctx([], [], true), B)).toBe(true)
  })
  it('quyền xoá cần quyền dùng và quyền xoá trong phạm vi cơ sở', () => {
    expect(canDelete(ctx(['invoices', 'invoices_delete'], [A]), 'invoices', A)).toBe(true)
    expect(canDelete(ctx(['invoices'], [A]), 'invoices', A)).toBe(false)
    expect(canDelete(ctx([], [], true), 'invoices', A)).toBe(true)
    expect(() => assertCanDelete(ctx(['invoices'], [A]), 'invoices', B)).toThrow(NotFoundError)
    expect(() => assertCanDelete(ctx(['invoices'], [A]), 'invoices', A)).toThrow(ForbiddenError)
    expect(missingUsePermissions(['cashbook_delete'])).toEqual(['cashbook'])
    expect(DELETE_PERMISSION_OF.assets).toBeUndefined()
    expect(DELETE_PERMISSION_OF.incidents).toBeUndefined()
    expect(PERMISSION_GROUPS.flatMap((group) => group.items).sort()).toEqual([...USE_PERMISSIONS].sort())
  })
  it('maskId chỉ giữ 4 số cuối', () => {
    expect(maskId('012345678901')).toBe('•••••8901')
    expect(maskId(null)).toBe('')
  })
})
