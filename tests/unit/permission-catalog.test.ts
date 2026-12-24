import { describe, expect, it } from 'vitest'
import {
  ACTION_PERMISSIONS,
  DATA_PERMISSIONS,
  DELETE_PERMISSIONS,
  ForbiddenError,
  NO_FACILITY,
  NotFoundError,
  PERMISSIONS,
  PERMISSION_CATALOG,
  USE_PERMISSIONS,
  VIEW_PERMISSIONS,
  applyPageLevel,
  assertCanDeleteOnRecord,
  assertCanOnRecord,
  canDeleteOnRecord,
  canOnRecord,
  canViewOnRecord,
  pageLevelOf,
  seesAllFacilities,
  type AccessContext,
  type Permission,
} from '@/domain/access'

const FAC_A = '11111111-1111-1111-1111-111111111111'
const FAC_B = '22222222-2222-2222-2222-222222222222'

function ctxOf(perms: Permission[], over: Partial<AccessContext> = {}): AccessContext {
  return {
    userId: 'u1',
    email: 'u@x.com',
    fullName: 'U',
    permissions: new Set(perms),
    facilityIds: new Set([FAC_A]),
    facilityCount: 2,
    isAdmin: false,
    ...over,
  }
}

describe('danh mục quyền theo nhóm dữ liệu và hành động', () => {
  it('có đúng 22 nhóm dữ liệu, 9 hành động và 1 nhóm tương thích (Danh mục)', () => {
    expect(DATA_PERMISSIONS).toHaveLength(22)
    expect(ACTION_PERMISSIONS).toHaveLength(9)
    expect(PERMISSION_CATALOG.filter((i) => i.kind === 'compat').map((i) => i.id)).toEqual(['catalog'])
    expect([...ACTION_PERMISSIONS].sort()).toEqual(
      [
        'audit',
        'finance_internal',
        'hr_advance_approve',
        'hr_attendance_approve',
        'import',
        'payments_approve',
        'payments_direct',
        'payments_pay',
        'tasks',
      ].sort(),
    )
  })

  it('mỗi quyền Sửa, Xem, Xoá thuộc đúng một mục trong danh mục, không sót và không trùng', () => {
    const seen = PERMISSION_CATALOG.flatMap((i) => [
      i.id,
      ...(i.viewPermission ? [i.viewPermission] : []),
      ...(i.deletePermission ? [i.deletePermission] : []),
    ])
    expect(new Set(seen).size).toBe(seen.length)
    expect([...seen].sort()).toEqual([...PERMISSIONS].sort())
    expect(PERMISSION_CATALOG.map((i) => i.id).sort()).toEqual([...USE_PERMISSIONS].sort())
    expect(seen.filter((p) => (VIEW_PERMISSIONS as readonly string[]).includes(p))).toHaveLength(
      VIEW_PERMISSIONS.length,
    )
    expect(seen.filter((p) => (DELETE_PERMISSIONS as readonly string[]).includes(p))).toHaveLength(
      DELETE_PERMISSIONS.length,
    )
  })

  it('Người dùng tối đa Chỉ xem; nhóm có quyền Xoá tới Sửa & xoá; nhóm không có thì tới Sửa', () => {
    const level = (id: string) => PERMISSION_CATALOG.find((i) => i.id === id)?.maxLevel
    expect(level('users')).toBe('view')
    expect(level('contracts')).toBe('delete')
    expect(level('hr_payroll')).toBe('edit')
    expect(level('payments_approve')).toBe('edit')
  })
})

describe('bốn mức Không có, Chỉ xem, Sửa, Sửa & xoá', () => {
  it('đọc mức từ tập quyền: Sửa đã gồm Xem, Xoá chỉ có nghĩa khi có Sửa', () => {
    expect(pageLevelOf(new Set(), 'contracts')).toBe('none')
    expect(pageLevelOf(new Set<Permission>(['contracts_view']), 'contracts')).toBe('view')
    expect(pageLevelOf(new Set<Permission>(['contracts']), 'contracts')).toBe('edit')
    expect(pageLevelOf(new Set<Permission>(['contracts', 'contracts_delete']), 'contracts')).toBe('delete')
    expect(pageLevelOf(new Set<Permission>(['contracts_delete']), 'contracts')).toBe('none')
  })

  it('đặt mức thay đúng bộ quyền của mục và giữ nguyên mục khác', () => {
    const base = new Set<Permission>(['contracts', 'contracts_delete', 'tenants_view'])
    expect([...applyPageLevel(base, 'contracts', 'view')].sort()).toEqual(['contracts_view', 'tenants_view'])
    expect([...applyPageLevel(base, 'contracts', 'none')]).toEqual(['tenants_view'])
    expect([...applyPageLevel(new Set(), 'contracts', 'delete')].sort()).toEqual(['contracts', 'contracts_delete'])
    expect([...base].sort()).toEqual(['contracts', 'contracts_delete', 'tenants_view'])
  })

  it('mức vượt trần bị hạ về trần; hành động thuần không có mức Chỉ xem', () => {
    expect([...applyPageLevel(new Set(), 'users', 'delete')]).toEqual(['users_view'])
    expect([...applyPageLevel(new Set(), 'hr_payroll', 'delete')]).toEqual(['hr_payroll'])
    expect([...applyPageLevel(new Set(), 'payments_pay', 'view')]).toEqual([])
    expect([...applyPageLevel(new Set(), 'payments_pay', 'edit')]).toEqual(['payments_pay'])
  })
})

