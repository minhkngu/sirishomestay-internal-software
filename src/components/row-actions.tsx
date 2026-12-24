'use client'

import { useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  CheckCircleIcon as CircleCheck,
  ClockCounterClockwiseIcon as History,
  CopyIcon as Copy,
  DotsThreeIcon as MoreHorizontal,
  PackageIcon as PackagePlus,
  PaperPlaneTiltIcon as PaperPlane,
  PencilSimpleIcon as Pencil,
  PlayIcon as Play,
  TrashIcon as Trash2,
  ArrowUUpLeftIcon as Undo2,
  XIcon as X,
} from '@phosphor-icons/react/ssr'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

/**
 * Thao tác trên dòng danh sách, cùng một kiểu ở mọi trang:
 * nút chữ cho việc chính (Thối tiền, Ghi đã làm…) đứng trước, rồi biểu tượng Sửa, rồi biểu tượng Xoá, canh sát phải.
 * Dùng `RowActions` + `RowEditButton` + `RowDeleteButton`; đừng tự dựng nút Sửa, Xoá riêng cho dòng.
 */
export function RowHistoryButton({ label = 'Lịch sử chỉnh sửa' }: { label?: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      data-row-history=""
      aria-label={label}
      title={label}
      className="relative z-10 shrink-0 text-muted-foreground hover:text-foreground"
      onClick={(e) => {
        e.stopPropagation()
        const el =
          (e.currentTarget.closest('tr, li, [data-record-id], article') as HTMLElement | null) ??
          e.currentTarget.parentElement ??
          e.currentTarget
        if (el) window.dispatchEvent(new CustomEvent('siris:record-history', { detail: { el } }))
      }}
    >
      <History className="size-4" />
    </Button>
  )
}

