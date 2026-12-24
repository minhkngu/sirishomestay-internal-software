'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  WarningIcon as AlertTriangle,
  ArrowRightIcon as ArrowRight,
  CaretRightIcon as ChevronRight,
  ClockIcon as Clock,
  CreditCardIcon as CreditCard,
  SealCheckIcon as FileCheck,
  FilePlusIcon as FilePlus,
  FileTextIcon as FileText,
  GaugeIcon as Gauge,
  ReceiptIcon as Receipt,
  UserCheckIcon as UserCheck,
} from '@phosphor-icons/react/ssr'
import { useTelegram } from '@/components/telegram/telegram-provider'
import { cn } from '@/lib/utils'

export type MobileReminderGroup = {
  kind: string
  title: string
  count: number
  href?: string
  items: {
    label: string
    sub: string
    href: string
    severity: 'danger' | 'warning' | 'info'
  }[]
}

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
}

const SEVERITY_UI = {
  danger: {
    label: 'Khẩn cấp',
    badge: 'border border-rose-200/70 bg-rose-50 text-rose-700',
    iconBox: 'bg-rose-50 text-rose-600',
  },
  warning: {
    label: 'Sắp tới',
    badge: 'border border-amber-200/70 bg-amber-50 text-amber-700',
    iconBox: 'bg-amber-50 text-amber-600',
  },
  info: {
    label: 'Cần làm',
    badge: 'border border-emerald-200/70 bg-emerald-50 text-emerald-700',
    iconBox: 'bg-primary/10 text-primary',
  },
} as const

export function MobileReminders({ groups }: { groups: MobileReminderGroup[] }) {
  const { hapticSelect } = useTelegram()
  const [filter, setFilter] = useState<string>('all')

  const nonEmptyGroups = groups.filter((g) => g.items.length > 0)
  const allItems = nonEmptyGroups.flatMap((g) =>
    g.items.map((item) => ({ ...item, kind: g.kind, groupTitle: g.title })),
  )
  const dangerCount = allItems.filter((i) => i.severity === 'danger').length

  const visibleItems =
    filter === 'all'
      ? allItems
      : filter === 'danger'
        ? allItems.filter((i) => i.severity === 'danger')
        : allItems.filter((i) => i.kind === filter)

  const activeGroup = filter !== 'all' && filter !== 'danger' ? nonEmptyGroups.find((g) => g.kind === filter) : null

  const selectFilter = (next: string) => {
    hapticSelect()
    setFilter(next)
  }

  if (allItems.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border/80 bg-card/60 p-8 text-center text-sm text-muted-foreground">
        Không có việc cần xử lý.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Hàng chip lọc cuộn ngang */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => selectFilter('all')}
          className={cn(
            'shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors active:scale-95',
            filter === 'all'
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border/80 bg-card text-muted-foreground',
          )}
        >
          Tất cả ({nonEmptyGroups.reduce((sum, g) => sum + g.count, 0)})
        </button>
        {dangerCount > 0 && (
          <button
            type="button"
            onClick={() => selectFilter('danger')}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors active:scale-95',
              filter === 'danger'
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-rose-200/80 bg-rose-50/70 text-rose-700',
            )}
          >
            Khẩn cấp ({dangerCount})
          </button>
        )}
        {nonEmptyGroups.map((g) => (
          <button
            key={g.kind}
            type="button"
            onClick={() => selectFilter(g.kind)}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors active:scale-95',
              filter === g.kind
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border/80 bg-card text-muted-foreground',
            )}
          >
            {g.title} ({g.count})
          </button>
        ))}
      </div>

      {/* Grouped List chuẩn Telegram */}
      <div className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xs">
        {visibleItems.map((item, idx) => {
          const Icon = KIND_ICON[item.kind] || FileText
          const sev = SEVERITY_UI[item.severity]
          return (
            <Link
              key={`${item.kind}-${idx}`}
              href={item.href}
              prefetch={false}
              onClick={hapticSelect}
              className="flex min-h-14 items-center gap-3 px-3.5 py-3 transition-colors active:bg-muted/50"
            >
              <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', sev.iconBox)}>
                <Icon className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold text-foreground">{item.label}</span>
                  <span
                    className={cn(
                      'shrink-0 inline-flex items-center whitespace-nowrap rounded-full border border-transparent h-5.5 px-2 text-xs leading-none font-medium',
                      sev.badge,
                    )}
                  >
                    {sev.label}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {activeGroup ? item.sub : `${item.groupTitle} · ${item.sub}`}
                </p>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
            </Link>
          )
        })}
        {activeGroup?.href && (
          <Link
            prefetch={false}
            href={activeGroup.href}
            onClick={hapticSelect}
            className="flex items-center justify-between px-3.5 py-3 text-xs font-semibold text-primary transition-colors active:bg-muted/50"
          >
            <span>Xem toàn bộ {activeGroup.title.toLowerCase()}</span>
            <ArrowRight className="size-3.5" />
          </Link>
        )}
      </div>
    </div>
  )
}
