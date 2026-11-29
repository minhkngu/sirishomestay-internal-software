import { ContactChip, type ContactChipValue } from '@/modules/contacts/ui'

/** Tối đa hai chip liên hệ (thợ, nhà cung cấp) trên thẻ hoặc dòng sự cố; vượt thì "+n". */
export function IncidentContacts({ items }: { items: ContactChipValue[] }) {
  if (items.length === 0) return null
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {items.slice(0, 2).map((c) => (
        <ContactChip key={c.id} contact={c} />
      ))}
      {items.length > 2 && <span className="text-xs text-muted-foreground">+{items.length - 2}</span>}
    </span>
  )
}
