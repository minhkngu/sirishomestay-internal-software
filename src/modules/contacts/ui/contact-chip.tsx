'use client'

import { HoverTip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { contactGroupLabel } from '../domain/groups'

export type ContactChipValue = {
  id: string
  name: string
  phone: string
  phone2?: string
  note?: string
  group?: string
}

/** Chip nhỏ "Tên · số điện thoại", bấm để gọi và rê chuột để xem đầy đủ thông tin liên hệ. */
export function ContactChip({ contact, className }: { contact: ContactChipValue; className?: string }) {
  const chip = (
    <a
      href={`tel:${contact.phone.replace(/\s/g, '')}`}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1 text-xs text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
        className,
      )}
    >
      <span className="min-w-0 truncate font-medium">{contact.name}</span>
      {contact.phone && (
        <span className="hidden shrink-0 tabular-nums text-muted-foreground 2xl:inline">{contact.phone}</span>
      )}
    </a>
  )

  return (
    <HoverTip
      content={
        <div className="w-60 space-y-1.5 p-1 text-xs">
          <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-1">
            <span className="font-semibold text-foreground">{contact.name}</span>
            {contact.group && (
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {contactGroupLabel(contact.group)}
              </span>
            )}
          </div>
          <div className="space-y-0.5 text-[11px]">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">SĐT chính</span>
              <span className="font-medium tabular-nums text-foreground">{contact.phone || '—'}</span>
            </div>
            {contact.phone2 && (
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">SĐT phụ</span>
                <span className="font-medium tabular-nums text-foreground">{contact.phone2}</span>
              </div>
            )}
          </div>
          {contact.note && (
            <p className="border-t border-border/60 pt-1 text-[11px] text-muted-foreground">{contact.note}</p>
          )}
        </div>
      }
    >
      {chip}
    </HoverTip>
  )
}
