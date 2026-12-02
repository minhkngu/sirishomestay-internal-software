import { cn } from '@/lib/utils'

export type ContactChipValue = { id: string; name: string; phone: string; group?: string }

/** Chip nhỏ "Tên · số điện thoại", bấm để gọi. Nền xám nhạt, không dùng màu thương hiệu. */
export function ContactChip({ contact, className }: { contact: ContactChipValue; className?: string }) {
  return (
    <a
      href={`tel:${contact.phone.replace(/\s/g, '')}`}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-full border border-border/70 bg-muted/60 px-2 py-0.5 text-xs text-foreground/80 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
        className,
      )}
    >
      <span className="truncate font-medium">{contact.name}</span>
      <span className="shrink-0 tabular-nums text-muted-foreground">{contact.phone}</span>
    </a>
  )
}
