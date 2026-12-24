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
  'payments_direct',
  'finance_internal',
  'hr_attendance_approve',
  'hr_advance_approve',
  'tenants',
  'contracts',
  'meters',
  'invoices',
  'cashbook',
  'assets',
  'catalog',
  'purchasing',
  'incidents',
  'contacts',
  'maintenance',
  'tasks',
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
  'catalog_delete',
  'purchasing_delete',
  'contacts_delete',
  'maintenance_delete',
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
  'catalog_view',
  'purchasing_view',
  'incidents_view',
  'contacts_view',
  'maintenance_view',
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
  catalog: 'catalog_delete',
  purchasing: 'purchasing_delete',
  contacts: 'contacts_delete',
  maintenance: 'maintenance_delete',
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
  catalog: 'catalog_view',
  purchasing: 'purchasing_view',
  incidents: 'incidents_view',
  contacts: 'contacts_view',
  maintenance: 'maintenance_view',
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
    items: ['assets', 'catalog', 'purchasing', 'incidents', 'contacts', 'maintenance', 'tasks'],
  },
  { section: 'short_term', label: 'Khách ngắn hạn', items: ['housekeeping', 'short_term_cash'] },
  {
    section: 'hr',
    label: 'Nhân sự',
    items: ['hr', 'hr_schedule', 'hr_attendance', 'hr_payroll', 'hr_attendance_approve', 'hr_advance_approve'],
  },
  {
    section: 'finance',
    label: 'Tài chính, kế toán',
    items: ['payments', 'payments_approve', 'payments_pay', 'payments_direct', 'finance_internal'],
  },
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
  payments_direct: 'Lập phiếu không cần duyệt',
  finance_internal: 'Tài chính nội bộ',
  hr_attendance_approve: 'Duyệt sửa chấm công',
  hr_advance_approve: 'Duyệt ứng lương',
  hr_schedule_view: 'Xem lịch làm việc',
  hr_attendance_view: 'Xem chấm công',
  hr_payroll_view: 'Xem bảng lương',
  hr_view: 'Xem hồ sơ nhân viên',
  tenants: 'Khách hàng',
  contracts: 'Hợp đồng',
  meters: 'Chỉ số',
  invoices: 'Hoá đơn',
  cashbook: 'Thu chi',
  assets: 'Tài sản',
  catalog: 'Danh mục',
  purchasing: 'Mua hàng',
  incidents: 'Sự cố',
  contacts: 'Liên hệ',
  maintenance: 'Bảo trì định kỳ',
  tasks: 'Giao việc',
  housekeeping: 'Dọn phòng',
  short_term_cash: 'Quỹ tiền mặt',
  users: 'Người dùng',
  templates: 'Mẫu giấy tờ',
  import: 'Nhập dữ liệu',
  settings: 'Cài đặt',
  audit: 'Nhật ký',
  tenants_view: 'Xem khách hàng',
  contracts_view: 'Xem hợp đồng',
  meters_view: 'Xem chỉ số',
  invoices_view: 'Xem hoá đơn',
  cashbook_view: 'Xem thu chi',
  assets_view: 'Xem tài sản',
  catalog_view: 'Xem danh mục',
  purchasing_view: 'Xem mua hàng',
  incidents_view: 'Xem sự cố',
  contacts_view: 'Xem liên hệ',
  maintenance_view: 'Xem bảo trì định kỳ',
  housekeeping_view: 'Xem dọn phòng',
  short_term_cash_view: 'Xem quỹ tiền mặt',
  users_view: 'Xem người dùng',
  templates_view: 'Xem mẫu giấy tờ',
  settings_view: 'Xem cài đặt',
  tenants_delete: 'Xoá khách hàng',
  contracts_delete: 'Xoá hợp đồng',
  meters_delete: 'Xoá chỉ số',
  invoices_delete: 'Xoá hoá đơn',
  cashbook_delete: 'Xoá thu chi',
  assets_delete: 'Xoá tài sản và vật tư',
  catalog_delete: 'Xoá mẫu danh mục',
  purchasing_delete: 'Xoá lô mua hàng',
  contacts_delete: 'Xoá liên hệ',
  maintenance_delete: 'Xoá việc định kỳ',
  housekeeping_delete: 'Xoá lịch dọn phòng',
  short_term_cash_delete: 'Xoá quỹ tiền mặt',
}
const USE_DESCRIPTIONS: Record<UsePermission, string> = {
  facilities: 'Sửa thông tin cơ sở được cấp, ngừng hoặc dùng lại cơ sở. Chỉ quản trị viên được tạo hoặc xoá cơ sở.',
  rooms: 'Thêm, sửa phòng ở các cơ sở được cấp, kể cả sửa nhanh, ngừng hoặc dùng lại nhiều phòng cùng lúc.',
  hr: 'Thêm, sửa hồ sơ nhân viên: thông tin cá nhân, nhóm, ngày vào và nghỉ việc, tài khoản liên kết, mức lương, lịch chuẩn. Thấy số tài khoản ngân hàng đầy đủ. Hồ sơ đã có dữ liệu không xoá được, chỉ nhập ngày nghỉ việc.',
  hr_schedule:
    'Xếp ca và sửa lịch làm việc: thêm ca, kéo ca sang ngày khác, đổi nhân viên của ca (ca đã chấm công thì không đổi được).',
  hr_attendance:
    'Sửa bảng chấm công, nhập công từ Excel, quản lý ngày nghỉ và tăng ca. Duyệt yêu cầu sửa chấm công của nhân viên (không tự duyệt yêu cầu của mình, trừ quản trị viên) và xem mọi yêu cầu. Nhân viên tự chấm công và gửi yêu cầu sửa không cần quyền này.',
  hr_payroll:
    'Tính và chốt bảng lương, ghi thực chi lương, ứng lương (kèm biên nhận), vi phạm, thưởng và điều chỉnh lương. Thấy số tài khoản ngân hàng đầy đủ của nhân viên.',
  payments:
    'Quyền cũ, nay chỉ còn để xem phiếu như mức Chỉ xem. Ai cũng lập được phiếu ở các cơ sở được cấp, không cần quyền này.',
  payments_approve:
    'Duyệt hoặc từ chối phiếu Đề nghị chi đang chờ duyệt ở các cơ sở được cấp; thấy số tài khoản đầy đủ trên phiếu. Không tự duyệt phiếu mình lập, trừ quản trị viên. Mặc định có luôn Tài chính nội bộ.',
  payments_pay:
    'Bấm Đã chi phiếu đã duyệt, kèm chứng từ, và dùng Quỹ kế toán: nạp, rút, sửa phương thức hoặc chứng từ khoản đã chi, hoàn phiếu đã chi. Không chỉnh được giá phiếu đã duyệt. Thấy số tài khoản đầy đủ trên phiếu. Mặc định có luôn Tài chính nội bộ.',
  payments_direct:
    'Phiếu mình lập vào thẳng Chờ chi, không qua bước duyệt; khi chưa chi thì sửa được ngay ở Đề nghị chi.',
  finance_internal:
    'Xem các phiếu "nội bộ" (vd. chi lương, thanh toán bên ngoài), được đánh dấu phiếu mình lập là nội bộ, và xoá được phiếu đã chi mà mình xem được. Người có Duyệt chi hoặc Chi tiền mặc định có quyền này. Người không có quyền này không thấy phiếu nội bộ; duyệt và chi phiếu nội bộ vẫn cần quyền Duyệt chi, Chi tiền. Quản trị viên luôn thấy.',
  hr_attendance_approve:
    'Duyệt hoặc từ chối yêu cầu sửa chấm công của nhân viên, trên web và trên Telegram. Không tự duyệt yêu cầu của mình, trừ quản trị viên. Cài đặt nhận tin Telegram chỉ chọn người nhận trong những người có quyền này.',
  hr_advance_approve:
    'Duyệt hoặc từ chối yêu cầu ứng lương của nhân viên, trên web và trên Telegram. Không tự duyệt yêu cầu của mình, trừ quản trị viên. Chi tiền ứng vẫn cần quyền Chi tiền.',
  tenants:
    'Thêm, sửa hồ sơ khách hàng (ngắn hạn và dài hạn) và giấy tờ của khách ở các cơ sở được cấp. Chỉ quyền Sửa mới thấy đầy đủ số passport, CCCD và ảnh giấy tờ. Cũng mở được trang Dọn phòng.',
  contracts:
    'Lập, sửa hợp đồng thuê và hợp đồng cọc, phụ lục, biên bản bàn giao (kèm ảnh bàn giao và bản hợp đồng đã ký); xuất ra Word hoặc PDF.',
  meters: 'Ghi chỉ số điện, nước, quản lý đồng hồ của phòng và sửa chỉ số đã ghi ở các cơ sở được cấp.',
  invoices: 'Tạo, sửa hoá đơn tháng cho hợp đồng; xuất hoá đơn và phiếu thu ra PDF.',
  cashbook:
    'Ghi thu và cọc từ khách dài hạn ở trang Giao dịch khách dài hạn. Trang này không tạo khoản chi trực tiếp (chi đi qua Đề nghị chi).',
  assets: 'Quản lý Tài sản: thêm, sửa tài sản và vật tư, chuyển vị trí, thay thế, thanh lý.',
  catalog:
    'Quản lý Danh mục sản phẩm: thêm, sửa mẫu tài sản và vật tư dùng để chọn khi mua hàng hoặc nhập đồ có sẵn. Người có quyền Tài sản hoặc Mua hàng vẫn xem được danh mục để chọn.',
  purchasing:
    'Quản lý Mua hàng: lập, sửa lô mua, ghi khoản chi và phân bổ. Được chi tiền mặt cho khoản mua tài sản mà không cần quyền Quỹ tiền mặt, nhưng không xem được số dư quỹ. Nhận hàng vào kho cần thêm quyền Sửa tài sản.',
  incidents:
    'Báo sự cố ở các cơ sở được cấp và được chọn làm người thực hiện, người theo dõi. Xem và sửa từng sự cố theo tên trong sự cố, không theo quyền này: người thực hiện xem, sửa, đổi trạng thái và xoá; người theo dõi chỉ xem và trao đổi. Không có tên thì không xem được, kể cả quản trị viên và người báo.',
  contacts:
    'Thêm, sửa liên hệ thợ và nhà cung cấp, kể cả số tài khoản ngân hàng. Không có quyền này vẫn thấy tên, số điện thoại trong sự cố nhưng không thấy số tài khoản.',
  maintenance: 'Lập, sửa các việc bảo trì định kỳ và nhật ký đã làm (kèm ảnh) ở các cơ sở được cấp.',
  tasks:
    'Tạo và giao việc ở trang Công việc. Xem và sửa từng việc theo tên trong việc, không theo quyền này: người thực hiện xem, sửa, đổi trạng thái và xoá; người theo dõi chỉ xem và trao đổi. Không có tên thì không xem được, kể cả quản trị viên và người giao.',
  housekeeping: 'Xếp, sửa lịch dọn phòng ở các cơ sở được cấp. Người có quyền Khách hàng cũng mở được trang này.',
  short_term_cash: 'Xem số dư và ghi thu, chi trong Quỹ tiền mặt của khách ngắn hạn.',
  users:
    'Xem danh sách người dùng, tạo và sửa vai trò (mẫu quyền); chỉ cấp được quyền chính mình đang có. Thêm, sửa, khoá người dùng và đặt mật khẩu cho người khác là việc của quản trị viên.',
  templates: 'Soạn, sửa mẫu hợp đồng, phụ lục, biên bản bằng trình soạn trong ứng dụng.',
  import:
    'Nhập từ Excel: cơ sở và phòng, khách thuê, hợp đồng thuê, số dư cọc, công nợ, chỉ số điện nước, tài sản; chỉ nhập vào các cơ sở được cấp.',
  settings:
    'Mở trang Cài đặt: Telegram và người duyệt, mẫu ca, ngày lễ, quy chuẩn vi phạm, chấm công theo vị trí, loại phí, tiện ích… Danh mục dùng chung mọi cơ sở chỉ người có phạm vi tất cả cơ sở mới sửa được.',
  audit:
    'Xem toàn bộ Nhật ký thay đổi (ai sửa gì, lúc nào). Không có quyền này vẫn xem được lịch sử từng dòng ở các trang mình có quyền.',
}
const VIEW_DESCRIPTIONS: Partial<Record<ViewPermission, string>> = {
  facilities_view: 'Xem thông tin các cơ sở được cấp, không sửa được.',
  rooms_view: 'Xem danh sách và chi tiết phòng ở các cơ sở được cấp, không sửa được.',
  hr_view: 'Xem hồ sơ nhân viên, không sửa được; số tài khoản ngân hàng hiện đã che, chỉ còn 4 số cuối.',
  hr_schedule_view: 'Xem lịch làm việc và ngày nghỉ, không sửa được. Không thấy loại công và giờ chấm công thực tế.',
  hr_attendance_view: 'Xem bảng chấm công, ngày nghỉ, tăng ca; không sửa, không duyệt yêu cầu sửa chấm công.',
  hr_payroll_view: 'Xem bảng lương, thực chi, ứng lương, vi phạm; không sửa được.',
  payments_view: 'Xem mọi phiếu Đề nghị chi ở các cơ sở được cấp, trừ phiếu nội bộ.',
  tenants_view:
    'Xem hồ sơ khách hàng ở các cơ sở được cấp, không sửa được. Số passport, CCCD hiện đã che và không xem được ảnh giấy tờ.',
  users_view: 'Xem danh sách người dùng và vai trò, không sửa được.',
  settings_view: 'Xem trang Cài đặt, không sửa được.',
  incidents_view:
    'Mở được trang Sự cố nhưng không xem được sự cố nào: chỉ người có tên trong sự cố mới xem được, và chỉ người có quyền Sửa sự cố hoặc quản trị viên mới được chọn vào sự cố.',
}
const DELETE_DESCRIPTIONS: Record<DeletePermission, string> = {
  rooms_delete: 'Xoá phòng, kể cả xoá nhiều phòng cùng lúc; xoá kèm dữ liệu gắn với phòng. Cần có quyền Sửa phòng.',
  tenants_delete: 'Xoá hồ sơ khách hàng tạo nhầm (chưa gắn chứng từ nào). Cần có quyền Sửa khách hàng.',
  contracts_delete:
    'Xoá hợp đồng; mỗi lần sửa hay xoá đều được chụp lại để xem lịch sử và khôi phục. Cần có quyền Sửa hợp đồng.',
  meters_delete: 'Xoá chỉ số đã ghi. Cần có quyền Sửa chỉ số.',
  invoices_delete: 'Xoá hoá đơn. Cần có quyền Sửa hoá đơn.',
  cashbook_delete: 'Xoá giao dịch thu, cọc của khách dài hạn. Cần có quyền Sửa thu chi.',
  assets_delete: 'Xoá tài sản và vật tư. Cần có quyền Sửa tài sản.',
  catalog_delete: 'Xoá mẫu danh mục chưa được dùng. Cần có quyền Sửa danh mục.',
  purchasing_delete: 'Xoá lô mua hàng và khoản chi của lô. Cần có quyền Sửa mua hàng.',
  contacts_delete: 'Xoá liên hệ. Cần có quyền Sửa liên hệ.',
  maintenance_delete: 'Xoá việc bảo trì định kỳ. Cần có quyền Sửa bảo trì định kỳ.',
  housekeeping_delete: 'Xoá lịch dọn phòng. Cần có quyền Sửa dọn phòng.',
  short_term_cash_delete: 'Xoá khoản ghi trong Quỹ tiền mặt. Cần có quyền Sửa quỹ tiền mặt.',
}
/** Mô tả từng quyền, dùng ở bảng phân quyền. Quyền Xem không có mô tả riêng thì dùng câu chung. */
export const PERMISSION_DESCRIPTIONS: Record<Permission, string> = Object.fromEntries(
  PERMISSIONS.map((p) => [
    p,
    (USE_DESCRIPTIONS as Record<string, string>)[p] ??
      (DELETE_DESCRIPTIONS as Record<string, string>)[p] ??
      VIEW_DESCRIPTIONS[p as ViewPermission] ??
      `${PERMISSION_LABELS[p]}: chỉ xem, không thêm, sửa hay xoá được.`,
  ]),
) as Record<Permission, string>

