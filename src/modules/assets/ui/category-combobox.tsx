'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  CheckIcon as Check,
  CaretDownIcon as ChevronDown,
  PlusIcon as Plus,
  MagnifyingGlassIcon as Search,
} from '@phosphor-icons/react/ssr'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { AssetGroup } from '@/domain/asset-labels'
import { removeDiacritics } from '@/domain/text'
import { cn } from '@/lib/utils'
import { quickCreateAssetCategoryAction } from '../server/categories/actions'

export type CategoryOption = {
  id: string
  name: string
  isActive?: boolean
}

const TAG_PALETTE = [
  'bg-sky-100 text-sky-800',
  'bg-emerald-100 text-emerald-800',
  'bg-amber-100 text-amber-800',
  'bg-violet-100 text-violet-800',
  'bg-rose-100 text-rose-800',
  'bg-teal-100 text-teal-800',
  'bg-indigo-100 text-indigo-800',
]

function tagTone(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0
  return TAG_PALETTE[Math.abs(hash) % TAG_PALETTE.length]
}

/** Chọn / tạo Loại theo kiểu single-select của Lark: gõ để tìm, bấm "+ Tạo ..." để lưu thẳng vào Cài đặt. */
export function CategoryCombobox({
  id,
  categories,
  value,
  onChange,
  defaultGroup = 'asset',
  placeholder = 'Chọn hoặc tạo loại…',
}: {
  id?: string
  categories: CategoryOption[]
  value: string
  onChange: (name: string, matchedCategoryId: string | null) => void
  defaultGroup?: AssetGroup
  placeholder?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [extra, setExtra] = useState<CategoryOption[]>([])
  const [creating, startCreate] = useTransition()

  const allCategories = [
    ...categories.filter((c) => c.isActive !== false),
    ...extra.filter((e) => !categories.some((c) => c.id === e.id)),
  ]
  const trimmedSearch = search.trim()
  const query = removeDiacritics(trimmedSearch).toLowerCase()
  const filtered = query
    ? allCategories.filter((c) => removeDiacritics(c.name).toLowerCase().includes(query))
    : allCategories
  const exactInList = allCategories.find((c) => c.name.trim().toLowerCase() === trimmedSearch.toLowerCase())
  const selectedMatch = allCategories.find((c) => c.name.trim().toLowerCase() === value.trim().toLowerCase())

  function pick(c: CategoryOption) {
    onChange(c.name, c.id)
    setSearch('')
    setOpen(false)
  }

  function createInline() {
    if (!trimmedSearch || creating) return
    startCreate(async () => {
      const r = await quickCreateAssetCategoryAction(trimmedSearch, defaultGroup)
      if (!r.ok) return void toast.error(r.error)
      const created: CategoryOption = { id: r.data.id, name: r.data.name, isActive: true }
      setExtra((prev) => [...prev, created])
      onChange(created.name, created.id)
      setSearch('')
      setOpen(false)
      toast.success(`Đã thêm loại "${created.name}" vào Cài đặt`)
      router.refresh()
    })
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSearch('')
      }}
    >
      <PopoverTrigger
        id={id}
        type="button"
        aria-label="Chọn loại"
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs transition-colors hover:bg-muted/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
          !value.trim() && 'text-muted-foreground',
        )}
      >
        <span className="min-w-0 truncate">
          {value.trim() ? (
            <span
              className={cn(
                'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium',
                tagTone(selectedMatch?.name ?? value),
              )}
            >
              {selectedMatch?.name ?? value}
            </span>
          ) : (
            placeholder
          )}
        </span>
        <ChevronDown
          className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 gap-1.5 p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && trimmedSearch && !exactInList) {
                e.preventDefault()
                createInline()
              }
            }}
            placeholder="Tìm hoặc nhập loại mới…"
            className="h-8 pl-8 text-xs"
            autoComplete="off"
          />
        </div>
        <div role="listbox" className="max-h-52 space-y-0.5 overflow-y-auto pt-0.5">
          {filtered.map((c) => {
            const selected = selectedMatch?.id === c.id
            return (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => pick(c)}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent',
                  selected && 'bg-accent/70',
                )}
              >
                <span className={cn('inline-flex items-center rounded-md px-2 py-0.5 font-medium', tagTone(c.name))}>
                  {c.name}
                </span>
                {selected && <Check className="size-3.5 shrink-0 text-primary" />}
              </button>
            )
          })}
          {filtered.length === 0 && !trimmedSearch && (
            <p className="px-2 py-3 text-center text-xs text-muted-foreground">
              Chưa có loại nào. Nhập tên ở trên để tạo.
            </p>
          )}
          {trimmedSearch && !exactInList && (
            <button
              type="button"
              disabled={creating}
              onClick={createInline}
              className={cn(
                'flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs font-medium text-primary hover:bg-accent disabled:opacity-50',
                filtered.length > 0 && 'mt-1 border-t border-border/60 pt-2',
              )}
            >
              <Plus className="size-3.5 shrink-0" />
              <span>{creating ? 'Đang tạo…' : 'Tạo'}</span>
              <span
                className={cn(
                  'inline-flex max-w-32 items-center truncate rounded-md px-2 py-0.5 font-medium',
                  tagTone(trimmedSearch),
                )}
              >
                {trimmedSearch}
              </span>
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
