'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import {
  AlarmIcon as AlarmClock,
  WarningIcon as AlertTriangle,
  CheckCircleIcon as CheckCircle2,
  ListChecksIcon as ListChecks,
  ArrowRightIcon as ArrowRight,
  MoneyIcon as Banknote,
  CalendarXIcon as CalendarX,
  ChatTextIcon as MessageSquare,
  PackageIcon as Package,
  WalletIcon as Wallet,
  ClockIcon as Clock,
  CreditCardIcon as CreditCard,
  SealCheckIcon as FileCheck,
  FilePlusIcon as FilePlus,
  FileTextIcon as FileText,
  GaugeIcon as Gauge,
  SignOutIcon as LogOut,
  ReceiptIcon as Receipt,
  SparkleIcon as Sparkles,
  UserCheckIcon as UserCheck,
  WrenchIcon as Wrench,
} from '@phosphor-icons/react/ssr'
import { useTableFilter } from '@/components/list/table-filter'
import { FacilityFilter } from '@/components/list/facility-filter'
import { RoomFilter, type RoomFilterRoom } from '@/components/list/room-filter'
import { Button } from '@/components/ui/button'
import { matchesPlace, useFacilitySelection, useRoomSelection } from '@/components/list/use-list-params'
import type { Reminder, ReminderItem } from '../domain/reminders'

const SEVERITY_CONFIG = {
  danger: {
    label: 'Khẩn cấp',
    badge: 'border border-rose-200/80 bg-rose-50 text-rose-800',
    dot: 'bg-rose-600',
  },
  warning: {
    label: 'Sắp tới',
    badge: 'border border-amber-200/80 bg-amber-50 text-amber-800',
    dot: 'bg-amber-500',
  },
  info: {
    label: 'Cần làm',
    badge: 'border border-emerald-200/80 bg-emerald-50 text-emerald-800',
    dot: 'bg-emerald-600',
  },
} as const

const KIND_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  overdue_invoices: Receipt,
  visa_expiring: UserCheck,
  contracts_ending: FileText,
  unsigned: FileCheck,
  meters_missing: Gauge,
  invoices_not_created: FilePlus,
  open_incidents: AlertTriangle,
  pending_deposits: CreditCard,
  photos_expiring: Clock,
  maintenance_due: Wrench,
  cash_advances_pending: Banknote,
  cash_box_pending: Banknote,
  short_term_checkout: LogOut,
  housekeeping_tomorrow: Sparkles,
  purchase_waiting: Package,
  payroll_not_finalized: Wallet,
  attendance_missing: CalendarX,
  incident_new_messages: MessageSquare,
  task_overdue: AlarmClock,
  task_assigned: ListChecks,
  task_done: CheckCircle2,
}

const rank = { danger: 0, warning: 1, info: 2 } as const
/** Số việc hiện sẵn; nhiều hơn thì bấm xem thêm. */
const FIRST = 10