import { ForbiddenError, NotFoundError } from './errors'

export { ForbiddenError, NotFoundError }

export type AccessContext = {
  userId: string
  email: string
  fullName: string
  permissions: Set<Permission>
  facilityIds: Set<string>
  /** Tổng số cơ sở trong hệ thống lúc nạp quyền; thiếu thì không biết ai thấy tất cả toà. */
  facilityCount?: number
  /**
   * Được gán "tất cả cơ sở", kể cả cơ sở mở sau này. Chưa bật cho ai khi chưa chốt cách cấp phạm vi tương lai:
   * thiếu thì dùng quy tắc cũ (số toà được gán ≥ số toà đang có).
   */
  allFacilities?: boolean
  /** Nơi cấp từng quyền (cấp riêng, vai trò nào) để hiện trên thẻ quyền hiệu lực; không có khi quyền được chỉnh tạm. */
  permissionSources?: ReadonlyMap<Permission, string[]>
  /** Quyền quản trị toàn hệ thống. */
  isAdmin: boolean
  /** Có giá trị khi quản trị viên đang xem thử như tài khoản khác (mọi thay đổi bị huỷ, không lưu). */
  sandbox?: { realUserId: string; realName: string }
  /** Soi quyền: chỉ gắn khi đang xem thử, nhận từng lần kiểm quyền. */
  trace?: (entry: AccessTraceEntry) => void
}

