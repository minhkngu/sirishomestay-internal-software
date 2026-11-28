import {
  AlertTriangle,
  Banknote,
  BellRing,
  Boxes,
  Building2,
  CalendarCheck,
  ClipboardList,
  DoorOpen,
  FileText,
  FileUp,
  Gauge,
  History,
  Receipt,
  Settings,
  UserCheck,
  Users,
  UserCog,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { Permission } from '@/domain/access'

export type NavSection = 'general' | 'long_term' | 'short_term' | 'system'

export const NAV_SECTION_ORDER: NavSection[] = ['general', 'long_term', 'short_term', 'system']

export const NAV_SECTION_LABELS: Record<NavSection, string | null> = {
  general: null,
  long_term: 'Khách dài hạn',
  short_term: 'Khách ngắn hạn',
  system: 'Hệ thống',
}

export type NavItem = {
  href: string
  label: string
  icon: LucideIcon
  section: NavSection
  requires?: Permission | Permission[]
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Nhắc việc', icon: BellRing, section: 'general' },
  { href: '/facilities', label: 'Cơ sở', icon: Building2, section: 'general' },
  { href: '/rooms', label: 'Phòng', icon: DoorOpen, section: 'general' },

  { href: '/tenants', label: 'Khách thuê', icon: Users, section: 'long_term', requires: 'tenants_contracts' },
  { href: '/contracts', label: 'Hợp đồng', icon: FileText, section: 'long_term', requires: 'tenants_contracts' },
  { href: '/meters', label: 'Chỉ số', icon: Gauge, section: 'long_term', requires: 'meters' },
  { href: '/invoices', label: 'Hoá đơn', icon: Receipt, section: 'long_term', requires: 'billing' },
  { href: '/cashbook', label: 'Thu chi', icon: Wallet, section: 'long_term', requires: 'billing' },
  { href: '/assets', label: 'Tài sản', icon: Boxes, section: 'long_term', requires: 'assets' },
  { href: '/incidents', label: 'Sự cố', icon: AlertTriangle, section: 'long_term', requires: 'incidents' },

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

  { href: '/users', label: 'Người dùng', icon: UserCog, section: 'system', requires: 'settings' },
  { href: '/templates', label: 'Mẫu giấy tờ', icon: ClipboardList, section: 'system', requires: 'settings' },
  { href: '/import', label: 'Nhập dữ liệu', icon: FileUp, section: 'system', requires: 'settings' },
  { href: '/settings', label: 'Cài đặt', icon: Settings, section: 'system', requires: 'settings' },
  { href: '/audit', label: 'Nhật ký', icon: History, section: 'system', requires: 'settings' },
]
