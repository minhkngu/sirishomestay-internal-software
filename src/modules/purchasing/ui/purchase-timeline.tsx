import { Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { cn } from '@/lib/utils'
import { PURCHASE_EVENT_LABELS } from '../domain/purchase-state'
import type { PurchaseEventItem } from '../server/purchases/service'

const MONEY: ReadonlySet<string> = new Set(['deposit', 'payment'])

/** Dòng thời gian mua hàng: mới nhất ở trên. Chấm xanh là bước hàng, chấm xám đậm là khoản chi. */
export function PurchaseTimeline({
  events,
  canEdit,
  onEdit,
  onDelete,
}: {
  events: PurchaseEventItem[]
  canEdit: boolean
  onEdit: (e: PurchaseEventItem) => void
  onDelete: (e: PurchaseEventItem) => void
}) {
  return (
    <ol className="relative space-y-0">
      {events.map((e, i) => {
        const money = MONEY.has(e.type)
        return (
          <li key={e.id} className="group relative flex gap-3 pb-4 last:pb-0">
            <span aria-hidden className="relative flex w-2 shrink-0 justify-center">
              {i < events.length - 1 && <span className="absolute top-3 -bottom-4 w-px bg-border" />}
              <span className={cn('mt-1.5 size-2 rounded-full', money ? 'bg-foreground/60' : 'bg-primary')} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2 text-sm">
                <span className="w-12 shrink-0 text-xs tabular-nums text-muted-foreground">
                  {formatDateVN(e.occurredOn).slice(0, 5)}
                </span>
                <span className="min-w-0 flex-1 font-medium">{PURCHASE_EVENT_LABELS[e.type]}</span>
                {money && e.amount != null && <span className="tabular-nums">−{formatVND(e.amount)}</span>}
                {money && canEdit && e.cashTransactionId && (
                  <span className="flex gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Sửa khoản chi"
                      onClick={() => onEdit(e)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Xoá khoản chi"
                      onClick={() => onDelete(e)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </span>
                )}
              </div>
              <p className="pl-14 text-[13px] text-muted-foreground">
                {[e.actorName, money ? 'từ Quỹ tiền mặt' : null, e.note].filter(Boolean).join(' · ')}
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
