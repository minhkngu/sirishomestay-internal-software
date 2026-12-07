'use client'

import { CardLabels } from '@/components/table-cards'
import Link from 'next/link'
import { useMemo } from 'react'
import {
  AlarmClock,
  AlertTriangle,
  CheckCircle2,
  ListChecks,
  ArrowRight,
  Banknote,
  CalendarX,
  MessageSquare,
  Package,
  Wallet,
  Clock,
  CreditCard,
  FileCheck,
  FilePlus,
  FileText,
  Gauge,
  LogOut,
  Receipt,
  Sparkles,
  UserCheck,
  Wrench,
} from 'lucide-react'
import { useTableFilter } from '@/components/list/table-filter'
import { FacilityFilter } from '@/components/list/facility-filter'
import { RoomFilter, type RoomFilterRoom } from '@/components/list/room-filter'
import { matchesPlace, useFacilitySelection, useRoomSelection } from '@/components/list/use-list-params'
import type { Reminder, ReminderItem } from '../domain/reminders'
import { ReminderCard } from './reminder-card'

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

/** Bảng tổng hợp việc cần xử lý và thẻ theo nhóm, có bộ lọc toà, phòng (tham số URL toa, phong). */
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

  const sorted = useMemo(() => {
    const keep = (i: ReminderItem) =>
      !filtering || matchesPlace(toa, phong, { facilityId: i.facilityId ?? null, roomId: i.roomId ?? null })
    return reminders
      .map((r) => {
        const items = r.items.filter(keep)
        return { ...r, items, count: filtering ? items.length : r.count }
      })
      .filter((r) => r.items.length > 0)
      .sort(
        (a, b) => Math.min(...a.items.map((i) => rank[i.severity])) - Math.min(...b.items.map((i) => rank[i.severity])),
      )
  }, [reminders, toa, phong, filtering])

  const allTasks = useMemo(
    () => sorted.flatMap((r) => r.items.map((i) => ({ kind: r.kind, categoryTitle: r.title, ...i }))),
    [sorted],
  )

  const { filtered: visibleTasks, controls } = useTableFilter(allTasks, [
    { id: 'category', label: 'Hạng mục', value: (row) => row.categoryTitle },
    { id: 'label', label: 'Đối tượng', value: (row) => row.label },
    { id: 'detail', label: 'Chi tiết', value: (row) => subOf(row) },
    { id: 'severity', label: 'Mức độ', value: (row) => SEVERITY_CONFIG[row.severity].label },
  ])
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <FacilityFilter rooms={rooms} facilities={facilities} />
        <RoomFilter rooms={rooms} facilities={facilities} />
        {filtering && (
          <span className="text-xs text-muted-foreground">Đang lọc: chỉ hiện việc gắn với toà, phòng đã chọn.</span>
        )}
      </div>

      {controls}
      {/* Bảng công việc lọc độc lập với thẻ tổng quan theo nhóm. */}
      {visibleTasks.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                Bảng tổng hợp công việc cần xử lý
              </h2>
              <p className="text-xs text-muted-foreground">
                Hiển thị {visibleTasks.length} việc cần giải quyết theo mức độ ưu tiên
              </p>
            </div>
            <span className="rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
              {visibleTasks.length} việc
            </span>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
            <table data-cards className="w-full text-[13px]">
              <thead className="border-b border-border/70 text-left">
                <tr>
                  <th className="px-3.5 py-2.5 text-[13px] font-medium text-muted-foreground">Hạng mục</th>
                  <th className="px-3.5 py-2.5 text-[13px] font-medium text-muted-foreground">Đối tượng / Phòng</th>
                  <th className="px-3.5 py-2.5 text-[13px] font-medium text-muted-foreground">Chi tiết / Hạn chót</th>
                  <th className="w-32 px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground">
                    Mức độ
                  </th>
                  <th className="px-3.5 py-2.5 text-right text-[13px] font-medium text-muted-foreground">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {visibleTasks.slice(0, 10).map((t, idx) => {
                  const Icon = KIND_ICON[t.kind] || FileText
                  const sev = SEVERITY_CONFIG[t.severity]
                  return (
                    <tr key={idx} className="transition-colors hover:bg-muted/30">
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <Icon className="size-4 shrink-0 text-muted-foreground" />
                          <span className="font-medium text-foreground">{t.categoryTitle}</span>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Link href={t.href} className="font-semibold text-primary hover:underline underline-offset-2">
                          {t.label}
                        </Link>
                      </td>
                      <td className="px-3.5 py-2.5 text-muted-foreground">{subOf(t)}</td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${sev.badge}`}
                        >
                          <span className={`size-1.5 rounded-full ${sev.dot}`} />
                          <span>{sev.label}</span>
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <Link
                          href={t.href}
                          className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted/60"
                        >
                          <span>Xử lý</span>
                          <ArrowRight className="size-3" />
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <CardLabels />
          </div>
        </div>
      )}

      {/* Categorized Cards: Phân nhóm thẻ việc */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">Chi tiết theo nhóm việc</h2>
          <span className="text-xs text-muted-foreground">{sorted.length} nhóm</span>
        </div>

        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((r) => {
            return (
              <ReminderCard key={r.kind} title={r.title} count={r.count} href={r.href}>
                {/* Mỗi thẻ chỉ liệt kê 5 việc đầu; phần còn lại xem ở trang của nhóm. */}
                {r.items.slice(0, 5).map((i, n) => {
                  const sev = SEVERITY_CONFIG[i.severity]
                  return (
                    <li key={n} className="group py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={i.href}
                          className="truncate text-[13px] font-medium text-foreground transition-colors group-hover:text-primary hover:underline underline-offset-2"
                        >
                          {i.label}
                        </Link>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${sev.badge}`}>
                          {sev.label}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                        <span className="truncate">{subOf(i)}</span>
                        <ArrowRight className="size-3 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                      </div>
                    </li>
                  )
                })}
              </ReminderCard>
            )
          })}
          {sorted.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-border/80 bg-card/50 p-10 text-center text-sm text-muted-foreground">
              Không có việc cần xử lý.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
