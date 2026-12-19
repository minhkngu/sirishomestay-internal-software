export const USE_PERMISSIONS = [
  'facilities',
  'rooms',
  'hr',
  'hr_schedule',
  'hr_attendance',
  'hr_payroll',
  'payments',
  'payments_approve',
  'payments_pay',
  'tenants',
  'contracts',
  'meters',
  'invoices',
  'cashbook',
  'assets',
  'incidents',
  'contacts',
  'maintenance',
  'tasks',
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
  'rooms_delete',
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
/** Quyền Xem (chỉ xem, lấy thông tin): có quyền Sửa của cùng mục thì đã gồm quyền Xem. */
export const VIEW_PERMISSIONS = [
  'facilities_view',
  'rooms_view',
  'hr_view',
  'hr_schedule_view',
  'hr_attendance_view',
  'hr_payroll_view',
  'payments_view',
  'tenants_view',
  'contracts_view',
  'meters_view',
  'invoices_view',
  'cashbook_view',
  'assets_view',
  'incidents_view',
  'contacts_view',
  'maintenance_view',
  'short_term_guests_view',
  'housekeeping_view',
  'short_term_cash_view',
  'users_view',
  'templates_view',
  'settings_view',
] as const
export type ViewPermission = (typeof VIEW_PERMISSIONS)[number]
export const PERMISSIONS = [...USE_PERMISSIONS, ...VIEW_PERMISSIONS, ...DELETE_PERMISSIONS] as const
export type Permission = (typeof PERMISSIONS)[number]
export const DELETE_PERMISSION_OF: Partial<Record<UsePermission, DeletePermission>> = {
  rooms: 'rooms_delete',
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
export const VIEW_PERMISSION_OF: Partial<Record<UsePermission, ViewPermission>> = {
  facilities: 'facilities_view',
  rooms: 'rooms_view',
  hr: 'hr_view',
  hr_schedule: 'hr_schedule_view',
  hr_attendance: 'hr_attendance_view',
  hr_payroll: 'hr_payroll_view',
  payments: 'payments_view',
  tenants: 'tenants_view',
  contracts: 'contracts_view',
  meters: 'meters_view',
  invoices: 'invoices_view',
  cashbook: 'cashbook_view',
  assets: 'assets_view',
  incidents: 'incidents_view',
  contacts: 'contacts_view',
  maintenance: 'maintenance_view',
  short_term_guests: 'short_term_guests_view',
  housekeeping: 'housekeeping_view',
  short_term_cash: 'short_term_cash_view',
  users: 'users_view',
  templates: 'templates_view',
  settings: 'settings_view',
}
export const PERMISSION_GROUPS: {
  section: 'facilities_rooms' | 'long_term' | 'assets_incidents' | 'short_term' | 'hr' | 'finance' | 'system'
  label: string
  items: UsePermission[]
}[] = [
  { section: 'facilities_rooms', label: 'Cơ sở & phòng', items: ['facilities', 'rooms'] },
  {
    section: 'long_term',
    label: 'Khách dài hạn',
    items: ['tenants', 'contracts', 'meters', 'invoices', 'cashbook'],
  },
  {
    section: 'assets_incidents',
    label: 'Tài sản, sự cố & vận hành',
    items: ['assets', 'incidents', 'contacts', 'maintenance', 'tasks'],
  },
  { section: 'short_term', label: 'Khách ngắn hạn', items: ['short_term_guests', 'housekeeping', 'short_term_cash'] },
  { section: 'hr', label: 'Nhân sự', items: ['hr', 'hr_schedule', 'hr_attendance', 'hr_payroll'] },
  { section: 'finance', label: 'Tài chính, kế toán', items: ['payments', 'payments_approve', 'payments_pay'] },
  { section: 'system', label: 'Hệ thống', items: ['users', 'templates', 'import', 'settings', 'audit'] },
]
export const PERMISSION_LABELS: Record<Permission, string> = {
  facilities: 'Cơ sở',
  facilities_view: 'Xem cơ sở',
  rooms: 'Phòng',
  rooms_view: 'Xem phòng',
  rooms_delete: 'Xoá phòng',
  hr: 'Hồ sơ nhân viên',
  hr_schedule: 'Lịch làm việc',
  hr_attendance: 'Chấm công',
  hr_payroll: 'Bảng lương',
  payments: 'Yêu cầu thanh toán',
  payments_view: 'Xem yêu cầu thanh toán',
  payments_approve: 'Duyệt chi',
  payments_pay: 'Chi tiền',
  hr_schedule_view: 'Xem lịch làm việc',
  hr_attendance_view: 'Xem chấm công',
  hr_payroll_view: 'Xem bảng lương',
  hr_view: 'Xem hồ sơ nhân viên',
  tenants: 'Khách thuê',
  contracts: 'Hợp đồng',
  meters: 'Chỉ số',
  invoices: 'Hoá đơn',
  cashbook: 'Thu chi',
  assets: 'Tài sản',
  incidents: 'Sự cố',
  contacts: 'Liên hệ',
  maintenance: 'Bảo trì định kỳ',
  tasks: 'Giao việc',
  short_term_guests: 'Khách ngắn hạn',
  housekeeping: 'Dọn phòng',
  short_term_cash: 'Quỹ tiền mặt',
  users: 'Người dùng',
  templates: 'Mẫu giấy tờ',
  import: 'Nhập dữ liệu',
  settings: 'Cài đặt',
  audit: 'Nhật ký',
  tenants_view: 'Xem khách thuê',
  contracts_view: 'Xem hợp đồng',
  meters_view: 'Xem chỉ số',
  invoices_view: 'Xem hoá đơn',
  cashbook_view: 'Xem thu chi',
  assets_view: 'Xem tài sản',
  incidents_view: 'Xem sự cố',
  contacts_view: 'Xem liên hệ',
  maintenance_view: 'Xem bảo trì định kỳ',
  short_term_guests_view: 'Xem khách ngắn hạn',
  housekeeping_view: 'Xem dọn phòng',
  short_term_cash_view: 'Xem quỹ tiền mặt',
  users_view: 'Xem người dùng',
  templates_view: 'Xem mẫu giấy tờ',
  settings_view: 'Xem cài đặt',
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

/** Xem được: có quyền Xem hoặc quyền Sửa của mục đó (quyền Sửa đã gồm Xem). Ghi dữ liệu vẫn dùng `can` / `assertCan`. */
export function canView(ctx: AccessContext, perm: UsePermission, facilityId?: string): boolean {
  if (can(ctx, perm, facilityId)) return true
  const view = VIEW_PERMISSION_OF[perm]
  return view !== undefined && can(ctx, view, facilityId)
}

/** Danh mục dùng chung mọi cơ sở (loại phí, đơn vị, loại đồng hồ, tiện ích): cần quyền Cài đặt và phạm vi tất cả cơ sở. */
export function assertGlobalSettings(ctx: AccessContext): void {
  assertCan(ctx, 'settings')
  if (facilityScope(ctx) !== 'all') throw new ForbiddenError('Danh mục dùng chung chỉ quản trị sửa được')
}

export function assertCanView(ctx: AccessContext, perm: UsePermission, facilityId?: string): void {
  if (facilityId !== undefined && !inScope(ctx, facilityId)) throw new NotFoundError()
  if (!canView(ctx, perm, facilityId)) throw new ForbiddenError()
}

/** Quyền người dùng có trong nhóm, tính cả quyền Xem được suy ra từ quyền Sửa. Dùng khi kiểm tra có được cấp quyền đó cho người khác không. */
export function holdsPermission(ctx: AccessContext, perm: Permission): boolean {
  if (ctx.isAdmin || ctx.permissions.has(perm)) return true
  const use = (Object.keys(VIEW_PERMISSION_OF) as UsePermission[]).find((u) => VIEW_PERMISSION_OF[u] === perm)
  return use !== undefined && ctx.permissions.has(use)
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
