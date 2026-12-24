/** Danh sách đường dẫn thuần (không kéo icon React để E2E/Node dùng trực tiếp). */
export const NAV_ROUTES = [
  { href: '/', label: 'Nhắc việc' },
  { href: '/tasks', label: 'Công việc' },
  { href: '/approvals', label: 'Duyệt' },
  { href: '/facilities', label: 'Cơ sở' },
  { href: '/rooms', label: 'Phòng' },
  { href: '/payments', label: 'Đề nghị chi' },
  { href: '/cashbook', label: 'Giao dịch khách dài hạn' },
  { href: '/finance-cash', label: 'Quỹ kế toán' },
  { href: '/short-term-cash', label: 'Quỹ tiền mặt' },
  { href: '/tenants', label: 'Khách hàng' },
  { href: '/contracts', label: 'Hợp đồng' },
  { href: '/meters', label: 'Chỉ số' },
  { href: '/invoices', label: 'Hoá đơn' },
  { href: '/incidents', label: 'Sự cố' },
  { href: '/maintenance', label: 'Bảo trì định kỳ' },
  { href: '/assets', label: 'Tài sản' },
  { href: '/purchasing', label: 'Mua hàng' },
  { href: '/contacts', label: 'Liên hệ' },
  { href: '/housekeeping', label: 'Dọn phòng' },
  { href: '/hr', label: 'Nhân viên' },
  { href: '/hr/timesheet', label: 'Lịch & công' },
  { href: '/hr/payroll', label: 'Lương' },
  { href: '/my-schedule', label: 'Lịch & công của tôi' },
  { href: '/my-payroll', label: 'Lương của tôi' },
  { href: '/my-advances', label: 'Ứng lương của tôi' },
  { href: '/users', label: 'Người dùng' },
  { href: '/settings', label: 'Cài đặt' },
  { href: '/templates', label: 'Mẫu giấy tờ' },
  { href: '/import', label: 'Nhập dữ liệu' },
  { href: '/audit', label: 'Nhật ký' },
] as const

type SpaceTab = { href: string; label: string; requires?: 'hr_attendance' }

/**
 * Không gian Nhân sự và Của tôi: một mục menu, mỗi trang là một tab, giữ nguyên đường dẫn.
 * Tab đầu là đích của mục menu; `requires` chỉ cần khi tab đòi quyền hẹp hơn mục menu.
 */
export const SPACES: readonly { label: string; tabs: readonly SpaceTab[] }[] = [
  {
    label: 'Lịch & công',
    tabs: [
      { href: '/hr/timesheet', label: 'Ca & công' },
      { href: '/hr/leaves', label: 'Ngày nghỉ', requires: 'hr_attendance' },
      { href: '/hr/overtime', label: 'Tăng ca', requires: 'hr_attendance' },
    ],
  },
  {
    label: 'Lương',
    tabs: [
      { href: '/hr/payroll', label: 'Bảng tính' },
      { href: '/hr/payments', label: 'Thực chi' },
      { href: '/hr/advances', label: 'Ứng lương' },
      { href: '/hr/violations', label: 'Vi phạm' },
    ],
  },
  {
    label: 'Lịch & công của tôi',
    tabs: [
      { href: '/my-schedule', label: 'Chấm công' },
      { href: '/my-leaves', label: 'Ngày nghỉ' },
      { href: '/my-overtime', label: 'Tăng ca' },
    ],
  },
  {
    label: 'Lương của tôi',
    tabs: [
      { href: '/my-payroll', label: 'Phiếu lương' },
      { href: '/my-violations', label: 'Vi phạm' },
    ],
  },
]

/** Trang là tab phụ, không có mục menu riêng. */
export const SUB_ROUTES = SPACES.flatMap((space) =>
  space.tabs.slice(1).map((tab) => ({ href: tab.href, label: tab.label, parent: space.tabs[0].href })),
)

/** Mục menu cần tô sáng khi đang ở `pathname`. */
export function menuPathOf(pathname: string): string {
  const sub = SUB_ROUTES.find((r) => pathname === r.href || pathname.startsWith(`${r.href}/`))
  return sub ? sub.parent : pathname
}

/**
 * Đường cũ không còn mục menu riêng: mở tiếp về đích mới, giữ nguyên bộ lọc (query). Ghim, link Telegram và F5 cũ vẫn dùng được.
 * `/short-term-guests/new` và `/short-term-guests/[id]` vẫn là popup tạo và chi tiết lần ở, không nằm trong danh sách này.
 */
export const LEGACY_ROUTES: readonly { href: string; to: string }[] = [
  { href: '/short-term-guests', to: '/tenants' },
  { href: '/catalog', to: '/assets' },
  ...SUB_ROUTES.map((r) => ({ href: r.href, to: r.parent })),
]

/** Đổi đường dẫn đã lưu (ghim, ẩn mục) từ đường cũ sang đích mới. */
export function currentHref(href: string): string {
  return LEGACY_ROUTES.find((r) => r.href === href)?.to ?? href
}
