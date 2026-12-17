'use client'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

/** Danh sách phòng để tích, có nút chọn hết. Dùng khi tạo việc và khi ghi đã làm. */
export function RoomChecklist({
  label,
  hint,
  rooms,
  value,
  onChange,
}: {
  label: string
  hint?: string
  rooms: { id: string; code: string }[]
  value: string[]
  onChange: (ids: string[]) => void
}) {
  const checked = rooms.filter((r) => value.includes(r.id)).length
  const all = rooms.length > 0 && checked === rooms.length
  return (
    <fieldset className="space-y-1.5">
      <legend className="sr-only">{label}</legend>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium" aria-hidden>
          {label}{' '}
          <span className="font-normal text-muted-foreground tabular-nums">
            {checked}/{rooms.length}
          </span>
        </span>
        <Button type="button" variant="ghost" size="xs" onClick={() => onChange(all ? [] : rooms.map((r) => r.id))}>
          {all ? 'Bỏ chọn' : 'Chọn tất cả'}
        </Button>
      </div>
      <div className="grid max-h-44 grid-cols-3 gap-x-2 overflow-y-auto rounded-lg border border-border/70 p-2 sm:grid-cols-4">
        {rooms.map((r) => (
          <label key={r.id} className="flex h-8 cursor-pointer items-center gap-2 text-sm tabular-nums">
            <Checkbox
              aria-label={`Phòng ${r.code}`}
              checked={value.includes(r.id)}
              onCheckedChange={(on) => onChange(on ? [...value, r.id] : value.filter((id) => id !== r.id))}
            />
            {r.code}
          </label>
        ))}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </fieldset>
  )
}