export type AccessCheckKind = 'view' | 'do' | 'delete'
export type AccessTraceReason = 'admin' | 'granted' | 'missing_permission' | 'out_of_scope'
export type AccessTraceEntry = {
  permission: Permission
  kind: AccessCheckKind
  /** Không có: hỏi không kèm cơ sở; null: bản ghi Chung hoặc mất cơ sở. */
  facilityId?: string | null
  allowed: boolean
  reason: AccessTraceReason
  /** Nơi cấp quyền đang dùng (cấp riêng, vai trò nào). */
  sources: string[]
}

function inScope(ctx: AccessContext, facilityId: string): boolean {
  return ctx.isAdmin || ctx.facilityIds.has(facilityId)
}

/** Khách thuê mất cơ sở (cơ sở bị xoá) không thuộc phạm vi cơ sở nào: chỉ admin thấy. Dùng làm id cơ sở khi kiểm quyền. */
export const NO_FACILITY = '00000000-0000-0000-0000-000000000000'
export const facilityKey = (facilityId: string | null): string => facilityId ?? NO_FACILITY

/** Quản trị viên, hoặc người được gán đủ mọi cơ sở đang có: được thấy và thao tác khoản chung (không thuộc cơ sở nào). */
export function seesAllFacilities(ctx: AccessContext): boolean {
  if (ctx.isAdmin || ctx.allFacilities) return true
  return ctx.facilityCount !== undefined && ctx.facilityCount > 0 && ctx.facilityIds.size >= ctx.facilityCount
}

