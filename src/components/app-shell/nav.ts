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
import type { UsePermission } from '@/domain/access'

export type NavSection =
  'general' | 'finance' | 'long_term' | 'assets_incidents' | 'short_term' | 'hr' | 'self' | 'system'

export const NAV_SECTION_ORDER: NavSection[] = [
  'general',
  'finance',
  'long_term',
  'assets_incidents',
  'short_term',
  'hr',
  'self',
  'system',
]

export const NAV_SECTION_LABELS: Record<NavSection, string | null> = {
  general: null,
  finance: 'Tài chính',
  long_term: 'Khách dài hạn',
  assets_incidents: 'Vận hành & tài sản',
  short_term: 'Khách ngắn hạn',
  hr: 'Nhân sự',
  self: 'Của tôi',
  system: 'Hệ thống',
}

export type NavItem = {
  href: string
  label: string
  /** Tên ngắn cho thanh dưới, dùng khi tên đầy đủ không vừa hai dòng. */
  tabLabel?: string
  icon: Icon
  section: NavSection
  requires?: UsePermission | UsePermission[]
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Nhắc việc', icon: BellRing, section: 'general' },
  { href: '/tasks', label: 'Công việc', icon: ListChecks, section: 'general' },
  {
    href: '/approvals',
    label: 'Duyệt',
    icon: BadgeCheck,
    section: 'general',
    // Ai cũng thấy: người duyệt xem đơn cần xử lý, nhân viên xem lại các yêu cầu mình đã gửi.
  },
  { href: '/facilities', label: 'Cơ sở', icon: Building2, section: 'general', requires: 'facilities' },
  { href: '/rooms', label: 'Phòng', icon: DoorOpen, section: 'general', requires: 'rooms' },

  // Nhóm Tài chính: tách 4 tab riêng.
  // Ai cũng thấy Đề nghị chi: nhân viên gửi đề nghị ứng lương, hoàn ứng; danh sách tự lọc theo quyền.
  { href: '/payments', label: 'Đề nghị chi', icon: CreditCard, section: 'finance' },
  {
    href: '/cashbook',
    label: 'Giao dịch khách dài hạn',
    tabLabel: 'Giao dịch',
    icon: Wallet,
    section: 'finance',
    requires: 'cashbook',
  },
  { href: '/finance-cash', label: 'Quỹ kế toán', icon: Banknote, section: 'finance', requires: 'payments_pay' },
  { href: '/short-term-cash', label: 'Quỹ tiền mặt', icon: Banknote, section: 'finance', requires: 'short_term_cash' },

  { href: '/tenants', label: 'Khách thuê', icon: Users, section: 'long_term', requires: 'tenants' },
  { href: '/contracts', label: 'Hợp đồng', icon: FileText, section: 'long_term', requires: 'contracts' },
  { href: '/meters', label: 'Chỉ số', icon: Gauge, section: 'long_term', requires: 'meters' },
  { href: '/invoices', label: 'Hoá đơn', icon: Receipt, section: 'long_term', requires: 'invoices' },
  { href: '/incidents', label: 'Sự cố', icon: AlertTriangle, section: 'assets_incidents', requires: 'incidents' },
  {
    href: '/maintenance',
    label: 'Bảo trì định kỳ',
    icon: Wrench,
    section: 'assets_incidents',
    requires: 'maintenance',
  },
  { href: '/assets', label: 'Tài sản', icon: Boxes, section: 'assets_incidents', requires: 'assets' },
  { href: '/catalog', label: 'Danh mục', icon: Package, section: 'assets_incidents', requires: 'catalog' },
  { href: '/purchasing', label: 'Mua hàng', icon: ShoppingCart, section: 'assets_incidents', requires: 'purchasing' },
  { href: '/contacts', label: 'Liên hệ', icon: Contact, section: 'assets_incidents', requires: 'contacts' },

  {
    href: '/short-term-guests',
    label: 'Khách ngắn hạn',
    icon: UserCheck,
    section: 'short_term',
    requires: 'short_term_guests',
  },
  {
    href: '/housekeeping',
    label: 'Dọn phòng',
    icon: CalendarCheck,
    section: 'short_term',
    requires: ['housekeeping', 'short_term_guests'],
  },

  { href: '/hr', label: 'Nhân viên', icon: IdCard, section: 'hr', requires: 'hr' },
  {
    href: '/hr/timesheet',
    label: 'Lịch & chấm công',
    icon: CalendarDays,
    section: 'hr',
    requires: ['hr_schedule', 'hr_attendance'],
  },
  { href: '/hr/leaves', label: 'Ngày nghỉ', icon: CalendarOff, section: 'hr', requires: 'hr_attendance' },
  { href: '/hr/overtime', label: 'Tăng ca', icon: AlarmClockPlus, section: 'hr', requires: 'hr_attendance' },
  { href: '/hr/payroll', label: 'Bảng lương', icon: HandCoins, section: 'hr', requires: 'hr_payroll' },
  { href: '/hr/payments', label: 'Thực chi lương', icon: HandCoins, section: 'hr', requires: 'hr_payroll' },
  { href: '/hr/advances', label: 'Ứng lương', icon: Coins, section: 'hr', requires: 'hr_payroll' },
  { href: '/hr/violations', label: 'Vi phạm', icon: ShieldAlert, section: 'hr', requires: 'hr_payroll' },
  {
    href: '/my-schedule',
    label: 'Lịch & chấm công của tôi',
    tabLabel: 'Lịch của tôi',
    icon: CalendarCheck,
    section: 'self',
  },
  { href: '/my-payroll', label: 'Lương của tôi', icon: Banknote, section: 'self' },
  { href: '/my-leaves', label: 'Ngày nghỉ của tôi', icon: CalendarOff, section: 'self' },
  { href: '/my-overtime', label: 'Tăng ca của tôi', icon: AlarmClockPlus, section: 'self' },
  { href: '/my-advances', label: 'Ứng lương của tôi', icon: Coins, section: 'self' },
  { href: '/my-violations', label: 'Vi phạm của tôi', icon: ShieldAlert, section: 'self' },

  { href: '/users', label: 'Người dùng', icon: UserCog, section: 'system', requires: 'users' },
  { href: '/settings', label: 'Cài đặt', icon: Settings, section: 'system', requires: 'settings' },
  { href: '/templates', label: 'Mẫu giấy tờ', icon: ClipboardList, section: 'system', requires: 'templates' },
  { href: '/import', label: 'Nhập dữ liệu', icon: FileUp, section: 'system', requires: 'import' },
  { href: '/audit', label: 'Nhật ký', icon: History, section: 'system', requires: 'audit' },
]
