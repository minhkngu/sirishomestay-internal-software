'use client'

import { useMemo, useState } from 'react'
import { Check, ChevronDown, Plus, Search } from 'lucide-react'
import { RowRemoveButton } from '@/components/row-actions'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { removeDiacritics } from '@/domain/text'
import { cn } from '@/lib/utils'
import { contactGroupLabel } from '../domain/groups'
import { ContactFormDialog } from './contact-form'

export type ContactOption = { id: string; name: string; phone: string; group: string }

/**
 * Ô chọn liên hệ theo kiểu Lark Base: bấm mở popover tìm kiếm, chọn nhanh và có nút "+ Thêm liên hệ mới" ngay trong popup.
 */
export function ContactField({
  options,
  value,
  onChange,
  facilities,
  multiple = true,
  defaultGroup,
  label = 'Chọn liên hệ',
}: {
  options: ContactOption[]
  value: string[]
  onChange: (ids: string[]) => void
  facilities: { id: string; name: string }[]
  multiple?: boolean
  defaultGroup?: string
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)

  const chosen = useMemo(() => options.filter((o) => value.includes(o.id)), [options, value])
  const query = removeDiacritics(search).trim().toLowerCase()
  const filtered = useMemo(
    () =>
      query
        ? options.filter((o) =>
            removeDiacritics(`${o.name} ${o.phone} ${contactGroupLabel(o.group)}`)
              .toLowerCase()
              .includes(query),
          )
        : options,
    [options, query],
  )

  function toggle(id: string) {
    if (!multiple) {
      onChange(value.includes(id) ? [] : [id])
      setOpen(false)
      return
    }
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  }

  return (
    <div>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setSearch('')
        }}
      >
        <PopoverTrigger
          type="button"
          aria-label={label}
          className={cn(
            'flex min-h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-2.5 py-1 text-left text-sm shadow-xs transition-colors hover:bg-muted/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
            chosen.length === 0 && 'text-muted-foreground',
          )}
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
            {chosen.length > 0 ? (
              chosen.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex max-w-full items-center gap-0.5 rounded-md bg-muted py-0.5 pl-2 pr-0.5 text-xs font-medium text-foreground"
                >
                  <span className="truncate">{c.name}</span>
                  <RowRemoveButton
                    label={`Bỏ chọn ${c.name}`}
                    onClick={() => onChange(value.filter((x) => x !== c.id))}
                  />
                </span>
              ))
            ) : (
              <span className="truncate">{label}</span>
            )}
          </span>
          <ChevronDown
            className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
          />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 gap-1.5 p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, số điện thoại…"
              className="h-8 pl-8 text-xs"
              autoComplete="off"
            />
          </div>
          <div role="listbox" className="max-h-52 space-y-0.5 overflow-y-auto pt-0.5">
            {filtered.map((o) => {
              const selected = value.includes(o.id)
              return (
                <button
                  key={o.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => toggle(o.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent',
                    selected && 'bg-accent/70',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-foreground">{o.name}</span>
                    {o.phone && <span className="block truncate text-[11px] text-muted-foreground">{o.phone}</span>}
                  </span>
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {contactGroupLabel(o.group)}
                  </span>
                  {selected && <Check className="size-3.5 shrink-0 text-primary" />}
                </button>
              )
            })}
            {filtered.length === 0 && (
              <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                {search.trim() ? 'Không có liên hệ nào khớp.' : 'Chưa có liên hệ nào.'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              setAdding(true)
            }}
            className="flex w-full items-center gap-1.5 rounded-md border-t border-border/60 px-2 pt-2 pb-1 text-left text-xs font-medium text-primary hover:bg-accent"
          >
            <Plus className="size-3.5 shrink-0" />
            <span>{search.trim() ? `Thêm liên hệ “${search.trim()}”` : 'Thêm liên hệ mới'}</span>
          </button>
        </PopoverContent>
      </Popover>

      {adding && (
        <ContactFormDialog
          defaultGroup={defaultGroup}
          facilities={facilities}
          open
          onOpenChange={setAdding}
          onSaved={(id) => onChange(multiple ? [...value, id] : [id])}
        />
      )}
    </div>
  )
}
