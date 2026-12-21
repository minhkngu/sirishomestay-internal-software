import { describe, it, expect } from 'vitest'
import {
  can,
  canDelete,
  assertCanDelete,
  missingUsePermissions,
  DELETE_PERMISSION_OF,
  USE_PERMISSIONS,
  DELETE_PERMISSIONS,
  PERMISSION_GROUPS,
  assertCan,
  assertCanView,
  canView,
  holdsPermission,
  VIEW_PERMISSION_OF,
  facilityScope,
  canViewTenantIdentity,
  maskId,
  NotFoundError,
  ForbiddenError,
  PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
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
  it('mỗi quyền có mô tả riêng, dài hơn nhãn; quyền Sửa và Xoá không dùng câu chung', () => {
    for (const p of PERMISSIONS) {
      expect(PERMISSION_DESCRIPTIONS[p].length).toBeGreaterThan(PERMISSION_LABELS[p].length)
      expect(PERMISSION_DESCRIPTIONS[p]).not.toBe(PERMISSION_LABELS[p])
    }
    for (const p of [...USE_PERMISSIONS, ...DELETE_PERMISSIONS])
      expect(PERMISSION_DESCRIPTIONS[p]).not.toContain('chỉ xem, không thêm, sửa hay xoá được')
  })
  it('quyền Liên hệ, Bảo trì, Tài sản có bản Xoá riêng và nằm trong nhóm vận hành', () => {
    expect(DELETE_PERMISSION_OF.contacts).toBe('contacts_delete')
    expect(DELETE_PERMISSION_OF.maintenance).toBe('maintenance_delete')
    expect(DELETE_PERMISSION_OF.assets).toBe('assets_delete')
    const group = PERMISSION_GROUPS.find((g) => g.section === 'assets_incidents')
    expect(group?.items).toEqual(expect.arrayContaining(['contacts', 'maintenance']))
  })
  it('quyền Mua hàng tách riêng khỏi Tài sản: có bản Xem, Xoá và nằm trong nhóm vận hành', () => {
    expect(USE_PERMISSIONS).toContain('purchasing')
    expect(VIEW_PERMISSION_OF.purchasing).toBe('purchasing_view')
    expect(DELETE_PERMISSION_OF.purchasing).toBe('purchasing_delete')
    expect(PERMISSION_LABELS.purchasing).toBe('Mua hàng')
    const group = PERMISSION_GROUPS.find((g) => g.section === 'assets_incidents')
    expect(group?.items).toEqual(expect.arrayContaining(['assets', 'purchasing']))
    // Quyền Xem mua hàng không mở được trang Tài sản và ngược lại.
    const viewer = ctx(['purchasing_view'], [A])
    expect(canView(viewer, 'purchasing')).toBe(true)
    expect(canView(viewer, 'assets')).toBe(false)
  })
  it('quyền Danh mục tách riêng khỏi Tài sản: có bản Xem, Xoá và nằm trong nhóm vận hành', () => {
    expect(USE_PERMISSIONS).toContain('catalog')
    expect(VIEW_PERMISSION_OF.catalog).toBe('catalog_view')
    expect(DELETE_PERMISSION_OF.catalog).toBe('catalog_delete')
    expect(PERMISSION_LABELS.catalog).toBe('Danh mục')
    const group = PERMISSION_GROUPS.find((g) => g.section === 'assets_incidents')
    expect(group?.items).toEqual(expect.arrayContaining(['assets', 'catalog']))
    const viewer = ctx(['catalog_view'], [A])
    expect(canView(viewer, 'catalog')).toBe(true)
    expect(canView(viewer, 'assets')).toBe(false)
    expect(canDelete(ctx(['catalog', 'catalog_delete'], [A]), 'catalog')).toBe(true)
    expect(canDelete(ctx(['assets', 'assets_delete'], [A]), 'catalog')).toBe(false)
  })
  it('quyền Cơ sở và Phòng có bản Xem; Phòng có thêm Xoá; nằm trong nhóm Cơ sở & phòng', () => {
    expect(VIEW_PERMISSION_OF.facilities).toBe('facilities_view')
    expect(VIEW_PERMISSION_OF.rooms).toBe('rooms_view')
    expect(DELETE_PERMISSION_OF.rooms).toBe('rooms_delete')
    expect(DELETE_PERMISSION_OF.facilities).toBeUndefined()
    expect(PERMISSION_GROUPS.find((g) => g.section === 'facilities_rooms')?.items).toEqual(['facilities', 'rooms'])
    // Quyền Cài đặt không kéo theo quyền Cơ sở, Phòng.
    expect(canView(ctx(['settings'], [A]), 'rooms', A)).toBe(false)
    expect(canView(ctx(['rooms_view'], [A]), 'rooms', A)).toBe(true)
    expect(canDelete(ctx(['rooms'], [A]), 'rooms', A)).toBe(false)
    expect(canDelete(ctx(['rooms', 'rooms_delete'], [A]), 'rooms', A)).toBe(true)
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
    expect(DELETE_PERMISSION_OF.incidents).toBeUndefined()
    expect(PERMISSION_GROUPS.flatMap((group) => group.items).sort()).toEqual([...USE_PERMISSIONS].sort())
  })
  it('quyền Xem: Sửa đã gồm Xem, Xem riêng không ghi được, đúng phạm vi cơ sở', () => {
    expect(canView(ctx(['tenants_view'], [A]), 'tenants', A)).toBe(true)
    expect(can(ctx(['tenants_view'], [A]), 'tenants', A)).toBe(false)
    expect(canView(ctx(['tenants'], [A]), 'tenants', A)).toBe(true)
    expect(canView(ctx(['tenants_view'], [A]), 'tenants', B)).toBe(false)
    expect(canView(ctx([], [], true), 'tenants', B)).toBe(true)
    expect(() => assertCanView(ctx(['tenants_view'], [A]), 'tenants', B)).toThrow(NotFoundError)
    expect(() => assertCanView(ctx(['meters'], [A]), 'tenants', A)).toThrow(ForbiddenError)
    // Quyền xoá vẫn cần Sửa, quyền Xem không đủ.
    expect(canDelete(ctx(['invoices_view', 'invoices_delete'], [A]), 'invoices', A)).toBe(false)
    expect(holdsPermission(ctx(['invoices'], [A]), 'invoices_view')).toBe(true)
    expect(holdsPermission(ctx(['invoices_view'], [A]), 'invoices')).toBe(false)
    expect(VIEW_PERMISSION_OF.audit).toBeUndefined()
  })
  it('maskId chỉ giữ 4 số cuối', () => {
    expect(maskId('012345678901')).toBe('•••••8901')
    expect(maskId(null)).toBe('')
  })
})
