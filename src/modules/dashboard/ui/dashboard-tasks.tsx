'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import {
  AlarmIcon as AlarmClock,
  WarningIcon as AlertTriangle,
  CheckCircleIcon as CheckCircle2,
  ListChecksIcon as ListChecks,
  CaretDownIcon as CaretDown,
  CaretRightIcon as CaretRight,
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
  ReceiptIcon as Receipt,
  SparkleIcon as Sparkles,
  UserCheckIcon as UserCheck,
  WrenchIcon as Wrench,
} from '@phosphor-icons/react/ssr'
import { useTableFilter } from '@/components/list/table-filter'
import { FacilityFilter } from '@/components/list/facility-filter'
import { RoomPlate } from '@/components/room-plate'
import { RoomFilter, type RoomFilterRoom } from '@/components/list/room-filter'
import { matchesPlace, useFacilitySelection, useRoomSelection } from '@/components/list/use-list-params'
import { cn } from '@/lib/utils'
import type { Reminder, ReminderItem } from '../domain/reminders'

const SEVERITY_CONFIG = {
  danger: {
    label: 'Khẩn cấp',
    box: 'bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]',
    dot: 'bg-[var(--status-danger-fg)]',
  },
  warning: {
    label: 'Sắp tới',
    box: 'bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]',
    dot: 'bg-[var(--status-warn-fg)]',
  },
  info: {
    label: 'Cần làm',
    box: 'bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]',
    dot: 'bg-[var(--status-ok-fg)]',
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
const PLATE_TONE = { danger: 'danger', warning: 'ending', info: 'plain' } as const

/** Gom theo loại, giữ thứ tự xuất hiện đầu tiên. */
function byKind<T extends { kind: string; categoryTitle: string }>(tasks: T[]) {
  const groups = new Map<string, { kind: string; title: string; items: T[] }>()
  for (const task of tasks) {
    const group = groups.get(task.kind) ?? { kind: task.kind, title: task.categoryTitle, items: [] }
    group.items.push(task)
    groups.set(task.kind, group)
  }
  return [...groups.values()]
}
/** Số việc hiện sẵn trong mỗi nhóm; nhiều hơn thì bấm xem thêm. */
const FIRST = 5

/** Việc cần xử lý gom theo loại, nhóm gấp nhất đứng đầu và mở sẵn, có bộ lọc toà, phòng (tham số URL toa, phong). */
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
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const [full, setFull] = useState<Record<string, boolean>>({})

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
        <section className="space-y-2">
          <h2 className="text-sm font-semibold tracking-tight text-foreground">
            Việc cần xử lý <span className="font-normal text-muted-foreground">({visibleTasks.length})</span>
          </h2>
          <div className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-card">
            {byKind(visibleTasks).map(({ kind, title, items }, index) => {
              const Icon = KIND_ICON[kind] || FileText
              // Danh sách đã xếp gấp trước nên việc đầu nhóm là mức gấp nhất của nhóm.
              const worst = SEVERITY_CONFIG[items[0].severity]
              const open = toggled[kind] ?? index === 0
              const shown = full[kind] ? items : items.slice(0, FIRST)
              return (
                <div key={kind}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setToggled((v) => ({ ...v, [kind]: !open }))}
                    className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/40"
                  >
                    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', worst.box)}>
                      <Icon className="size-4.5" />
                    </span>
                    <span className="min-w-0 flex-1 text-sm font-semibold">
                      {title}
                      <span className="sr-only">, {worst.label}</span>
                    </span>
                    <span className="text-base font-semibold tabular-nums">{items.length}</span>
                    <CaretDown
                      className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
                    />
                  </button>
                  {open && (
                    <>
                      <ul className="divide-y divide-border/50 border-t border-border/50">
                        {shown.map((t, i) => {
                          const code = t.roomId ? roomCode.get(t.roomId) : null
                          return (
                            <li key={i} className="flex items-center">
                              <Link
                                href={t.href}
                                prefetch={false}
                                className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40 active:bg-muted/60"
                              >
                                <span className="sr-only">{SEVERITY_CONFIG[t.severity].label}</span>
                                {code ? (
                                  // Việc gắn với phòng: biển phòng đứng đầu, màu nói mức gấp.
                                  <RoomPlate
                                    code={code}
                                    place={t.facilityId ? facilityName.get(t.facilityId) : null}
                                    tone={PLATE_TONE[t.severity]}
                                  />
                                ) : (
                                  <span aria-hidden className="flex w-14 shrink-0 justify-center">
                                    <span className={cn('size-2 rounded-full', SEVERITY_CONFIG[t.severity].dot)} />
                                  </span>
                                )}
                                <span className="min-w-0 flex-1 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-3">
                                  <span className="line-clamp-2 text-sm font-medium break-words">{t.label}</span>
                                  <span className="line-clamp-2 text-xs text-muted-foreground lg:text-[13px]">
                                    {code ? (t.brief ?? t.sub) : shownOf(t)}
                                  </span>
                                </span>
                                <CaretRight className="size-4 shrink-0 text-muted-foreground/60" />
                              </Link>
                            </li>
                          )
                        })}
                      </ul>
                      {items.length > FIRST && (
                        <button
                          type="button"
                          onClick={() => setFull((v) => ({ ...v, [kind]: !v[kind] }))}
                          className="min-h-11 w-full border-t border-border/50 text-sm font-medium text-primary hover:bg-muted/40"
                        >
                          {full[kind] ? 'Thu gọn' : `Xem thêm ${items.length - FIRST} việc`}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )
            })}
          </div>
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