function holds(ctx: AccessContext, perm: Permission): boolean {
  return ctx.isAdmin || ctx.permissions.has(perm)
}

function holdsView(ctx: AccessContext, perm: UsePermission): boolean {
  const view = VIEW_PERMISSION_OF[perm]
  return holds(ctx, perm) || (view !== undefined && holds(ctx, view))
}

function holdsDelete(ctx: AccessContext, perm: UsePermission): boolean {
  const del = DELETE_PERMISSION_OF[perm]
  return del !== undefined && (ctx.isAdmin || (holds(ctx, perm) && holds(ctx, del)))
}

/** Quyết định một lần kiểm quyền và ghi lại cho Soi quyền. Mọi hàm kiểm công khai đi qua đây đúng một lần. */
function decide(
  ctx: AccessContext,
  permission: Permission,
  kind: AccessCheckKind,
  facilityId: string | null | undefined,
  scoped: boolean,
  granted: boolean,
): boolean {
  const allowed = ctx.isAdmin ? granted : scoped && granted
  if (ctx.trace) {
    const related =
      kind === 'view'
        ? [permission, VIEW_PERMISSION_OF[permission as UsePermission]]
        : kind === 'delete'
          ? [permission, DELETE_PERMISSION_OF[permission as UsePermission]]
          : [permission]
    const sources = [...new Set(related.flatMap((p) => (p ? (ctx.permissionSources?.get(p) ?? []) : [])))]
    const reason = ctx.isAdmin ? 'admin' : !scoped ? 'out_of_scope' : granted ? 'granted' : 'missing_permission'
    ctx.trace({ permission, kind, facilityId, allowed, reason, sources })
  }
  return allowed
}