export function RowShareButton({ label = 'Chia sẻ qua Telegram' }: { label?: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      data-row-share=""
      aria-label={label}
      title={label}
      className="relative z-10 shrink-0 text-muted-foreground hover:text-primary"
      onClick={(e) => {
        e.stopPropagation()
        const el =
          (e.currentTarget.closest('tr, li, [data-record-id], article') as HTMLElement | null) ??
          e.currentTarget.parentElement ??
          e.currentTarget
        if (el) window.dispatchEvent(new CustomEvent('siris:telegram-share', { detail: { el } }))
      }}
    >
      <PaperPlane className="size-4" />
    </Button>
  )
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

function resolveRowElement(el: HTMLElement): HTMLElement {
  return (el.closest('tr, li, [data-record-id], article') as HTMLElement | null) ?? el.parentElement ?? el
}

function hasRowRecordId(el: HTMLElement | null): boolean {
  if (!el) return false
  const direct = el.getAttribute('data-record-id')?.trim()
  if (direct && UUID_RE.test(direct)) return true
  for (const a of el.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (UUID_RE.test(a.getAttribute('href') ?? '')) return true
  }
  return false
}

type RowExtrasState = { canShare: boolean; canHistory: boolean; canCopy: boolean }
const NO_EXTRAS: RowExtrasState = { canShare: false, canHistory: false, canCopy: false }

function readRowExtrasState(trigger: HTMLElement | null): RowExtrasState {
  if (!trigger || trigger.closest('[role="dialog"]') || document.documentElement.dataset.rowExtras === 'off') {
    return NO_EXTRAS
  }
  const canShare = document.documentElement.dataset.telegramShare !== 'off'
  const canHistory = document.documentElement.dataset.rowHistory !== 'off' && hasRowRecordId(resolveRowElement(trigger))
  // Sao chép link luôn có, kể cả khi chia sẻ Telegram bị tắt hoặc chưa có nơi nhận
  return { canShare, canHistory, canCopy: true }
}

/** Mục "Sao chép link" của dòng; việc chép do `TelegramRecordShare` xử lý qua sự kiện `siris:copy-link`. */
function CopyLinkItem({ triggerRef }: { triggerRef: { current: HTMLElement | null } }) {
  return (
    <DropdownMenuItem
      onClick={(e) => {
        e.stopPropagation()
        const el = triggerRef.current ? resolveRowElement(triggerRef.current) : null
        if (el) window.dispatchEvent(new CustomEvent('siris:copy-link', { detail: { el } }))
      }}
    >
      <Copy className="size-4" />
      Sao chép link
    </DropdownMenuItem>
  )
}

type RowIcon = { element: HTMLElement; label: string; kind: string; disabled: boolean }

/** Trên điện thoại, nút Sửa và Xoá của dòng bị ẩn (globals.css) và hiện thành mục trong menu `⋯`. */
function readRowIcons(trigger: HTMLElement | null): RowIcon[] {
  if (!window.matchMedia('(max-width: 767px)').matches) return []
  const box = trigger?.closest('[data-row-actions]') ?? trigger?.parentElement
  return Array.from(box?.querySelectorAll<HTMLElement>('[data-row-icon]') ?? []).map((element) => ({
    element,
    label: element.dataset.rowLabel ?? '',
    kind: element.dataset.rowIcon ?? '',
    disabled: element.hasAttribute('disabled'),
  }))
}

function RowIconItems({ items }: { items: RowIcon[] }) {
  return items.map((item, index) => (
    <DropdownMenuItem
      key={index}
      disabled={item.disabled}
      variant={item.kind === 'delete' ? 'destructive' : 'default'}
      onClick={(e) => {
        e.stopPropagation()
        // Đợi menu đóng xong rồi mới mở popup sửa, xoá.
        setTimeout(() => item.element.click(), 0)
      }}
    >
      {item.kind === 'delete' ? (
        <Trash2 className="size-4" />
      ) : item.kind === 'stock' ? (
        <PackagePlus className="size-4" />
      ) : (
        <Pencil className="size-4" />
      )}
      {item.label}
    </DropdownMenuItem>
  ))
}

export function RowExtrasMenu({
  label = 'Thao tác khác',
  mode = 'standalone',
}: {
  label?: string
  mode?: 'standalone' | 'inline'
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [extras, setExtras] = useState(NO_EXTRAS)
  const [icons, setIcons] = useState<RowIcon[]>([])

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open) return
        setExtras(readRowExtrasState(triggerRef.current))
        setIcons(readRowIcons(triggerRef.current))
      }}
    >
      <DropdownMenuTrigger
        ref={triggerRef}
        data-row-extras={mode}
        aria-label={label}
        title={label}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
          'relative z-10 shrink-0 text-muted-foreground hover:text-foreground',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-max min-w-48 [&_[role=menuitem]]:whitespace-nowrap">
        <RowIconItems items={icons} />
        {extras.canHistory && (
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation()
              const el = triggerRef.current ? resolveRowElement(triggerRef.current) : null
              if (el) window.dispatchEvent(new CustomEvent('siris:record-history', { detail: { el } }))
            }}
          >
            <History className="size-4" />
            Lịch sử chỉnh sửa
          </DropdownMenuItem>
        )}
        {extras.canShare && (
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation()
              const el = triggerRef.current ? resolveRowElement(triggerRef.current) : null
              if (el) window.dispatchEvent(new CustomEvent('siris:telegram-share', { detail: { el } }))
            }}
          >
            <PaperPlane className="size-4" />
            Chia sẻ qua Telegram
          </DropdownMenuItem>
        )}
        {extras.canCopy && <CopyLinkItem triggerRef={triggerRef} />}
        {!extras.canHistory && !extras.canShare && !extras.canCopy && icons.length === 0 && (
          <DropdownMenuItem disabled>Không có thao tác khác</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function RowActions({
  children,
  className,
  share = true,
}: {
  children: ReactNode
  className?: string
  share?: boolean
}) {
  return (
    <div data-row-actions="" className={cn('flex items-center justify-end gap-1', className)}>
      {children}
      {share && <RowExtrasMenu mode="standalone" />}
    </div>
  )
}

export function RowEditButton({
  label,
  onClick,
  disabled,
  tooltip = 'Sửa',
  onPointerEnter,
  onFocus,
}: {
  /** Nội dung đọc cho trình đọc màn hình, ví dụ "Sửa BT-GI-101". */
  label: string
  onClick: () => void
  disabled?: boolean
  /** Chữ hiện khi rê chuột; mặc định "Sửa" (có thể là "Xem" hoặc "Soạn lại" khi việc chính khác). */
  tooltip?: string
  /** Nạp trước dữ liệu của popup khi rê chuột hoặc focus vào nút. */
  onPointerEnter?: () => void
  onFocus?: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      data-row-icon="edit"
      data-row-label={tooltip}
      aria-label={label}
      title={tooltip}
      disabled={disabled}
      className="text-muted-foreground hover:text-foreground"
      onPointerEnter={onPointerEnter}
      onFocus={onFocus}
      onClick={onClick}
    >
      <Pencil className="size-4" />
    </Button>
  )
}

/** Như RowEditButton nhưng là liên kết (sửa ở một route riêng, mở thành popup nhờ route chặn). */
export function RowEditLink({ label, href, prefetch }: { label: string; href: string; prefetch?: boolean }) {
  return (
    <Link
      href={href}
      prefetch={prefetch}
      data-row-icon="edit"
      data-row-label="Sửa"
      aria-label={label}
      title="Sửa"
      className={cn(
        buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
        'text-muted-foreground hover:text-foreground',
      )}
    >
      <Pencil className="size-4" />
    </Link>
  )
}

export function RowDeleteButton({
  label,
  onClick,
  disabled,
  tooltip = 'Xoá',
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  /** Chữ hiện khi rê chuột; mặc định "Xoá" (nút khoá thì nên nói lý do). */
  tooltip?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      data-row-icon="delete"
      data-row-label={tooltip}
      aria-label={label}
      title={tooltip}
      disabled={disabled}
      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
      onClick={onClick}
    >
      <Trash2 className="size-4" />
    </Button>
  )
}

/** Gỡ một mục khỏi danh sách đang chọn (tài sản đã chọn, ảnh, người ở, sự cố tham khảo). Không xoá dữ liệu gốc. */
/** Hoàn tác một bước đã làm trên dòng (Bỏ duyệt…): biểu tượng quay lại, chữ nằm ở tooltip; khoá thì tooltip nói lý do. */
export function RowUndoButton({
  label,
  onClick,
  disabled,
  tooltip,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  tooltip?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={tooltip ?? label}
      disabled={disabled}
      className="text-muted-foreground hover:text-foreground"
      onClick={onClick}
    >
      <Undo2 className="size-4" />
    </Button>
  )
}

export function RowRemoveButton({
  label,
  onClick,
  disabled,
  className,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  className?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      title="Bỏ"
      disabled={disabled}
      className={cn('text-muted-foreground hover:text-foreground', className)}
      onClick={onClick}
    >
      <X className="size-3.5" />
    </Button>
  )
}

/**
 * Nút chữ ở đầu trang hoặc popup chi tiết: **Sửa** rồi **Xoá**, không biểu tượng, cùng một kiểu ở mọi chỗ.
 * Việc chính (nếu có) đứng sau cùng.
 */
export function DetailEditButton({
  onClick,
  disabled,
  onPointerEnter,
  onFocus,
}: {
  onClick: () => void
  disabled?: boolean
  onPointerEnter?: () => void
  onFocus?: () => void
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled}
      onPointerEnter={onPointerEnter}
      onFocus={onFocus}
      onClick={onClick}
    >
      Sửa
    </Button>
  )
}

export function DetailDeleteButton({
  onClick,
  disabled,
  title,
}: {
  onClick: () => void
  disabled?: boolean
  /** Lý do khi nút bị khoá. */
  title?: string
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled}
      title={title}
      className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
      onClick={onClick}
    >
      Xoá
    </Button>
  )
}

