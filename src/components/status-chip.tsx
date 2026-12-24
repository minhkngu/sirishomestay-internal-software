import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type StatusTone = 'ok' | 'warn' | 'danger' | 'muted' | 'plain' | 'info' | 'blue' | 'violet' | 'pink'

const TONE: Record<StatusTone, string> = {
  ok: 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]',
  warn: 'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]',
  danger: 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]',
  muted: 'border-[var(--status-muted-border)] bg-[var(--status-muted-bg)] text-[var(--status-muted-fg)]',
  /** Nhãn phân loại không mang ý nghĩa trạng thái (loại đơn, danh mục, vị trí). */
  plain: 'border-border/70 bg-muted/50 text-foreground/80',
  /** Trạng thái đang diễn ra hoặc đã nhận, màu thương hiệu. */
  info: 'border-primary/30 bg-primary/10 text-primary',
  /** Ba màu phân loại: dùng khi cần nhìn là tách được loại, không mang ý nghĩa trạng thái. */
  blue: 'border-[var(--tag-blue-border)] bg-[var(--tag-blue-bg)] text-[var(--tag-blue-fg)]',
  violet: 'border-[var(--tag-violet-border)] bg-[var(--tag-violet-bg)] text-[var(--tag-violet-fg)]',
  pink: 'border-[var(--tag-pink-border)] bg-[var(--tag-pink-bg)] text-[var(--tag-pink-fg)]',
}

/** Cỡ chung của mọi thẻ trong bảng và danh sách: cao cố định 22px (`h-5.5`), chữ 12px đậm vừa, `leading-none` nên chữ luôn cùng một tầm dù viền hay nền khác nhau, không xuống dòng. */
export const TAG_SIZE =
  'inline-flex h-5.5 w-fit items-center align-middle rounded-full border px-2 text-xs leading-none font-medium whitespace-nowrap'
/** Màu của một tông, dùng khi thẻ là nút bấm (vd. đổi trạng thái) nên không bọc bằng StatusChip. */
export const TAG_TONE = TONE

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
  return <span className={cn(TAG_SIZE, TONE[tone], className)}>{children}</span>
}