const assigned = (ctx: AccessContext, facilityId?: string) =>
  facilityId === undefined || ctx.facilityIds.has(facilityId)

export function can(ctx: AccessContext, perm: Permission, facilityId?: string): boolean {
  return decide(ctx, perm, 'do', facilityId, assigned(ctx, facilityId), holds(ctx, perm))
}

/** Xem được: có quyền Xem hoặc quyền Sửa của mục đó (quyền Sửa đã gồm Xem). Ghi dữ liệu vẫn dùng `can` / `assertCan`. */
export function canView(ctx: AccessContext, perm: UsePermission, facilityId?: string): boolean {
  return decide(ctx, perm, 'view', facilityId, assigned(ctx, facilityId), holdsView(ctx, perm))
}

/** Danh mục dùng chung mọi cơ sở (loại phí, đơn vị, loại đồng hồ, tiện ích): cần quyền Cài đặt và phạm vi tất cả cơ sở. */
export function assertGlobalSettings(ctx: AccessContext): void {
  assertCan(ctx, 'settings')
  if (facilityScope(ctx) !== 'all') throw new ForbiddenError('Danh mục dùng chung chỉ quản trị sửa được')
}

export function assertCanView(ctx: AccessContext, perm: UsePermission, facilityId?: string): void {
  const allowed = canView(ctx, perm, facilityId)
  if (facilityId !== undefined && !inScope(ctx, facilityId)) throw new NotFoundError()
  if (!allowed) throw new ForbiddenError()
}

