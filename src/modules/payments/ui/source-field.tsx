'use client'

import { useState } from 'react'
import { CheckIcon as Check, PlusIcon as Plus, MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import { useTableFilter } from '@/components/list/table-filter'
import { PickerField } from '@/components/picker-field'
import { RowRemoveButton } from '@/components/row-actions'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent } from '@/components/ui/popover'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { removeDiacritics } from '@/domain/text'
import { cn } from '@/lib/utils'
import { samePayee } from '../domain/payment-request'
import type { DraftLine, SourceRow } from './pick-lines'

const fold = (text: string) => removeDiacritics(text).toLowerCase().trim()

/**
 * Ô liên kết kiểu Lark Base: bấm ô thì danh sách xổ ngay dưới, tìm, lọc và tích; khoản đã chọn hiện thành thẻ trong ô.
 */
export function SourceField({
  label,
  placeholder,
  rows,
  facilities,
  lines,
  payeeName,
  onToggle,
  onManual,
  onRemove,
}: {
  label: string
  placeholder: string
  rows: SourceRow[]
  facilities: { id: string; name: string }[]
  /** Các khoản của mục này đang có trong phiếu, kể cả khoản nhập tay. */
  lines: DraftLine[]
  /** Người nhận của phiếu: khoản ghi cho người khác không tích được. */
  payeeName: string
  onToggle: (key: string) => void
  /** Có thì hiện nút nhập tay. */
  onManual?: () => void
  onRemove: (key: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const facilityName = (id: string | null) => facilities.find((f) => f.id === id)?.name ?? ''
  const { filtered, controls } = useTableFilter(rows, [
    { id: 'title', label: 'Nội dung', value: (r) => r.option.title },
    { id: 'facility', label: 'Cơ sở', value: (r) => facilityName(r.option.facilityId) },
    { id: 'payee', label: 'Người nhận', value: (r) => r.option.payee.name },
    { id: 'state', label: 'Trạng thái', value: (r) => r.option.state },
    { id: 'date', label: 'Ngày', type: 'date', value: (r) => r.option.date },
    { id: 'amount', label: 'Số tiền', type: 'number', value: (r) => r.option.amount },
  ])
  const query = fold(search)
  const shown = filtered.filter(
    (r) =>
      !query || fold(`${r.option.title} ${facilityName(r.option.facilityId)} ${r.option.payee.name}`).includes(query),
  )

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setSearch('')
        }}
      >
        <PickerField label={placeholder} open={open}>
          {lines.length > 0 ? (
            lines.map((line) => {
              const name = line.title || 'Khoản nhập tay'
              return (
                <span
                  key={line.key}
                  className="inline-flex max-w-full items-center gap-0.5 rounded-md bg-muted py-0.5 pr-0.5 pl-2 text-xs font-medium"
                >
                  <span className="truncate">{name}</span>
                  <RowRemoveButton label={`Bỏ ${name}`} onClick={() => onRemove(line.key)} />
                </span>
              )
            })
          ) : (
            <span className="truncate text-muted-foreground">{placeholder}</span>
          )}
        </PickerField>
        <PopoverContent align="start" className="w-[min(92vw,32rem)] gap-1.5 p-2">
          <div className="flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                type="search"
                aria-label={`Tìm: ${label}`}
                placeholder="Tìm kiếm…"
                className="h-8 pl-8 text-[13px]"
                autoComplete="off"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {controls}
          </div>
          <div role="listbox" aria-label={label} aria-multiselectable className="max-h-60 overflow-y-auto">
            {shown.map(({ key, option }) => {
              const on = lines.some((l) => l.key === key)
              const other = !on && !!option.payee.name && !!payeeName.trim() && !samePayee(option.payee.name, payeeName)
              const sub = [
                facilityName(option.facilityId),
                option.payee.name,
                formatDateVN(option.date),
                option.state,
                other && 'khác người nhận',
              ].filter(Boolean)
              return (
                <button
                  key={key}
                  type="button"
                  role="option"
                  aria-selected={on}
                  disabled={other}
                  onClick={() => onToggle(key)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-accent disabled:opacity-50 disabled:hover:bg-transparent',
                    on && 'bg-accent/70',
                  )}
                >
                  <Check className={cn('size-3.5 shrink-0 text-primary', !on && 'invisible')} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{option.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{sub.join(', ')}</span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {option.amount ? formatVND(option.amount) : 'Chưa có giá'}
                  </span>
                </button>
              )
            })}
            {shown.length === 0 && (
              <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                {rows.length === 0 ? 'Không có khoản nào đang chờ chi.' : 'Không có khoản nào khớp.'}
              </p>
            )}
          </div>
          {onManual && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onManual()
              }}
              className="flex w-full items-center gap-1.5 rounded-md border-t border-border/60 px-2 pt-2 pb-1 text-left text-xs font-medium text-primary hover:bg-accent"
            >
              <Plus className="size-3.5 shrink-0" /> Nhập tay
            </button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}