/** Danh sách việc cần xử lý, gấp trước, có bộ lọc toà, phòng (tham số URL toa, phong). */
export function DashboardTasks({
  reminders,
  facilities,
  rooms,
}: {
  reminders: Reminder[]
  facilities: { id: string; name: string }[]
  rooms: RoomFilterRoom[]
}) {
  const toa = useFacilitySelection(useMemo(() => facilities.map((f) => f.id), [facilities]))
  const phong = useRoomSelection(useMemo(() => rooms.map((r) => r.id), [rooms]))
  const filtering = toa.length > 0 || phong.length > 0
  const roomCode = useMemo(() => new Map(rooms.map((r) => [r.id, r.code])), [rooms])
  const facilityName = useMemo(() => new Map(facilities.map((f) => [f.id, f.name])), [facilities])
  /** Cho thấy tòa và phòng của từng việc, kể cả khi dòng phụ gốc chưa ghi vị trí. */
  const subOf = (i: ReminderItem) => {
    const code = i.roomId ? roomCode.get(i.roomId) : null
    const name = i.facilityId ? facilityName.get(i.facilityId) : null
    const sub = name && !i.sub.includes(name) ? (i.sub ? `${name} · ${i.sub}` : name) : i.sub
    return code && !sub.includes(code) ? `${sub} · Phòng ${code}` : sub
  }

  const shownOf = (i: ReminderItem) => subOf(i.brief ? { ...i, sub: i.brief } : i)

  const allTasks = useMemo(() => {
    const keep = (i: ReminderItem) =>
      !filtering || matchesPlace(toa, phong, { facilityId: i.facilityId ?? null, roomId: i.roomId ?? null })
    return reminders
      .flatMap((r) => r.items.filter(keep).map((i) => ({ kind: r.kind, categoryTitle: r.title, ...i })))
      .sort((a, b) => rank[a.severity] - rank[b.severity])
  }, [reminders, toa, phong, filtering])
  const [showAll, setShowAll] = useState(false)

  const { filtered: visibleTasks, controls } = useTableFilter(allTasks, [
    { id: 'category', label: 'Hạng mục', value: (row) => row.categoryTitle },
    { id: 'label', label: 'Đối tượng', value: (row) => row.label },
    { id: 'detail', label: 'Chi tiết', value: (row) => subOf(row) },
    { id: 'severity', label: 'Mức độ', value: (row) => SEVERITY_CONFIG[row.severity].label },
  ])
  return (
    <div className="space-y-6">
      <div data-filters className="flex flex-wrap items-center gap-2">
        <FacilityFilter rooms={rooms} facilities={facilities} />
        <RoomFilter rooms={rooms} facilities={facilities} />
        {controls}
        {filtering && (
          <span className="text-xs text-muted-foreground">Đang lọc: chỉ hiện việc gắn với toà, phòng đã chọn.</span>
        )}
      </div>

      {visibleTasks.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Việc cần xử lý <span className="font-normal text-muted-foreground">({visibleTasks.length})</span>
          </h2>
          {/* Mỗi việc một dòng, bấm cả dòng để xử lý; màn hẹp thì chi tiết xuống dưới tên. */}
          <ul className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/80 bg-card">
            {(showAll ? visibleTasks : visibleTasks.slice(0, FIRST)).map((t, idx) => {
              const Icon = KIND_ICON[t.kind] || FileText
              const sev = SEVERITY_CONFIG[t.severity]
              return (
                <li key={idx}>
                  <Link
                    href={t.href}
                    className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3.5 py-3 transition-colors hover:bg-muted/40 lg:grid-cols-[1rem_minmax(0,2fr)_minmax(0,3fr)_6.5rem_0.75rem]"
                  >
                    <Icon className="mt-0.5 size-4 self-start text-muted-foreground lg:mt-0 lg:self-center" />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-foreground">{t.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.categoryTitle}</span>
                    </span>
                    <span className="col-span-2 col-start-2 row-start-2 text-xs text-muted-foreground lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:text-[13px]">
                      {shownOf(t)}
                    </span>
                    <span
                      className={`col-start-3 row-start-1 inline-flex items-center gap-1.5 justify-self-end rounded-full border border-transparent h-5.5 px-2 text-xs leading-none font-medium whitespace-nowrap lg:col-start-4 lg:justify-self-start ${sev.badge}`}
                    >
                      <span className={`size-1.5 rounded-full ${sev.dot}`} />
                      {sev.label}
                    </span>
                    <ArrowRight className="hidden size-3 text-muted-foreground/60 lg:block" />
                  </Link>
                </li>
              )
            })}
          </ul>
          {visibleTasks.length > FIRST && (
            <Button type="button" variant="outline" size="sm" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Thu gọn' : `Xem thêm ${visibleTasks.length - FIRST} việc`}
            </Button>
          )}
        </section>
      )}

      {visibleTasks.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border/80 bg-card/50 p-10 text-center text-sm text-muted-foreground">
          {allTasks.length === 0 ? 'Không có việc cần xử lý.' : 'Không có việc khớp bộ lọc.'}
        </div>
      )}
    </div>
  )
}
