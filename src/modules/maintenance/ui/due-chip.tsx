import { diffDays, formatDateVN, todayVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import type { DueStatus } from '../domain/due-date'

const CHIP: Record<DueStatus, string> = {
  overdue: 'border-red-200 bg-red-50 text-red-800',
  soon: 'border-amber-200 bg-amber-50 text-amber-900',
  ok: 'border-primary/30 bg-primary/10 text-primary',
}

/** Chip hạn: "Quá hạn 3 ngày", "Hôm nay", "Còn 4 ngày" hoặc ngày hạn khi còn xa. */
export function DueChip({ nextDueOn, status }: { nextDueOn: string; status: DueStatus }) {
  const left = diffDays(todayVN(), nextDueOn)
  const text =
    status === 'overdue'
      ? `Quá hạn ${-left} ngày`
      : left === 0
        ? 'Đến hạn hôm nay'
        : status === 'soon'
          ? `Còn ${left} ngày`
          : formatDateVN(nextDueOn)
  return <span className={cn('rounded-full border px-2 py-0.5 text-xs whitespace-nowrap', CHIP[status])}>{text}</span>
}