/** Quyền người dùng có trong nhóm, tính cả quyền Xem được suy ra từ quyền Sửa. Dùng khi kiểm tra có được cấp quyền đó cho người khác không. */
export function holdsPermission(ctx: AccessContext, perm: Permission): boolean {
  if (ctx.isAdmin || ctx.permissions.has(perm)) return true
  const use = (Object.keys(VIEW_PERMISSION_OF) as UsePermission[]).find((u) => VIEW_PERMISSION_OF[u] === perm)
  return use !== undefined && ctx.permissions.has(use)
}

/** Ném NotFoundError khi cơ sở ngoài phạm vi (không lộ sự tồn tại), ForbiddenError khi thiếu nhóm quyền. */
export function assertCan(ctx: AccessContext, perm: Permission, facilityId?: string): void {
  const allowed = can(ctx, perm, facilityId)
  if (facilityId !== undefined && !inScope(ctx, facilityId)) throw new NotFoundError()
  if (!allowed) throw new ForbiddenError()
}

export function facilityScope(ctx: AccessContext): string[] | 'all' {
  return ctx.isAdmin ? 'all' : [...ctx.facilityIds]
}

/** Số passport/CCCD và ảnh giấy tờ chỉ người có quyền Khách hàng tại cơ sở đó xem được. */
export function canViewTenantIdentity(ctx: AccessContext, facilityId: string): boolean {
  return can(ctx, 'tenants', facilityId)
}

/** "012345678901" → "•••••8901" */
export function maskId(s: string | null | undefined): string {
  if (!s) return ''
  return '•••••' + s.slice(-4)
}

export function canDelete(ctx: AccessContext, perm: UsePermission, facilityId?: string): boolean {
  return decide(ctx, perm, 'delete', facilityId, assigned(ctx, facilityId), holdsDelete(ctx, perm))
}

export function assertCanDelete(ctx: AccessContext, perm: UsePermission, facilityId?: string): void {
  const allowed = canDelete(ctx, perm, facilityId)
  if (facilityId !== undefined && !inScope(ctx, facilityId)) throw new NotFoundError()
  if (!allowed) throw new ForbiddenError()
}

