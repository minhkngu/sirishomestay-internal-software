import {
  ClockCountdownIcon as AlarmClockPlus,
  WarningIcon as AlertTriangle,
  MoneyIcon as Banknote,
  BellRingingIcon as BellRing,
  StackIcon as Boxes,
  BuildingsIcon as Building2,
  CalendarCheckIcon as CalendarCheck,
  CalendarSlashIcon as CalendarOff,
  CalendarDotsIcon as CalendarDays,
  AddressBookIcon as Contact,
  ClipboardTextIcon as ClipboardList,
  CoinsIcon as Coins,
  CreditCardIcon as CreditCard,
  DoorOpenIcon as DoorOpen,
  FileTextIcon as FileText,
  FileArrowUpIcon as FileUp,
  GaugeIcon as Gauge,
  HandCoinsIcon as HandCoins,
  ClockCounterClockwiseIcon as History,
  IdentificationCardIcon as IdCard,
  ListChecksIcon as ListChecks,
  PackageIcon as Package,
  ReceiptIcon as Receipt,
  GearIcon as Settings,
  SealCheckIcon as BadgeCheck,
  ShieldWarningIcon as ShieldAlert,
  ShoppingCartIcon as ShoppingCart,
  UserCheckIcon as UserCheck,
  UsersIcon as Users,
  UserGearIcon as UserCog,
  WalletIcon as Wallet,
  WrenchIcon as Wrench,
} from '@phosphor-icons/react/ssr'
import type { Icon } from '@phosphor-icons/react'
import { canView, type AccessContext, type UsePermission } from '@/domain/access'

/** Tám nhóm điều hướng theo đề án; mã nhóm ổn định, tên hiển thị ở `NAV_SECTION_LABELS`. */
export type NavSection = 'today' | 'rooms' | 'guests' | 'operations' | 'finance' | 'hr' | 'self' | 'admin'

export const NAV_SECTION_ORDER: NavSection[] = [
  'today',
  'rooms',
  'guests',
  'operations',
  'finance',
  'hr',
  'self',
  'admin',
]

export const NAV_SECTION_LABELS: Record<NavSection, string> = {
  today: 'Hôm nay',
  rooms: 'Phòng & cơ sở',
  guests: 'Khách & lưu trú',
  operations: 'Vận hành',
  finance: 'Tài chính',
  hr: 'Nhân sự',
  self: 'Của tôi',
  admin: 'Quản trị',
}

