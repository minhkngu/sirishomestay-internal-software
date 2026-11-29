export const USE_PERMISSIONS = [
  'tenants',
  'contracts',
  'meters',
  'invoices',
  'cashbook',
  'assets',
  'incidents',
  'contacts',
  'maintenance',
  'short_term_guests',
  'housekeeping',
  'short_term_cash',
  'users',
  'templates',
  'import',
  'settings',
  'audit',
] as const
export type UsePermission = (typeof USE_PERMISSIONS)[number]
export const DELETE_PERMISSIONS = [
  'tenants_delete',
  'contracts_delete',
  'meters_delete',
  'invoices_delete',
  'cashbook_delete',
  'assets_delete',
  'contacts_delete',
  'maintenance_delete',
  'short_term_guests_delete',
  'housekeeping_delete',
  'short_term_cash_delete',
] as const
export type DeletePermission = (typeof DELETE_PERMISSIONS)[number]
export const PERMISSIONS = [...USE_PERMISSIONS, ...DELETE_PERMISSIONS] as const
export type Permission = (typeof PERMISSIONS)[number]
export const DELETE_PERMISSION_OF: Partial<Record<UsePermission, DeletePermission>> = {
  tenants: 'tenants_delete',
  contracts: 'contracts_delete',
  meters: 'meters_delete',
  invoices: 'invoices_delete',
  cashbook: 'cashbook_delete',
  assets: 'assets_delete',
  contacts: 'contacts_delete',
  maintenance: 'maintenance_delete',
  short_term_guests: 'short_term_guests_delete',
  housekeeping: 'housekeeping_delete',
  short_term_cash: 'short_term_cash_delete',
}
export const PERMISSION_GROUPS: {
  section: 'long_term' | 'assets_incidents' | 'short_term' | 'system'
  label: string
  items: UsePermission[]
}[] = [
  {
    section: 'long_term',
    label: 'Khách dài hạn',
    items: ['tenants', 'contracts', 'meters', 'invoices', 'cashbook'],
  },
  {
    section: 'assets_incidents',
    label: 'Tài sản, sự cố & vận hành',
    items: ['assets', 'incidents', 'contacts', 'maintenance'],
  },
  { section: 'short_term', label: 'Khách ngắn hạn', items: ['short_term_guests', 'housekeeping', 'short_term_cash'] },
  { section: 'system', label: 'Hệ thống', items: ['users', 'templates', 'import', 'settings', 'audit'] },
]
export const PERMISSION_LABELS: Record<Permission, string> = {
  tenants: 'Khách thuê',
  contracts: 'Hợp đồng',
  meters: 'Chỉ số',
  invoices: 'Hoá đơn',
  cashbook: 'Thu chi',
  assets: 'Tài sản',
  incidents: 'Sự cố',
  contacts: 'Liên hệ',
  maintenance: 'Bảo trì định kỳ',
  short_term_guests: 'Khách ngắn hạn',
  housekeeping: 'Dọn phòng',
  short_term_cash: 'Quỹ tiền mặt',
  users: 'Người dùng',
  templates: 'Mẫu giấy tờ',
  import: 'Nhập dữ liệu',
  settings: 'Cài đặt',
  audit: 'Nhật ký',
  tenants_delete: 'Xoá khách thuê',
  contracts_delete: 'Xoá hợp đồng',
  meters_delete: 'Xoá chỉ số',
  invoices_delete: 'Xoá hoá đơn',
  cashbook_delete: 'Xoá thu chi',
  assets_delete: 'Xoá khoản chi mua hàng và món hàng',
  contacts_delete: 'Xoá liên hệ',
  maintenance_delete: 'Xoá việc định kỳ',
  short_term_guests_delete: 'Xoá khách ngắn hạn',
  housekeeping_delete: 'Xoá lịch dọn phòng',
  short_term_cash_delete: 'Xoá quỹ tiền mặt',
}
export const PERMISSION_DESCRIPTIONS: Record<Permission, string> = { ...PERMISSION_LABELS }

import { ForbiddenError, NotFoundError } from './errors'

export { ForbiddenError, NotFoundError }

export type AccessContext = {
  userId: string
  email: string
  fullName: string
  permissions: Set<Permission>
  facilityIds: Set<string>
  /** Quyền quản trị toàn hệ thống. */
  isAdmin: boolean
}

function inScope(ctx: AccessContext, facilityId: string): boolean {
  return ctx.isAdmin || ctx.facilityIds.has(facilityId)
}

/** Khách thuê mất cơ sở (cơ sở bị xoá) không thuộc phạm vi cơ sở nào: chỉ admin thấy. Dùng làm id cơ sở khi kiểm quyền. */
export const NO_FACILITY = '00000000-0000-0000-0000-000000000000'
export const facilityKey = (facilityId: string | null): string => facilityId ?? NO_FACILITY

export function can(ctx: AccessContext, perm: Permission, facilityId?: string): boolean {
  if (ctx.isAdmin) return true
  if (!ctx.permissions.has(perm)) return false
  return facilityId === undefined || ctx.facilityIds.has(facilityId)
}

/** Ném NotFoundError khi cơ sở ngoài phạm vi (không lộ sự tồn tại), ForbiddenError khi thiếu nhóm quyền. */
export function assertCan(ctx: AccessContext, perm: Permission, facilityId?: string): void {
  if (facilityId !== undefined && !inScope(ctx, facilityId)) throw new NotFoundError()
  if (!can(ctx, perm)) throw new ForbiddenError()
}

export function facilityScope(ctx: AccessContext): string[] | 'all' {
  return ctx.isAdmin ? 'all' : [...ctx.facilityIds]
}

/** Số passport/CCCD và ảnh giấy tờ chỉ người có quyền Khách thuê tại cơ sở đó xem được. */
export function canViewTenantIdentity(ctx: AccessContext, facilityId: string): boolean {
  return can(ctx, 'tenants', facilityId)
}

/** "012345678901" → "•••••8901" */
export function maskId(s: string | null | undefined): string {
  if (!s) return ''
  return '•••••' + s.slice(-4)
}

export function canDelete(ctx: AccessContext, perm: UsePermission, facilityId?: string): boolean {
  const deletePermission = DELETE_PERMISSION_OF[perm]
  return deletePermission !== undefined && can(ctx, perm, facilityId) && can(ctx, deletePermission, facilityId)
}

export function assertCanDelete(ctx: AccessContext, perm: UsePermission, facilityId?: string): void {
  if (facilityId !== undefined && !inScope(ctx, facilityId)) throw new NotFoundError()
  if (!canDelete(ctx, perm, facilityId)) throw new ForbiddenError()
}

export function missingUsePermissions(perms: Permission[]): UsePermission[] {
  return USE_PERMISSIONS.filter((perm) => {
    const deletePermission = DELETE_PERMISSION_OF[perm]
    return deletePermission !== undefined && perms.includes(deletePermission) && !perms.includes(perm)
  })
}
