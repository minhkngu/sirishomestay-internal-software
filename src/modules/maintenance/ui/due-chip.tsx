import { diffDays, formatDateVN, todayVN } from '@/domain/dates'
import { StatusChip, type StatusTone } from '@/components/status-chip'
import type { DueStatus } from '../domain/due-date'

const TONE: Record<DueStatus, StatusTone> = { overdue: 'danger', soon: 'warn', ok: 'info' }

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
  return <StatusChip tone={TONE[status]}>{text}</StatusChip>
}
