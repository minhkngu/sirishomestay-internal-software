'use client'

import { useState } from 'react'
import { PickerDialog, type PickerItem } from '@/components/picker-dialog'
import { Button } from '@/components/ui/button'
import { contactGroupLabel } from '../domain/groups'
import { ContactChip } from './contact-chip'
import { ContactFormDialog } from './contact-form'

export type ContactOption = { id: string; name: string; phone: string; group: string }

/**
 * Ô chọn liên hệ: hiện các chip đã chọn, nút mở popup tìm (lọc theo nhóm) và nút thêm liên hệ mới ngay tại chỗ.
 * `options` do trang nạp từ listContacts; người vừa tạo được tự chọn sau khi trang làm mới.
 */
export function ContactField({
  options,
  value,
  onChange,
  facilities,
  multiple = true,
  label = 'Chọn liên hệ',
}: {
  options: ContactOption[]
  value: string[]
  onChange: (ids: string[]) => void
  facilities: { id: string; name: string }[]
  multiple?: boolean
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const items: PickerItem[] = options.map((o) => ({
    id: o.id,
    title: o.name,
    sub: o.phone,
    tag: contactGroupLabel(o.group),
  }))
  const chosen = options.filter((o) => value.includes(o.id))
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {chosen.map((c) => (
          <ContactChip key={c.id} contact={c} />
        ))}
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
          {chosen.length ? 'Đổi' : label}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(true)}>
          Thêm liên hệ mới
        </Button>
      </div>
      {open && (
        <PickerDialog
          open
          onOpenChange={setOpen}
          title={label}
          items={items}
          selected={value}
          multiple={multiple}
          searchPlaceholder="Tìm theo tên hoặc số điện thoại"
          tagPlaceholder="Mọi nhóm"
          confirmLabel="Chọn"
          onConfirm={(ids) => {
            onChange(ids)
            setOpen(false)
          }}
        />
      )}
      {adding && (
        <ContactFormDialog
          facilities={facilities}
          open
          onOpenChange={setAdding}
          onSaved={(id) => onChange(multiple ? [...value, id] : [id])}
        />
      )}
    </div>
  )
}
