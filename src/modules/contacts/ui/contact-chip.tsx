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
  bankName?: string
  bankAccount?: string
  bankAccountName?: string
}

/** Số tài khoản, ngân hàng và chủ tài khoản, mỗi thứ một dòng. */
export function BankAccountLines({
  contact,
}: {
  contact: Pick<ContactChipValue, 'bankName' | 'bankAccount' | 'bankAccountName'>
}) {
  return (
    <>
      <span className="font-medium tabular-nums">{contact.bankAccount}</span>
      {contact.bankName && <span className="block">{contact.bankName}</span>}
      {contact.bankAccountName && <span className="block">{contact.bankAccountName}</span>}
    </>
  )
}

/** Đủ thông tin một liên hệ: tên, nhóm, số điện thoại, tài khoản nhận tiền và ghi chú. */
export function ContactDetails({ contact }: { contact: ContactChipValue }) {
  return (
    <>
      <p className="text-sm font-semibold break-words text-foreground">{contact.name}</p>
      {contact.group && <p className="text-muted-foreground">{contactGroupLabel(contact.group)}</p>}
      {/* Nhãn một cột, giá trị một cột để số điện thoại và ghi chú thẳng hàng. */}
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t border-border/60 pt-2">
        <dt className="text-muted-foreground">SĐT chính</dt>
        <dd className="font-medium tabular-nums text-foreground">
          {contact.phone ? (
            <a href={`tel:${contact.phone.replace(/\s/g, '')}`} className="text-primary hover:underline">
              {contact.phone}
            </a>
          ) : (
            '—'
          )}
        </dd>
        {contact.phone2 && (
          <>
            <dt className="text-muted-foreground">SĐT phụ</dt>
            <dd className="font-medium tabular-nums text-foreground">
              <a href={`tel:${contact.phone2.replace(/\s/g, '')}`} className="text-primary hover:underline">
                {contact.phone2}
              </a>
            </dd>
          </>
        )}
        {contact.bankAccount && (
          <>
            <dt className="text-muted-foreground">Tài khoản</dt>
            <dd className="break-words text-foreground">
              <BankAccountLines contact={contact} />
            </dd>
          </>
        )}
        {contact.note && (
          <>
            <dt className="text-muted-foreground">Ghi chú</dt>
            <dd className="break-words whitespace-pre-line text-foreground">{contact.note}</dd>
          </>
        )}
      </dl>
    </>
  )
}

/** Chip nhỏ "Tên · số điện thoại", bấm để gọi và rê chuột để xem đầy đủ thông tin liên hệ. */
export function ContactChip({ contact, className }: { contact: ContactChipValue; className?: string }) {
  const chip = (
    <a
      href={`tel:${contact.phone.replace(/\s/g, '')}`}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border/70 bg-muted/50 h-5.5 px-2 text-xs leading-none text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none',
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
        <div className="w-60 p-2 text-xs">
          <ContactDetails contact={contact} />
        </div>
      }
    >
      {chip}
    </HoverTip>
  )
}
