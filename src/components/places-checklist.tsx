'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import type { Place } from '@/domain/places'
import { cn } from '@/lib/utils'

const without = (map: Record<string, boolean>, key: string) =>
  Object.fromEntries(Object.entries(map).filter(([k]) => k !== key))

/**
 * Các vị trí của sự cố hoặc công việc, mỗi vị trí tick xong riêng (chỉ người có quyền sửa mới tick được).
 * Tick hiện ngay, máy chủ lưu phía sau; lưu lỗi thì trả ô về như cũ. Mỗi vị trí lưu lần lượt để bấm nhanh không bị lộn.
 */
export function PlacesChecklist({
  places,
  canEdit,
  title,
  save,
  onChanged,
}: {
  places: Place[]
  canEdit: boolean
  title: string
  save: (placeId: string, done: boolean) => Promise<{ ok: true } | { ok: false; error: string }>
  onChanged?: (placeId: string, done: boolean) => void | Promise<void>
}) {
  const [local, setLocal] = useState<Record<string, boolean>>({})
  const queue = useRef(new Map<string, Promise<unknown>>())
  if (places.length === 0) return null
  const isDone = (p: Place) => local[p.id] ?? p.done
  const done = places.filter(isDone).length

  function toggle(place: Place, next: boolean) {
    setLocal((cur) => ({ ...cur, [place.id]: next }))
    const run = (queue.current.get(place.id) ?? Promise.resolve()).then(async () => {
      const r = await save(place.id, next)
      if (!r.ok) {
        toast.error(r.error)
        setLocal((cur) => without(cur, place.id))
        return
      }
      await onChanged?.(place.id, next)
      // Chỉ bỏ giá trị tạm khi không còn lần bấm nào đang chờ cho vị trí này.
      if (queue.current.get(place.id) === run) setLocal((cur) => without(cur, place.id))
    })
    queue.current.set(place.id, run)
  }

  return (
    <section className="space-y-2" aria-label={title}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        {places.length > 1 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            Đã xong <span className="font-semibold text-foreground">{done}</span>/{places.length}
          </span>
        )}
      </div>
      <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {places.map((p) => {
          const checked = isDone(p)
          return (
            <li key={p.id}>
              <label
                className={cn(
                  'flex min-h-9 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px] transition-colors',
                  checked ? 'border-primary/30 bg-primary/5 text-muted-foreground' : 'border-border/70 bg-card',
                  canEdit ? 'cursor-pointer hover:border-primary/50' : 'cursor-default',
                )}
              >
                <Checkbox
                  checked={checked}
                  disabled={!canEdit}
                  aria-label={`${p.label} đã xong`}
                  onCheckedChange={(v) => toggle(p, v === true)}
                />
                <span className={cn('min-w-0 flex-1 truncate', checked && 'line-through')}>{p.label}</span>
              </label>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
