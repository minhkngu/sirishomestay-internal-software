import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type StatusTone = 'ok' | 'warn' | 'danger' | 'muted'

const TONE: Record<StatusTone, string> = {
  ok: 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]',
  warn: 'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]',
  danger: 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]',
  muted: 'border-[var(--status-muted-border)] bg-[var(--status-muted-bg)] text-[var(--status-muted-fg)]',
}

/**
 * Nhãn trạng thái dùng chung: ok = tốt, đã thu đủ, còn xa; warn = sắp hạn, nợ một phần;
 * danger = quá hạn, khẩn cấp, hỏng; muted = nháp, đã tắt, đã thanh lý. Chữ tối thiểu 12px.
 */
export function StatusChip({
  tone,
  children,
  className,
}: {
  tone: StatusTone
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}
