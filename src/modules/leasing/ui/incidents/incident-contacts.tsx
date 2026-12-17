import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { ContactChip, ContactDetails, type ContactChipValue } from '@/modules/contacts/ui'

/**
 * Chip liên hệ (thợ, nhà cung cấp) trên thẻ hoặc dòng sự cố, tối đa `max` chip; vượt thì nút "+n",
 * bấm vào để xem đủ chi tiết từng người và gọi. `max = 1` giữ cả cụm trên một dòng cho bảng.
 */
export function IncidentContacts({ items, max = 2 }: { items: ContactChipValue[]; max?: number }) {
  if (items.length === 0) return null
  const hidden = items.length - max
  return (
    <span className={cn('flex min-w-0 items-center gap-1', max > 1 && 'flex-wrap')}>
      {items.slice(0, max).map((c) => (
        <ContactChip key={c.id} contact={c} />
      ))}
      {hidden > 0 && (
        <Popover>
          <PopoverTrigger
            aria-label={`Xem đủ ${items.length} liên hệ`}
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 cursor-pointer rounded-lg border border-border/70 bg-muted/40 px-1.5 py-1 text-xs font-medium text-primary hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            +{hidden}
          </PopoverTrigger>
          {/* Sự kiện trong popup vẫn nổi lên theo cây React nên chặn lại, tránh mở luôn thẻ sự cố. */}
          <PopoverContent
            align="start"
            className="max-h-[min(24rem,var(--available-height))] w-72 gap-0 overflow-y-auto p-1"
            onClick={(e) => e.stopPropagation()}
          >
            <ul className="divide-y divide-border/60">
              {items.map((c) => (
                <li key={c.id} className="p-2 text-xs">
                  <ContactDetails contact={c} />
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
    </span>
  )
}