export type NavItem = {
  /** Mã ổn định của mục: không đổi khi đổi tên hay đường dẫn, để ghim và ẩn mục không vỡ. */
  id: string
  href: string
  label: string
  /** Tên ngắn cho thanh dưới, dùng khi tên đầy đủ không vừa hai dòng. */
  tabLabel?: string
  icon: Icon
  section: NavSection
  requires?: UsePermission | UsePermission[]
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'reminders', href: '/', label: 'Nhắc việc', icon: BellRing, section: 'today' },
  { id: 'tasks', href: '/tasks', label: 'Công việc', icon: ListChecks, section: 'today' },
  {
    id: 'approvals',
    href: '/approvals',
    label: 'Duyệt',
    icon: BadgeCheck,
    section: 'today',
    // Ai cũng thấy: người duyệt xem đơn cần xử lý, nhân viên xem lại các yêu cầu mình đã gửi.
  },
  { id: 'rooms', href: '/rooms', label: 'Phòng', icon: DoorOpen, section: 'rooms', requires: 'rooms' },
  { id: 'facilities', href: '/facilities', label: 'Cơ sở', icon: Building2, section: 'rooms', requires: 'facilities' },
  { id: 'customers', href: '/tenants', label: 'Khách thuê', icon: Users, section: 'guests', requires: 'tenants' },
  { id: 'contracts', href: '/contracts', label: 'Hợp đồng', icon: FileText, section: 'guests', requires: 'contracts' },
  { id: 'meters', href: '/meters', label: 'Chỉ số', icon: Gauge, section: 'guests', requires: 'meters' },
  { id: 'invoices', href: '/invoices', label: 'Hoá đơn', icon: Receipt, section: 'guests', requires: 'invoices' },
  {
    id: 'stays',
    href: '/short-term-guests',
    label: 'Khách ngắn hạn',
    icon: UserCheck,
    section: 'guests',
    requires: 'short_term_guests',
  },
  {
    id: 'housekeeping',
    href: '/housekeeping',
    label: 'Dọn phòng',
    icon: CalendarCheck,
    section: 'operations',
    requires: ['housekeeping', 'short_term_guests'],
  },
  {
    id: 'incidents',
    href: '/incidents',
    label: 'Sự cố',
    icon: AlertTriangle,
    section: 'operations',
    requires: 'incidents',
  },
  {
    id: 'maintenance',
    href: '/maintenance',
    label: 'Bảo trì định kỳ',
    icon: Wrench,
    section: 'operations',
    requires: 'maintenance',
  },
  { id: 'assets', href: '/assets', label: 'Tài sản', icon: Boxes, section: 'operations', requires: 'assets' },
  { id: 'catalog', href: '/catalog', label: 'Danh mục', icon: Package, section: 'operations', requires: 'catalog' },
  {
    id: 'purchasing',
    href: '/purchasing',
    label: 'Mua hàng',
    icon: ShoppingCart,
    section: 'operations',
    requires: 'purchasing',
  },
  { id: 'contacts', href: '/contacts', label: 'Liên hệ', icon: Contact, section: 'operations', requires: 'contacts' },
  { id: 'payment_requests', href: '/payments', label: 'Đề nghị chi', icon: CreditCard, section: 'finance' },
  {
    id: 'cashbook',
    href: '/cashbook',
    label: 'Giao dịch khách dài hạn',
    tabLabel: 'Giao dịch',
    icon: Wallet,
    section: 'finance',
    requires: 'cashbook',
  },
  {
    id: 'finance_cash',
    href: '/finance-cash',
    label: 'Quỹ kế toán',
    icon: Banknote,
    section: 'finance',
    requires: 'payments_pay',
  },
  {
    id: 'operating_cash',
    href: '/short-term-cash',
    label: 'Quỹ tiền mặt',
    icon: Banknote,
    section: 'finance',
    requires: 'short_term_cash',
  },
  { id: 'hr_staff', href: '/hr', label: 'Nhân viên', icon: IdCard, section: 'hr', requires: 'hr' },
  {
    id: 'hr_timesheet',
    href: '/hr/timesheet',
    label: 'Lịch & chấm công',
    icon: CalendarDays,
    section: 'hr',
    requires: ['hr_schedule', 'hr_attendance'],
  },
  {
    id: 'hr_leaves',
    href: '/hr/leaves',
    label: 'Ngày nghỉ',
    icon: CalendarOff,
    section: 'hr',
    requires: 'hr_attendance',
  },
  {
    id: 'hr_overtime',
    href: '/hr/overtime',
    label: 'Tăng ca',
    icon: AlarmClockPlus,
    section: 'hr',
    requires: 'hr_attendance',
  },
  {
    id: 'hr_payroll',
    href: '/hr/payroll',
    label: 'Bảng lương',
    icon: HandCoins,
    section: 'hr',
    requires: 'hr_payroll',
  },
  {
    id: 'hr_payments',
    href: '/hr/payments',
    label: 'Thực chi lương',
    icon: HandCoins,
    section: 'hr',
    requires: 'hr_payroll',
  },
  { id: 'hr_advances', href: '/hr/advances', label: 'Ứng lương', icon: Coins, section: 'hr', requires: 'hr_payroll' },
  {
    id: 'hr_violations',
    href: '/hr/violations',
    label: 'Vi phạm',
    icon: ShieldAlert,
    section: 'hr',
    requires: 'hr_payroll',
  },
  {
    id: 'my_schedule',
    href: '/my-schedule',
    label: 'Lịch & chấm công của tôi',
    tabLabel: 'Lịch của tôi',
    icon: CalendarCheck,
    section: 'self',
  },
  { id: 'my_payroll', href: '/my-payroll', label: 'Lương của tôi', icon: Banknote, section: 'self' },
  { id: 'my_leaves', href: '/my-leaves', label: 'Ngày nghỉ của tôi', icon: CalendarOff, section: 'self' },
  { id: 'my_overtime', href: '/my-overtime', label: 'Tăng ca của tôi', icon: AlarmClockPlus, section: 'self' },
  { id: 'my_advances', href: '/my-advances', label: 'Ứng lương của tôi', icon: Coins, section: 'self' },
  { id: 'my_violations', href: '/my-violations', label: 'Vi phạm của tôi', icon: ShieldAlert, section: 'self' },
  { id: 'users', href: '/users', label: 'Người dùng', icon: UserCog, section: 'admin', requires: 'users' },
  { id: 'settings', href: '/settings', label: 'Cài đặt', icon: Settings, section: 'admin', requires: 'settings' },
  {
    id: 'templates',
    href: '/templates',
    label: 'Mẫu giấy tờ',
    icon: ClipboardList,
    section: 'admin',
    requires: 'templates',
  },
  { id: 'import', href: '/import', label: 'Nhập dữ liệu', icon: FileUp, section: 'admin', requires: 'import' },
  { id: 'audit', href: '/audit', label: 'Nhật ký', icon: History, section: 'admin', requires: 'audit' },
]

/** Sáu trang "của tôi": chỉ hiện khi tài khoản đã liên kết hồ sơ nhân viên. */
export const MY_HR_PAGES = [
  '/my-schedule',
  '/my-payroll',
  '/my-leaves',
  '/my-overtime',
  '/my-advances',
  '/my-violations',
]

/** Các đường dẫn menu mà tài khoản này thấy: dùng chung cho thanh bên, thanh dưới và bộ kiểm mốc quyền. */
export function navHrefsFor(ctx: AccessContext, hasEmployee: boolean): string[] {
  return NAV_ITEMS.filter((i) => {
    if (MY_HR_PAGES.includes(i.href)) return hasEmployee
    if (!i.requires) return true
    const reqs = Array.isArray(i.requires) ? i.requires : [i.requires]
    return reqs.some((r) => canView(ctx, r))
  }).map((i) => i.href)
}
