'use client'
import { useState } from 'react'
import { OptionSelect } from '@/components/option-select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { areaValue, COMMON_AREA_SUGGESTIONS, commonAreaOptions, parseLocationValue } from '@/domain/location-areas'

const OTHER = '__other'
const isSuggestion = (area: string) => (COMMON_AREA_SUGGESTIONS as readonly string[]).includes(area)

/** Ô vị trí sự cố: vị trí khu chung của toà, gõ tay vị trí khác, hoặc một phòng. */
export function IncidentPlaceField({
  id,
  facilityId,
  areas = [],
  rooms,
  roomId,
  area,
  disabled,
  onChange,
}: {
  id: string
  facilityId: string
  /** Vị trí khu chung đã khai của toà. */
  areas?: string[]
  rooms: { id: string; code: string }[]
  roomId: string
  area: string
  disabled?: boolean
  onChange: (roomId: string, area: string) => void
}) {
  // Đang gõ tay thì giữ nguyên ô gõ, kể cả khi chữ gõ dở trùng một vị trí đã khai.
  const [typing, setTyping] = useState(false)
  const known = !typing && areas.includes(area)
  // Vị trí chi tiết: chọn gợi ý có sẵn, hoặc "Khác…" để gõ tay (cũng là trạng thái khi sự cố cũ có vị trí tự gõ).
  const [other, setOther] = useState(() => area !== '' && !areas.includes(area) && !isSuggestion(area))
  const value = roomId ? `room:${roomId}` : known ? areaValue(facilityId, area) : `common:${facilityId}`
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={id} className="text-[13px] font-medium">
          Vị trí
        </Label>
        <OptionSelect
          id={id}
          value={value}
          disabled={disabled}
          onValueChange={(next) => {
            const picked = parseLocationValue(next)
            setTyping(false)
            setOther(false)
            if (picked.kind === 'room') onChange(picked.id, '')
            else onChange('', picked.area)
          }}
          options={[
            ...commonAreaOptions(facilityId, areas),
            ...rooms.map((r) => ({ value: `room:${r.id}`, label: `Phòng ${r.code}` })),
          ]}
        />
      </div>
      {value.startsWith('common:') && (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-area`} className="text-[13px] font-medium">
            Vị trí chi tiết (tuỳ chọn)
          </Label>
          <OptionSelect
            id={`${id}-area`}
            disabled={disabled}
            value={other ? OTHER : isSuggestion(area) ? area : ''}
            onValueChange={(next) => {
              if (next === OTHER) {
                setOther(true)
                if (isSuggestion(area)) onChange('', '')
                return
              }
              setOther(false)
              setTyping(false)
              onChange('', next)
            }}
            options={[
              { value: '', label: 'Không ghi chi tiết' },
              ...COMMON_AREA_SUGGESTIONS.map((x) => ({ value: x, label: x })),
              { value: OTHER, label: 'Khác…' },
            ]}
          />
          {other && (
            <Input
              id={`${id}-area-text`}
              aria-label="Vị trí chi tiết khác"
              maxLength={200}
              placeholder="Ví dụ: Cổng sau, Khu giặt phơi"
              disabled={disabled}
              value={area}
              autoFocus={area === ''}
              onChange={(e) => {
                setTyping(true)
                onChange('', e.target.value)
              }}
            />
          )}
        </div>
      )}
    </>
  )
}
