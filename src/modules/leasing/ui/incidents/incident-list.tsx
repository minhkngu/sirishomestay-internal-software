'use client'

import { useMemo, useState } from 'react'
import { Input } from '@/components/ui/input'
import { FacilityFilter } from '@/components/list/facility-filter'
import { ParamChips } from '@/components/list/param-chips'
import { useFacilitySelection, useListParam } from '@/components/list/use-list-params'
import { IncidentBoard, type BoardItem } from './incident-board'

export type IncidentItem = BoardItem & { facilityId: string; assigneeId: string | null }

export function IncidentList({
  items,
  facilities,
  userId,
}: {
  items: IncidentItem[]
  facilities: { id: string; name: string }[]
  userId: string
}) {
  const mine = useListParam('mine') === '1'
  const allowed = useMemo(() => facilities.map((f) => f.id), [facilities])
  const selected = useFacilitySelection(allowed)
  const prio = useListParam('prio') ?? ''
  const [q, setQ] = useState('')
  const text = q
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim()
  const shown = useMemo(
    () =>
      items.filter(
        (i) =>
          (!mine || i.assigneeId === userId) &&
          (selected.length === 0 || selected.includes(i.facilityId)) &&
          (!prio || i.priority === prio) &&
          (!text ||
            `${i.title} ${i.place} ${i.assetLabel ?? ''}`
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/đ/gi, 'd')
              .toLowerCase()
              .includes(text)),
      ),
    [items, mine, userId, selected, prio, text],
  )
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <ParamChips
          param="mine"
          defaultValue=""
          items={[
            { value: '', label: 'Tất cả' },
            { value: '1', label: 'Việc của tôi' },
          ]}
        />
        <FacilityFilter facilities={facilities} />
        <ParamChips
          param="prio"
          defaultValue=""
          items={[
            { value: '', label: 'Mọi mức độ' },
            { value: 'high', label: 'Cao' },
            { value: 'normal', label: 'Bình thường' },
            { value: 'low', label: 'Thấp' },
          ]}
        />
        <Input
          aria-label="Tìm sự cố"
          placeholder="Tìm tiêu đề, phòng, tài sản"
          className="w-full sm:w-64"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <IncidentBoard items={shown} />
    </>
  )
}
