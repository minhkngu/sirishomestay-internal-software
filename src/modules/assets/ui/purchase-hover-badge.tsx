'use client'

import Link from 'next/link'
import { ArrowUpRightIcon as ArrowUpRight, ReceiptIcon as Receipt } from '@phosphor-icons/react/ssr'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'

export type PurchaseHoverInfo = {
  id: string
  code: string
  name: string
  statusLabel: string
  quantity: number
  unit: string
  expectedPrice: number
  spent: number
  receivedOn: string | null
  suppliers: string[]
  events: { id: string; typeLabel: string; occurredOn: string; amount: number | null; note: string }[]
}

/** Thẻ lô mua hàng: bấm để mở popup xem chi tiết lô & lịch sử mua hàng, kèm nút đi tới trang Mua hàng. */
export function PurchaseHoverBadge({
  purchaseId,
  info,
  label,
  variant = 'pill',
  className,
}: {
  purchaseId: string
  info?: PurchaseHoverInfo
  label?: string
  variant?: 'pill' | 'button'
  className?: string
}) {
  const triggerClass = cn(
    variant === 'button'
      ? 'inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/80 bg-muted/40 px-2.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted/70 hover:text-primary'
      : 'inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200/80 bg-emerald-50/70 h-5.5 px-2 text-xs leading-none font-medium text-emerald-800 transition-colors hover:border-emerald-300 hover:bg-emerald-100/70',
    className,
  )
  const triggerText = label ?? info?.code ?? 'Lô mua'

  if (!info) {
    return (
      <Link prefetch={false} href={`/purchasing?open=${purchaseId}`} className={triggerClass}>
        {variant === 'button' && <Receipt className="size-3.5 text-muted-foreground" />}
        <span>{triggerText}</span>
        {variant === 'button' && <ArrowUpRight className="size-3 text-muted-foreground" />}
      </Link>
    )
  }

  return (
    <Popover>
      <PopoverTrigger type="button" className={triggerClass}>
        {variant === 'button' && <Receipt className="size-3.5 text-muted-foreground" />}
        <span>{triggerText}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-2.5 p-3 text-xs">
        <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-2">
          <div className="min-w-0">
            <div className="truncate font-semibold text-foreground">
              {info.code} · {info.name}
            </div>
            {info.suppliers.length > 0 && (
              <div className="mt-0.5 truncate text-xs text-muted-foreground">NCC: {info.suppliers.join(', ')}</div>
            )}
          </div>
          <span className="shrink-0 inline-flex items-center whitespace-nowrap rounded-full border border-border/70 bg-muted/60 h-5.5 px-2 text-xs leading-none font-medium text-foreground">
            {info.statusLabel}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          <span className="text-muted-foreground">Số lượng cả lô</span>
          <span className="text-right font-medium text-foreground tabular-nums">
            {info.quantity} {info.unit}
          </span>
          <span className="text-muted-foreground">Đã chi / Dự kiến</span>
          <span className="text-right font-medium text-foreground tabular-nums">
            {formatVND(info.spent)} / {formatVND(info.expectedPrice)}
          </span>
          {info.receivedOn && (
            <>
              <span className="text-muted-foreground">Ngày hàng về</span>
              <span className="text-right font-medium text-foreground">{formatDateVN(info.receivedOn)}</span>
            </>
          )}
        </div>

        {info.events.length > 0 && (
          <div className="space-y-1.5 border-t border-border/60 pt-2">
            <div className="font-medium text-foreground">Lịch sử mua hàng</div>
            <ul className="max-h-36 space-y-1 overflow-y-auto text-xs text-muted-foreground">
              {info.events.map((ev) => (
                <li key={ev.id} className="flex items-baseline justify-between gap-2">
                  <span className="truncate">
                    <span className="text-foreground">{ev.typeLabel}</span>
                    {ev.note ? ` · ${ev.note}` : ''}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {ev.amount != null ? `${formatVND(ev.amount)} · ` : ''}
                    {formatDateVN(ev.occurredOn)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="border-t border-border/60 pt-2">
          <Link
            prefetch={false}
            href={`/purchasing?open=${purchaseId}`}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-border/80 bg-muted/40 px-3 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted/70 hover:text-primary"
          >
            <span>Đi tới trang Mua hàng</span>
            <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  )
}