export function missingUsePermissions(perms: Permission[]): UsePermission[] {
  return USE_PERMISSIONS.filter((perm) => {
    const deletePermission = DELETE_PERMISSION_OF[perm]
    return deletePermission !== undefined && perms.includes(deletePermission) && !perms.includes(perm)
  })
}

// ---------------------------------------------------------------------------
// Danh mục quyền theo nhóm dữ liệu và hành động (kế hoạch đề án, đầu việc 02)
// ---------------------------------------------------------------------------

/** Bốn mức trên ma trận phân quyền: Không có, Chỉ xem, Sửa, Sửa & xoá. */
export type PageAccessLevel = 'none' | 'view' | 'edit' | 'delete'

const LEVEL_ORDER: PageAccessLevel[] = ['none', 'view', 'edit', 'delete']

export type CatalogItem = {
  /** Mã quyền "Sửa" (hoặc quyền hành động) của mục. */
  id: UsePermission
  /** `data`: nhóm dữ liệu có bốn mức; `action`: công tắc riêng; `compat`: giữ lại để tương thích, không hiện trên ma trận. */
  kind: 'data' | 'action' | 'compat'
  section: (typeof PERMISSION_GROUPS)[number]['section']
  label: string
  /** Mức cao nhất mà nghiệp vụ hỗ trợ: có quyền Xoá thì tới `delete`, có quyền Xem thì tới `edit`. */
  maxLevel: PageAccessLevel
  viewPermission?: ViewPermission
  deletePermission?: DeletePermission
}

/** Các mục không có trong danh sách quyền Xem: hành động thuần và nhóm tương thích. */
const ACTION_IDS: readonly UsePermission[] = [
  'payments_approve',
  'payments_pay',
  'payments_direct',
  'finance_internal',
  'hr_advance_approve',
  'hr_attendance_approve',
  'tasks',
  'import',
  'audit',
]
/** Quyền Danh mục không còn là mục menu riêng nhưng vẫn cấp được: người chỉ quản lý mẫu giữ nguyên phạm vi. */
const COMPAT_IDS: readonly UsePermission[] = ['catalog']

/** Người dùng thường tối đa Chỉ xem; thêm, sửa tài khoản và vai trò là việc của quản trị viên (chuyển dần, xem kế hoạch). */
const MAX_LEVEL_OVERRIDE: Partial<Record<UsePermission, PageAccessLevel>> = { users: 'view', payments: 'view' }

export const PERMISSION_CATALOG: readonly CatalogItem[] = PERMISSION_GROUPS.flatMap((g) =>
  g.items.map((id): CatalogItem => {
    const viewPermission = VIEW_PERMISSION_OF[id]
    const deletePermission = DELETE_PERMISSION_OF[id]
    const kind = ACTION_IDS.includes(id) ? 'action' : COMPAT_IDS.includes(id) ? 'compat' : 'data'
    const supported: PageAccessLevel = deletePermission ? 'delete' : 'edit'
    return {
      id,
      kind,
      section: g.section,
      label: PERMISSION_LABELS[id],
      maxLevel: MAX_LEVEL_OVERRIDE[id] ?? (kind === 'action' ? 'edit' : supported),
      viewPermission,
      deletePermission,
    }
  }),
)

export const DATA_PERMISSIONS: readonly UsePermission[] = PERMISSION_CATALOG.filter((i) => i.kind === 'data').map(
  (i) => i.id,
)
export const ACTION_PERMISSIONS: readonly UsePermission[] = PERMISSION_CATALOG.filter((i) => i.kind === 'action').map(
  (i) => i.id,
)

function catalogItem(page: UsePermission): CatalogItem {
  const item = PERMISSION_CATALOG.find((i) => i.id === page)
  if (!item) throw new Error(`Không có trong danh mục quyền: ${page}`)
  return item
}

/** Mức hiện có của một mục trong tập quyền: Sửa & xoá > Sửa > Xem > Không có. Quyền Sửa đã gồm Xem. */
export function pageLevelOf(perms: ReadonlySet<Permission>, page: UsePermission): PageAccessLevel {
  const item = catalogItem(page)
  if (item.deletePermission && perms.has(item.deletePermission) && perms.has(page)) return 'delete'
  if (perms.has(page)) return 'edit'
  if (item.viewPermission && perms.has(item.viewPermission)) return 'view'
  return 'none'
}

