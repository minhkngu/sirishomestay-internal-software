import {
  AlertTriangle,
  Banknote,
  BellRing,
  Boxes,
  Building2,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  Contact,
  ClipboardList,
  DoorOpen,
  FileText,
  FileUp,
  Gauge,
  History,
  Receipt,
  Settings,
  ShoppingCart,
  UserCheck,
  Users,
  UserCog,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { UsePermission } from '@/domain/access'

export type NavSection = 'general' | 'long_term' | 'assets_incidents' | 'short_term' | 'system'

export const NAV_SECTION_ORDER: NavSection[] = ['general', 'long_term', 'assets_incidents', 'short_term', 'system']

export const NAV_SECTION_LABELS: Record<NavSection, string | null> = {
  general: null,
  long_term: 'Khách dài hạn',
  assets_incidents: 'Tài sản, sự cố & vận hành',
  short_term: 'Khách ngắn hạn',
  system: 'Hệ thống',
}

export type NavItem = {
  href: string
  label: string
  icon: LucideIcon
  section: NavSection
  requires?: UsePermission | UsePermission[]
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Nhắc việc', icon: BellRing, section: 'general' },
  { href: '/my-schedule', label: 'Lịch của tôi', icon: CalendarCheck, section: 'general' },
  { href: '/my-attendance', label: 'Chấm công của tôi', icon: ClipboardCheck, section: 'general' },
  { href: '/my-payroll', label: 'Lương của tôi', icon: Banknote, section: 'general' },
  { href: '/facilities', label: 'Cơ sở', icon: Building2, section: 'general' },
  { href: '/rooms', label: 'Phòng', icon: DoorOpen, section: 'general' },
  { href: '/hr', label: 'Hồ sơ nhân viên', icon: Users, section: 'general', requires: 'hr' },
  { href: '/hr/schedule', label: 'Lịch làm việc', icon: CalendarDays, section: 'general', requires: 'hr_schedule' },
  { href: '/hr/attendance', label: 'Chấm công', icon: ClipboardCheck, section: 'general', requires: 'hr_attendance' },
  { href: '/hr/payroll', label: 'Bảng lương', icon: Banknote, section: 'general', requires: 'hr_payroll' },

  { href: '/tenants', label: 'Khách thuê', icon: Users, section: 'long_term', requires: 'tenants' },
  { href: '/contracts', label: 'Hợp đồng', icon: FileText, section: 'long_term', requires: 'contracts' },
  { href: '/meters', label: 'Chỉ số', icon: Gauge, section: 'long_term', requires: 'meters' },
  { href: '/invoices', label: 'Hoá đơn', icon: Receipt, section: 'long_term', requires: 'invoices' },
  { href: '/cashbook', label: 'Thu chi', icon: Wallet, section: 'long_term', requires: 'cashbook' },
  { href: '/assets', label: 'Tài sản', icon: Boxes, section: 'assets_incidents', requires: 'assets' },
  { href: '/incidents', label: 'Sự cố', icon: AlertTriangle, section: 'assets_incidents', requires: 'incidents' },
  { href: '/purchasing', label: 'Mua hàng', icon: ShoppingCart, section: 'assets_incidents', requires: 'assets' },
  {
    href: '/maintenance',
    label: 'Bảo trì định kỳ',
    icon: Wrench,
    section: 'assets_incidents',
    requires: 'maintenance',
  },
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
  {
    href: '/short-term-cash',
    label: 'Quỹ tiền mặt',
    icon: Banknote,
    section: 'short_term',
    requires: 'short_term_cash',
  },

  { href: '/users', label: 'Người dùng', icon: UserCog, section: 'system', requires: 'users' },
  { href: '/settings', label: 'Cài đặt', icon: Settings, section: 'system', requires: 'settings' },
  { href: '/templates', label: 'Mẫu giấy tờ', icon: ClipboardList, section: 'system', requires: 'templates' },
  { href: '/import', label: 'Nhập dữ liệu', icon: FileUp, section: 'system', requires: 'import' },
  { href: '/audit', label: 'Nhật ký', icon: History, section: 'system', requires: 'audit' },
]
