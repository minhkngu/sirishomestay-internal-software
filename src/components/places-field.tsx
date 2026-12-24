'use client'
import { CaretDownIcon as CaretDown } from '@phosphor-icons/react/ssr'
import { useState } from 'react'
import { RowRemoveButton } from '@/components/row-actions'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { COMMON_AREA_SUGGESTIONS } from '@/domain/location-areas'
import { MAX_PLACES } from '@/domain/places'
import { cn } from '@/lib/utils'

/** Một vị trí đã chọn: một phòng (`roomId`) hoặc một vị trí khu chung (`area`). */
export type PlaceValue = { roomId: string; area: string }

export const sameRoomIds = (places: PlaceValue[]) => places.flatMap((p) => (p.roomId ? [p.roomId] : []))

const sameArea = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * Nhiều vị trí trong cùng một toà. Bảng chọn có ô tick cho phòng và khu chung, chọn xong vẫn mở để tick tiếp;
 * vị trí tự gõ thêm ở cuối bảng. Các vị trí đã chọn hiện thành chip bên dưới, bấm dấu X để bỏ.
 */
export function PlacesField({
  id,
  areas = [],
  rooms,
  value,
  disabled,
  onChange,
}: {
  id: string
  /** Vị trí khu chung đã khai của toà. */
  areas?: string[]
  rooms: { id: string; code: string }[]
  value: PlaceValue[]
  disabled?: boolean
  onChange: (next: PlaceValue[]) => void
}) {
  const [text, setText] = useState('')
  const chosenRooms = new Set(sameRoomIds(value))
  const roomCode = (roomId: string) => rooms.find((r) => r.id === roomId)?.code ?? ''
  const areaChoices = areas.length ? areas : [...COMMON_AREA_SUGGESTIONS]
  const isArea = (area: string) => value.some((p) => !p.roomId && sameArea(p.area, area))
  // Khu chung tự gõ nằm ngoài danh sách gợi ý thì vẫn hiện trong bảng để bỏ tick được.
  const typedAreas = value.filter((p) => !p.roomId && !areaChoices.some((a) => sameArea(a, p.area))).map((p) => p.area)
  const full = value.length >= MAX_PLACES

  const toggleRoom = (roomId: string, on: boolean) =>
    onChange(on ? [...value, { roomId, area: '' }] : value.filter((p) => p.roomId !== roomId))
  const toggleArea = (area: string, on: boolean) =>
    onChange(on ? [...value, { roomId: '', area }] : value.filter((p) => p.roomId || !sameArea(p.area, area)))
  const addText = () => {
    const area = text.trim()
    if (!area || isArea(area) || full) return
    onChange([...value, { roomId: '', area }])
    setText('')
  }

  const row = (key: string, label: string, checked: boolean, toggle: (on: boolean) => void) => (
    <label
      key={key}
      className={cn(
        'flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-[13px] hover:bg-muted/60',
        (disabled || (full && !checked)) && 'cursor-not-allowed opacity-50',
      )}
    >
      <Checkbox
        checked={checked}
        disabled={disabled || (full && !checked)}
        onCheckedChange={(v) => toggle(v === true)}
      />
      <span className="truncate">{label}</span>
    </label>
  )

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[13px] font-medium">
        Vị trí
      </Label>
      <Popover>
        <PopoverTrigger
          id={id}
          disabled={disabled}
          render={
            <button
              type="button"
              className="flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-card py-2 pr-2.5 pl-3 text-left text-[13px] font-normal transition-[border-color] outline-none hover:border-ring/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50"
            />
          }
        >
          <span className={cn('truncate', value.length === 0 && 'text-muted-foreground')}>
            {value.length ? `Đã chọn ${value.length} vị trí` : 'Chọn phòng hoặc khu chung (được nhiều vị trí)'}
          </span>
          <CaretDown className="size-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" className="max-h-80 w-(--anchor-width) min-w-64 gap-2 overflow-y-auto p-2">
          <div className="space-y-0.5">
            <p className="px-2 pt-1 text-xs font-medium text-muted-foreground">Khu chung</p>
            <div className="grid sm:grid-cols-2">
              {[...areaChoices, ...typedAreas].map((a) => row(`a:${a}`, a, isArea(a), (on) => toggleArea(a, on)))}
            </div>
          </div>
          {rooms.length > 0 && (
            <div className="space-y-0.5">
              <p className="px-2 pt-1 text-xs font-medium text-muted-foreground">Phòng</p>
              <div className="grid grid-cols-2 sm:grid-cols-3">
                {rooms.map((r) => row(`r:${r.id}`, r.code, chosenRooms.has(r.id), (on) => toggleRoom(r.id, on)))}
              </div>
            </div>
          )}
          <div className="flex gap-1.5 border-t border-border/70 pt-2">
            <Input
              aria-label="Vị trí khác"
              maxLength={200}
              placeholder="Vị trí khác, ví dụ Cổng sau"
              disabled={disabled || full}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addText()
                }
              }}
            />
            <Button type="button" variant="outline" disabled={disabled || full || !text.trim()} onClick={addText}>
              Thêm
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Vị trí đã chọn">
          {value.map((p) => {
            const label = p.roomId ? `Phòng ${roomCode(p.roomId)}` : p.area
            return (
              <li
                key={p.roomId || `area:${p.area}`}
                className="inline-flex items-center gap-0.5 rounded-full border border-border/80 bg-muted/40 py-0 pr-0.5 pl-2.5 text-[13px]"
              >
                <span>{label}</span>
                <RowRemoveButton
                  label={`Bỏ vị trí ${label}`}
                  disabled={disabled}
                  onClick={() => onChange(value.filter((x) => x !== p))}
                />
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