describe('quyết định theo bản ghi thiếu cơ sở', () => {
  const perms: Permission[] = ['purchasing', 'purchasing_delete', 'contracts_view']

  it('bản ghi có cơ sở: cần quyền và cơ sở nằm trong phạm vi', () => {
    const ctx = ctxOf(perms)
    expect(canOnRecord(ctx, 'purchasing', FAC_A, 'admin_only')).toBe(true)
    expect(canOnRecord(ctx, 'purchasing', FAC_B, 'admin_only')).toBe(false)
    expect(canOnRecord(ctx, 'assets', FAC_A, 'admin_only')).toBe(false)
    expect(canViewOnRecord(ctx, 'contracts', FAC_A, 'admin_only')).toBe(true)
    expect(canDeleteOnRecord(ctx, 'purchasing', FAC_A, 'admin_only')).toBe(true)
    expect(canDeleteOnRecord(ctx, 'purchasing', FAC_B, 'admin_only')).toBe(false)
  })

  it('khoản Chung theo chính sách all_facilities: chỉ người có phạm vi tất cả cơ sở', () => {
    expect(canOnRecord(ctxOf(perms), 'purchasing', null, 'all_facilities')).toBe(false)
    const both = ctxOf(perms, { facilityIds: new Set([FAC_A, FAC_B]) })
    expect(canOnRecord(both, 'purchasing', null, 'all_facilities')).toBe(true)
    expect(canOnRecord(ctxOf(perms, { allFacilities: true }), 'purchasing', null, 'all_facilities')).toBe(true)
    expect(canDeleteOnRecord(both, 'purchasing', null, 'all_facilities')).toBe(true)
  })

  it('có phạm vi tất cả cơ sở vẫn phải có quyền hành động', () => {
    const both = ctxOf(['assets'], { facilityIds: new Set([FAC_A, FAC_B]) })
    expect(canOnRecord(both, 'purchasing', null, 'all_facilities')).toBe(false)
  })

  it('chính sách admin_only: chỉ quản trị, kể cả người có phạm vi tất cả cơ sở', () => {
    const all = ctxOf(perms, { allFacilities: true, facilityIds: new Set([FAC_A, FAC_B]) })
    expect(canOnRecord(all, 'purchasing', null, 'admin_only')).toBe(false)
    expect(canOnRecord(all, 'purchasing', NO_FACILITY, 'admin_only')).toBe(false)
    expect(canOnRecord(ctxOf([], { isAdmin: true }), 'purchasing', null, 'admin_only')).toBe(true)
  })

  it('assert: ngoài phạm vi là NotFound, thiếu quyền là Forbidden', () => {
    const ctx = ctxOf(['contracts_view'])
    expect(() => assertCanOnRecord(ctx, 'purchasing', FAC_B, 'admin_only')).toThrow(NotFoundError)
    expect(() => assertCanOnRecord(ctx, 'purchasing', null, 'all_facilities')).toThrow(NotFoundError)
    expect(() => assertCanOnRecord(ctx, 'purchasing', FAC_A, 'admin_only')).toThrow(ForbiddenError)
    expect(() => assertCanDeleteOnRecord(ctxOf(['purchasing']), 'purchasing', FAC_A, 'admin_only')).toThrow(
      ForbiddenError,
    )
    expect(() => assertCanOnRecord(ctxOf(['purchasing']), 'purchasing', FAC_A, 'admin_only')).not.toThrow()
  })

  it('allFacilities bật thì seesAllFacilities đúng dù số toà được gán ít hơn', () => {
    expect(seesAllFacilities(ctxOf([], { allFacilities: true }))).toBe(true)
    expect(seesAllFacilities(ctxOf([]))).toBe(false)
  })
})
