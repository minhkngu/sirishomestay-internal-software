'use client'

import { useMemo, useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export type PickerItem = {
  id: string
  title: string
  /** Dòng phụ nhỏ dưới tiêu đề (vị trí, ngày...). */
  sub?: string
  /** Nhóm để lọc nhanh (ví dụ loại tài sản, trạng thái). */
  tag?: string
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim()

const MAX_SHOWN = 100

/**
 * Hộp chọn có ô tìm và lọc nhóm, dùng khi danh sách dài (tài sản, sự cố cũ).
 * Chọn một: bấm dòng là xong. Chọn nhiều: tick các dòng rồi bấm nút xác nhận.
 */
export function PickerDialog({
  open,
  onOpenChange,
  title,
  description,
  items,
  selected,
  multiple = false,
  searchPlaceholder = 'Tìm…',
  tagPlaceholder = 'Mọi nhóm',
  confirmLabel = 'Chọn',
  emptyText = 'Không có mục nào khớp.',
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  items: PickerItem[]
  selected: string[]
  multiple?: boolean
  searchPlaceholder?: string
  tagPlaceholder?: string
  confirmLabel?: string
  emptyText?: string
  onConfirm: (ids: string[]) => void
}) {
  const [q, setQ] = useState('')
  const [tag, setTag] = useState('')
  const [draft, setDraft] = useState<string[]>(selected)

  const tags = useMemo(() => [...new Set(items.map((i) => i.tag).filter((t): t is string => !!t))], [items])
  const text = fold(q)
  const matches = useMemo(
    () =>
      items.filter(
        (i) => (!tag || i.tag === tag) && (!text || fold(`${i.title} ${i.sub ?? ''} ${i.tag ?? ''}`).includes(text)),
      ),
    [items, tag, text],
  )
  const shown = matches.slice(0, MAX_SHOWN)

  function pick(id: string) {
    if (!multiple) {
      onConfirm([id])
      onOpenChange(false)
      return
    }
    setDraft((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  }

  return (
    <FormDialog title={title} description={description} open={open} onOpenChange={onOpenChange} size="md">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Input
            autoFocus
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            className="min-w-0 flex-1 basis-48"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {tags.length > 1 && (
            <OptionSelect
              ariaLabel="Lọc theo nhóm"
              className="w-full sm:w-44"
              value={tag}
              onValueChange={setTag}
              options={[{ value: '', label: tagPlaceholder }, ...tags.map((t) => ({ value: t, label: t }))]}
            />
          )}
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">
          {matches.length > MAX_SHOWN
            ? `Hiện ${MAX_SHOWN}/${matches.length} mục, gõ thêm để thu hẹp`
            : `${matches.length} mục`}
        </p>
        {shown.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border/80 px-4 py-8 text-center text-sm text-muted-foreground">
            {emptyText}
          </p>
        ) : (
          <ul className="max-h-[50vh] divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/70">
            {shown.map((i) => {
              const on = multiple ? draft.includes(i.id) : selected.includes(i.id)
              return (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => pick(i.id)}
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/40',
                      on && 'bg-primary/5',
                    )}
                  >
                    {multiple && (
                      <input type="checkbox" readOnly tabIndex={-1} checked={on} className="pointer-events-none" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{i.title}</span>
                      {i.sub && <span className="block truncate text-xs text-muted-foreground">{i.sub}</span>}
                    </span>
                    {i.tag && <span className="shrink-0 text-xs text-muted-foreground">{i.tag}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {multiple && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground tabular-nums">Đã chọn {draft.length}</span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Huỷ
              </Button>
              <Button
                type="button"
                onClick={() => {
                  onConfirm(draft)
                  onOpenChange(false)
                }}
              >
                {confirmLabel}
              </Button>
            </div>
          </div>
        )}
      </div>
    </FormDialog>
  )
}
