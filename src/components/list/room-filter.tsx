'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CaretDownIcon as ChevronDown, DoorOpenIcon as DoorOpen } from '@phosphor-icons/react/ssr'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { setListParams, useFacilitySelection, useRoomSelection } from './use-list-params'

export type RoomFilterRoom = { id: string; code: string; facilityId: string }

/** Tra id phòng từ (toà, mã phòng) cho dữ liệu chỉ có mã phòng. */
export function roomIdLookup(rooms: RoomFilterRoom[]): (facilityId: string, code: string | null) => string | null {
  const map = new Map(rooms.map((r) => [`${r.facilityId}|${r.code}`, r.id]))
  return (facilityId, code) => (code ? (map.get(`${facilityId}|${code}`) ?? null) : null)
}

/**
 * Bộ lọc phòng đi kèm bộ lọc toà (tham số URL `phong`, cùng cách với `toa`).
 * Đã chọn toà thì chỉ liệt kê phòng của các toà đó; có nhiều toà thì ghi tên toà cạnh mã phòng.
 */
export function RoomFilter({
  rooms,
  facilities,
  align = 'left',
}: {
  rooms: RoomFilterRoom[]
  facilities: { id: string; name: string }[]
  align?: 'left' | 'right'
}) {
  const facilityIds = useMemo(() => facilities.map((f) => f.id), [facilities])
  const toa = useFacilitySelection(facilityIds)
  const roomIds = useMemo(() => rooms.map((r) => r.id), [rooms])
  const checked = useRoomSelection(roomIds)
  const [query, setQuery] = useState('')
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const facilityName = useMemo(() => new Map(facilities.map((f) => [f.id, f.name])), [facilities])

  useEffect(() => {
    function close(event: PointerEvent) {
      const details = detailsRef.current
      if (!details?.open) return
      if (event.target instanceof Node && details.contains(event.target)) return
      details.open = false
    }
    function esc(event: KeyboardEvent) {
      const details = detailsRef.current
      if (!details?.open || event.key !== 'Escape') return
      details.open = false
      details.querySelector('summary')?.focus()
    }
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('keydown', esc, true)
    }
  }, [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rooms
      .filter((r) => (toa.length === 0 || toa.includes(r.facilityId)) && (!q || r.code.toLowerCase().includes(q)))
      .sort(
        (a, b) =>
          (facilityName.get(a.facilityId) ?? '').localeCompare(facilityName.get(b.facilityId) ?? '', 'vi') ||
          a.code.localeCompare(b.code, 'vi', { numeric: true }),
      )
  }, [rooms, toa, query, facilityName])
  const showFacility = (toa.length === 0 ? facilities.length : toa.length) > 1
  /** Nhiều toà mà chưa chọn toà nào thì chưa cho chọn phòng. */
  const needFacility = toa.length === 0 && facilities.length > 1

  function update(ids: string[]) {
    setListParams({ phong: ids.join(',') || null })
  }

  // Bỏ chọn toà thì các phòng đã chọn của toà đó cũng bỏ theo.
  useEffect(() => {
    if (checked.length === 0) return
    const facilityOf = new Map(rooms.map((r) => [r.id, r.facilityId]))
    const keep = checked.filter((id) => !needFacility && (toa.length === 0 || toa.includes(facilityOf.get(id) ?? '')))
    if (keep.length !== checked.length) setListParams({ phong: keep.join(',') || null })
  }, [checked, toa, needFacility, rooms])

  // Chưa chọn toà thì ẩn ô Phòng (không để một ô tắt chiếm chỗ); chọn toà xong ô mới hiện ra.
  if (needFacility) return null

  return (
    <details
      ref={detailsRef}
      className={`group relative inline-block font-sans ${needFacility ? 'pointer-events-none opacity-60' : ''}`}
      aria-disabled={needFacility || undefined}
      onClickCapture={(e) => needFacility && e.preventDefault()}
    >
      <summary
        aria-label={needFacility ? 'Phòng (chọn toà trước)' : undefined}
        tabIndex={needFacility ? -1 : undefined}
        className="inline-flex h-9 cursor-pointer list-none items-center gap-2 rounded-lg border border-input bg-card px-3 text-[13px] font-normal text-foreground transition-colors hover:border-ring/50 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 [&::-webkit-details-marker]:hidden"
      >
        <DoorOpen className="size-4 text-muted-foreground max-sm:hidden" />
        <span className="whitespace-nowrap">
          {needFacility ? 'Chọn toà trước' : checked.length ? `Phòng (${checked.length})` : 'Tất cả phòng'}
        </span>
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div
        className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} z-30 mt-1.5 w-64 rounded-xl max-md:fixed max-md:inset-x-4 max-md:w-auto border border-border bg-popover p-1.5 shadow-md`}
      >
        <div className="flex items-center justify-between px-2 pt-1 pb-1.5">
          <span className="text-[13px] font-medium text-muted-foreground">Phòng</span>
          <button
            type="button"
            disabled={!checked.length}
            className="text-[13px] font-medium text-primary underline-offset-2 hover:underline disabled:pointer-events-none disabled:text-muted-foreground/60"
            onClick={() => update([])}
          >
            Bỏ chọn
          </button>
        </div>
        <Input
          aria-label="Tìm phòng"
          placeholder="Tìm mã phòng"
          className="mb-1 h-8"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="max-h-60 overflow-y-auto border-t border-border/60 pt-1">
          {visible.map((r) => {
            const on = checked.includes(r.id)
            return (
              <label
                key={r.id}
                className="flex h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[13px] text-foreground transition-colors hover:bg-muted/60"
              >
                <Checkbox
                  aria-label={`Phòng ${r.code}${showFacility ? ` · ${facilityName.get(r.facilityId) ?? ''}` : ''}`}
                  checked={on}
                  onCheckedChange={(next) => update(next ? [...checked, r.id] : checked.filter((id) => id !== r.id))}
                />
                <span className={`truncate ${on ? 'font-medium' : ''}`}>
                  Phòng {r.code}
                  {showFacility && (
                    <span className="ml-1 text-muted-foreground">· {facilityName.get(r.facilityId) ?? ''}</span>
                  )}
                </span>
              </label>
            )
          })}
          {visible.length === 0 && (
            <p className="px-2 py-3 text-[13px] text-muted-foreground">Không có phòng phù hợp.</p>
          )}
        </div>
      </div>
    </details>
  )
}