/**
 * Đặt mức của một mục, trả tập quyền mới (không sửa tập gốc). Mức vượt trần của mục bị hạ về trần;
 * mức Chỉ xem của mục không có quyền Xem riêng (hành động thuần) hạ về Không có.
 */
export function applyPageLevel(
  perms: ReadonlySet<Permission>,
  page: UsePermission,
  level: PageAccessLevel,
): Set<Permission> {
  const item = catalogItem(page)
  const next = new Set(perms)
  next.delete(page)
  if (item.viewPermission) next.delete(item.viewPermission)
  if (item.deletePermission) next.delete(item.deletePermission)
  let want = LEVEL_ORDER.indexOf(level) > LEVEL_ORDER.indexOf(item.maxLevel) ? item.maxLevel : level
  if (want === 'view' && !item.viewPermission) want = 'none'
  if (want === 'view' && item.viewPermission) next.add(item.viewPermission)
  if (want === 'edit' || want === 'delete') next.add(page)
  if (want === 'delete' && item.deletePermission) next.add(item.deletePermission)
  return next
}

// ---------------------------------------------------------------------------
// Quyết định theo bản ghi, có chính sách tường minh cho bản ghi không thuộc cơ sở nào
// ---------------------------------------------------------------------------

/**
 * Bản ghi không có cơ sở (khoản Chung, hồ sơ mất cơ sở):
 * - `all_facilities`: cần quyền hành động và phạm vi tất cả cơ sở;
 * - `admin_only`: chỉ quản trị viên.
 */
export type NullFacilityPolicy = 'all_facilities' | 'admin_only'

function recordInScope(ctx: AccessContext, facilityId: string | null, nullPolicy: NullFacilityPolicy): boolean {
  if (ctx.isAdmin) return true
  if (facilityId === null) return nullPolicy === 'all_facilities' && seesAllFacilities(ctx)
  return ctx.facilityIds.has(facilityId)
}

export function canOnRecord(
  ctx: AccessContext,
  perm: Permission,
  facilityId: string | null,
  nullPolicy: NullFacilityPolicy,
): boolean {
  return decide(ctx, perm, 'do', facilityId, recordInScope(ctx, facilityId, nullPolicy), holds(ctx, perm))
}

export function canViewOnRecord(
  ctx: AccessContext,
  perm: UsePermission,
  facilityId: string | null,
  nullPolicy: NullFacilityPolicy,
): boolean {
  return decide(ctx, perm, 'view', facilityId, recordInScope(ctx, facilityId, nullPolicy), holdsView(ctx, perm))
}

export function canDeleteOnRecord(
  ctx: AccessContext,
  perm: UsePermission,
  facilityId: string | null,
  nullPolicy: NullFacilityPolicy,
): boolean {
  return decide(ctx, perm, 'delete', facilityId, recordInScope(ctx, facilityId, nullPolicy), holdsDelete(ctx, perm))
}

/** Ngoài phạm vi thì ném NotFoundError (không lộ sự tồn tại), thiếu quyền thì ForbiddenError. */
export function assertCanOnRecord(
  ctx: AccessContext,
  perm: Permission,
  facilityId: string | null,
  nullPolicy: NullFacilityPolicy,
): void {
  const allowed = canOnRecord(ctx, perm, facilityId, nullPolicy)
  if (!recordInScope(ctx, facilityId, nullPolicy)) throw new NotFoundError()
  if (!allowed) throw new ForbiddenError()
}

export function assertCanDeleteOnRecord(
  ctx: AccessContext,
  perm: UsePermission,
  facilityId: string | null,
  nullPolicy: NullFacilityPolicy,
): void {
  const allowed = canDeleteOnRecord(ctx, perm, facilityId, nullPolicy)
  if (!recordInScope(ctx, facilityId, nullPolicy)) throw new NotFoundError()
  if (!allowed) throw new ForbiddenError()
}

/** Nhãn nguồn của quyền cấp riêng trên thẻ quyền hiệu lực. */
export const OWN_PERMISSION_SOURCE = 'Cấp riêng'
export const roleSourceLabel = (roleName: string) => `Vai trò ${roleName}`