/** Việc chính của dòng bằng chữ (Thối tiền, Ghi đã làm, Giao xử lý, Duyệt, Thu tiền…): luôn cùng một kiểu, đứng trước Sửa và Xoá. */
export function RowPrimaryButton({
  children,
  onClick,
  disabled,
  title,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  title?: string
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled}
      title={title}
      className="border-primary/40 text-primary hover:bg-primary/10 hover:text-primary"
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

/** Việc "đã làm xong" của dòng bằng biểu tượng, đứng trước Sửa và Xoá; chữ nằm ở tooltip và nhãn đọc. */
export function RowDoneButton({
  label,
  onClick,
  disabled,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      disabled={disabled}
      className="text-primary hover:bg-primary/10 hover:text-primary"
      onClick={onClick}
    >
      <CircleCheck className="size-4" />
    </Button>
  )
}

/** Việc "bắt đầu làm" của dòng bằng biểu tượng (Giao xử lý, Bắt đầu xử lý), cùng kiểu với RowDoneButton. */
export function RowStartButton({
  label,
  onClick,
  disabled,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      disabled={disabled}
      className="text-primary hover:bg-primary/10 hover:text-primary"
      onClick={onClick}
    >
      <Play className="size-4" />
    </Button>
  )
}

export type RowMenuItem = {
  key: string
  label: string
  icon?: ReactNode
  disabled?: boolean
} & (
  | { onSelect: () => void; href?: never }
  /** Mục là link `<a>`: cố ý tải cả trang (tránh route chặn popup bắt nhầm đường dẫn). */
  | { href: string; onSelect?: never }
)

/** Các việc phụ của dòng gom vào một menu "⋯" (đứng sau việc chính, trước Sửa và Xoá). */
export function RowMoreMenu({ label = 'Thao tác khác', items }: { label?: string; items: RowMenuItem[] }) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [extras, setExtras] = useState(NO_EXTRAS)
  const [icons, setIcons] = useState<RowIcon[]>([])

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open) return
        setExtras(readRowExtrasState(triggerRef.current))
        setIcons(readRowIcons(triggerRef.current))
      }}
    >
      <DropdownMenuTrigger
        ref={triggerRef}
        data-row-extras="more"
        aria-label={label}
        title="Thao tác khác"
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
          'relative z-10 shrink-0 text-muted-foreground hover:text-foreground',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-max min-w-52 [&_[role=menuitem]]:whitespace-nowrap">
        {items.map((it) => (
          <DropdownMenuItem
            key={it.key}
            disabled={it.disabled}
            onClick={it.onSelect}
            render={it.href ? <a href={it.href} /> : undefined}
          >
            {it.icon}
            {it.label}
          </DropdownMenuItem>
        ))}
        <RowIconItems items={icons} />
        {(extras.canHistory || extras.canShare || extras.canCopy) && (
          <>
            {items.length + icons.length > 0 && <DropdownMenuSeparator />}
            {extras.canHistory && (
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation()
                  const el = triggerRef.current ? resolveRowElement(triggerRef.current) : null
                  if (el) window.dispatchEvent(new CustomEvent('siris:record-history', { detail: { el } }))
                }}
              >
                <History className="size-4" />
                Lịch sử chỉnh sửa
              </DropdownMenuItem>
            )}
            {extras.canShare && (
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation()
                  const el = triggerRef.current ? resolveRowElement(triggerRef.current) : null
                  if (el) window.dispatchEvent(new CustomEvent('siris:telegram-share', { detail: { el } }))
                }}
              >
                <PaperPlane className="size-4" />
                Chia sẻ qua Telegram
              </DropdownMenuItem>
            )}
            {extras.canCopy && <CopyLinkItem triggerRef={triggerRef} />}
          </>
        )}
        {items.length + icons.length === 0 && !extras.canHistory && !extras.canShare && !extras.canCopy && (
          <DropdownMenuItem disabled>Không có thao tác khác</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
