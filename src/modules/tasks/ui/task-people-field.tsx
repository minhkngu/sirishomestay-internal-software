'use client'

import { useMemo, useState } from 'react'
import { CheckIcon as Check, MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import { PickerField } from '@/components/picker-field'
import { RowRemoveButton } from '@/components/row-actions'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent } from '@/components/ui/popover'
import { removeDiacritics } from '@/domain/text'
import { cn } from '@/lib/utils'

export type TaskPersonOption = { id: string; name: string }

/**
 * Ô chọn nhiều người của một vai trò trong công việc: bấm mở danh sách có ô tìm, chọn xong hiện thành thẻ.
 * `taken` là người đã giữ vai trò khác trong cùng việc; họ bị mờ đi vì mỗi người chỉ giữ một vai trò.
 */
export function TaskPeopleField({
  label,
  options,
  value,
  taken = [],
  onChange,
}: {
  label: string
  options: TaskPersonOption[]
  value: string[]
  taken?: string[]
  onChange: (ids: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const chosen = useMemo(() => options.filter((o) => value.includes(o.id)), [options, value])
  const query = removeDiacritics(search).trim().toLowerCase()
  const filtered = useMemo(
    () => (query ? options.filter((o) => removeDiacritics(o.name).toLowerCase().includes(query)) : options),
    [options, query],
  )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch('')
      }}
    >
      <PickerField label={label} open={open}>
        {chosen.length > 0 ? (
          chosen.map((p) => (
            <span
              key={p.id}
              className="inline-flex max-w-full items-center gap-0.5 rounded-md bg-muted py-0.5 pl-2 pr-0.5 text-xs font-medium text-foreground"
            >
              <span className="truncate">{p.name}</span>
              <RowRemoveButton label={`Bỏ ${p.name}`} onClick={() => onChange(value.filter((x) => x !== p.id))} />
            </span>
          ))
        ) : (
          <span className="truncate text-muted-foreground">{label}</span>
        )}
      </PickerField>
      <PopoverContent align="start" className="w-72 gap-1.5 p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên…"
            className="h-8 pl-8 text-xs"
            autoComplete="off"
          />
        </div>
        <div role="listbox" aria-multiselectable className="max-h-52 space-y-0.5 overflow-y-auto pt-0.5">
          {filtered.map((o) => {
            const selected = value.includes(o.id)
            const other = !selected && taken.includes(o.id)
            return (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={selected}
                disabled={other}
                onClick={() => onChange(selected ? value.filter((x) => x !== o.id) : [...value, o.id])}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent',
                  selected && 'bg-accent/70',
                )}
              >
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">{o.name}</span>
                {other && <span className="shrink-0 text-xs text-muted-foreground">Đã chọn ở mục khác</span>}
                {selected && <Check className="size-3.5 shrink-0 text-primary" />}
              </button>
            )
          })}
          {filtered.length === 0 && (
            <p className="px-2 py-3 text-center text-xs text-muted-foreground">Không có ai khớp.</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
