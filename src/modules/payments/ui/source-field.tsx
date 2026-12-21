'use client'

import { useState } from 'react'
import { CheckIcon as Check, PlusIcon as Plus, MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import { useTableFilter } from '@/components/list/table-filter'
import { PickerField } from '@/components/picker-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent } from '@/components/ui/popover'
import { formatDateVN } from '@/domain/dates'
import { formatVND } from '@/domain/money'
import { removeDiacritics } from '@/domain/text'
import { cn } from '@/lib/utils'
import { samePayee } from '../domain/payment-request'
import { LineSourceInfo } from './line-source-info'
import type { DraftLine, SourceRow } from './pick-lines'

const fold = (text: string) => removeDiacritics(text).toLowerCase().trim()

/**
 * Ô liên kết kiểu Lark Base: bấm ô thì danh sách xổ ngay dưới, tìm, lọc và tích nhiều khoản liền, bấm "Xong" là đóng.
 * Mỗi dòng ghi đủ toà, phòng, người nhận, ngày, trạng thái, số tiền; nút ⓘ xem nhanh chi tiết mà không đổi lựa chọn.
 * Ô chỉ ghi "Đã chọn N khoản"; từng khoản đã chọn nằm ở danh sách bên dưới form, bỏ ở đó.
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
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const facilityName = (id: string | null) => facilities.find((f) => f.id === id)?.name ?? ''
  const { filtered, controls } = useTableFilter(rows, [
    { id: 'title', label: 'Nội dung', value: (r) => r.option.title },
    { id: 'facility', label: 'Cơ sở', value: (r) => facilityName(r.option.facilityId) },
    { id: 'where', label: 'Vị trí', value: (r) => r.option.where },
    { id: 'payee', label: 'Người nhận', value: (r) => r.option.payee.name },
    { id: 'state', label: 'Trạng thái', value: (r) => r.option.state },
    { id: 'date', label: 'Ngày', type: 'date', value: (r) => r.option.date },
    { id: 'amount', label: 'Số tiền', type: 'number', value: (r) => r.option.amount },
  ])
  const query = fold(search)
  const shown = filtered.filter(
    (r) =>
      !query ||
      fold(`${r.option.title} ${facilityName(r.option.facilityId)} ${r.option.where} ${r.option.payee.name}`).includes(
        query,
      ),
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
            <span className="min-w-0 truncate">
              <span className="font-medium">Đã chọn {lines.length} khoản</span>
              <span className="text-muted-foreground">
                {' · '}
                {lines.map((line) => line.title || 'Khoản nhập tay').join(', ')}
              </span>
            </span>
          ) : (
            <span className="truncate text-muted-foreground">{placeholder}</span>
          )}
        </PickerField>
        <PopoverContent align="start" className="w-[min(92vw,36rem)] gap-1.5 p-2">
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
          <div role="listbox" aria-label={label} aria-multiselectable className="max-h-72 overflow-y-auto">
            {shown.map(({ key, type, option }) => {
              const on = lines.some((l) => l.key === key)
              const other = !on && !!option.payee.name && !!payeeName.trim() && !samePayee(option.payee.name, payeeName)
              const place = [facilityName(option.facilityId), option.where].filter(Boolean).join(' · ')
              const meta = [
                option.payee.name,
                formatDateVN(option.date),
                option.state,
                other && 'khác người nhận',
              ].filter(Boolean)
              return (
                <div
                  key={key}
                  role="presentation"
                  className={cn(
                    'flex items-center rounded-md hover:bg-accent',
                    on && 'bg-accent/70',
                    other && 'opacity-50',
                  )}
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={on}
                    disabled={other}
                    onClick={() => onToggle(key)}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] disabled:cursor-not-allowed"
                  >
                    <Check className={cn('size-3.5 shrink-0 text-primary', !on && 'invisible')} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{option.title}</span>
                      {place && <span className="block truncate text-xs text-foreground/80">{place}</span>}
                      {meta.length > 0 && (
                        <span className="block truncate text-xs text-muted-foreground">{meta.join(' · ')}</span>
                      )}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {option.amount ? formatVND(option.amount) : 'Chưa có giá'}
                    </span>
                  </button>
                  <LineSourceInfo type={type} source={option} icon />
                </div>
              )
            })}
            {shown.length === 0 && (
              <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                {rows.length === 0 ? 'Không có khoản nào đang chờ chi.' : 'Không có khoản nào khớp.'}
              </p>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
            {onManual ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onManual()
                }}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs font-medium text-primary hover:bg-accent"
              >
                <Plus className="size-3.5 shrink-0" /> Nhập tay
              </button>
            ) : (
              <span />
            )}
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">Đã chọn {lines.length}</span>
            <Button type="button" size="sm" onClick={() => setOpen(false)}>
              Xong
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
