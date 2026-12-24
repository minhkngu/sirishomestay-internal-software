'use client'

import { useMemo, useState } from 'react'
import { CheckIcon as Check, MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import { PickerField } from '@/components/picker-field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent } from '@/components/ui/popover'
import { removeDiacritics } from '@/domain/text'
import { cn } from '@/lib/utils'

export type CustomerOption = { id: string; name: string; phone: string; facilityId: string | null }

const LABEL = 'Chọn khách hàng'

/**
 * Ô chọn khách hàng để điền sẵn tên và số điện thoại người nhận; không chọn thì nhập tay ở các ô bên dưới.
 * "Đã chọn" chỉ ghi nhận khi bấm chọn đúng một người trong danh sách: gõ tay một cái tên trùng (kể cả khi có hai khách
 * cùng tên) không xác nhận liên kết với khách nào, và sửa tên sau khi chọn thì bỏ đánh dấu.
 */
export function CustomerPicker({
  options,
  facilities,
  selectedName,
  onPick,
}: {
  options: CustomerOption[]
  facilities: { id: string; name: string }[]
  /** Tên người nhận đang điền: khách trùng tên hiện là đã chọn. */
  selectedName: string
  onPick: (customer: CustomerOption) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [pickedId, setPickedId] = useState<string | null>(null)
  const facilityName = (id: string | null) => facilities.find((f) => f.id === id)?.name ?? ''
  const query = removeDiacritics(search).trim().toLowerCase()
  const shown = useMemo(
    () =>
      query ? options.filter((o) => removeDiacritics(`${o.name} ${o.phone}`).toLowerCase().includes(query)) : options,
    [options, query],
  )
  const chosen = options.find((o) => o.id === pickedId && o.name === selectedName.trim())

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch('')
      }}
    >
      <PickerField label={LABEL} open={open}>
        {chosen ? (
          <span className="truncate font-medium">{chosen.name}</span>
        ) : (
          <span className="truncate text-muted-foreground">{LABEL} (hoặc nhập tay bên dưới)</span>
        )}
      </PickerField>
      <PopoverContent align="start" className="w-[min(92vw,24rem)] gap-1.5 p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            type="search"
            aria-label="Tìm khách hàng"
            placeholder="Tìm tên, số điện thoại…"
            className="h-8 pl-8 text-[13px]"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div role="listbox" aria-label={LABEL} className="max-h-60 overflow-y-auto">
          {shown.map((o) => {
            const on = o.id === chosen?.id
            return (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => {
                  setPickedId(o.id)
                  onPick(o)
                  setOpen(false)
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-accent',
                  on && 'bg-accent/70',
                )}
              >
                <Check className={cn('size-3.5 shrink-0 text-primary', !on && 'invisible')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{o.name || 'Chưa có tên'}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[o.phone, facilityName(o.facilityId)].filter(Boolean).join(', ')}
                  </span>
                </span>
              </button>
            )
          })}
          {shown.length === 0 && (
            <p className="px-2 py-3 text-center text-xs text-muted-foreground">Không có khách nào khớp.</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
