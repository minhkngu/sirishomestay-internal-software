'use client'

import { cn } from '@/lib/utils'
import { KanbanIcon, ListIcon } from '@phosphor-icons/react/ssr'
import { toolbarSelect } from '@/components/list/toolbar-style'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Input } from '@/components/ui/input'
import { FacilityFilter } from '@/components/list/facility-filter'
import { RoomFilter, type RoomFilterRoom } from '@/components/list/room-filter'
import { useTableFilter } from '@/components/list/table-filter'
import { ParamChips } from '@/components/list/param-chips'
import {
  matchesPlace,
  setListParams,
  useFacilitySelection,
  useListParam,
  useRoomSelection,
} from '@/components/list/use-list-params'
import { OptionSelect } from '@/components/option-select'
import { IncidentBoard, type BoardItem } from './incident-board'
import { IncidentDialog } from './incident-dialog'
import { deleteIncidentAction } from '../../server/incidents/actions'
import { IncidentRows } from './incident-rows'

export type IncidentItem = BoardItem & { assigneeIds: string[] }

export function IncidentList({
  items,
  facilities,
  rooms,
  userId,
  deletableIds = [],
  editableIds = [],
}: {
  items: IncidentItem[]
  facilities: { id: string; name: string }[]
  rooms: RoomFilterRoom[]
  userId: string
  /** Sự cố người dùng được xoá (admin hoặc người báo, chưa tính phí cho khách). */
  deletableIds?: string[]
  editableIds?: string[]
}) {
  const router = useRouter()
  const [deleting, setDeleting] = useState<{ id: string; title: string } | null>(null)
  const mine = useListParam('mine') === '1'
  const allowed = useMemo(() => facilities.map((f) => f.id), [facilities])
  const selected = useFacilitySelection(allowed)
  const roomIds = useMemo(() => rooms.map((r) => r.id), [rooms])
  const selectedRooms = useRoomSelection(roomIds)
  const prio = useListParam('prio') ?? ''
  const status = useListParam('status') ?? ''
  const scope = useListParam('scope') ?? ''
  const asRows = useListParam('view') === 'list'
  const [open, setOpen] = useState<{ id: string; edit: boolean; title?: string } | null>(null)
  const [q, setQ] = useState('')
  const text = q
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim()
  const scoped = useMemo(
    () =>
      items.filter(
        (i) =>
          (!mine || i.assigneeIds.includes(userId)) &&
          matchesPlace(selected, selectedRooms, { facilityId: i.facilityId, roomId: i.roomId ?? null }) &&
          (!prio || i.priority === prio) &&
          (!status || i.status === status) &&
          (!scope || (scope === 'asset' ? !!i.assetLabel : !i.assetLabel)) &&
          (!text ||
            `${i.title} ${i.place} ${i.assetLabel ?? ''}`
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/đ/gi, 'd')
              .toLowerCase()
              .includes(text)),
      ),
    [items, mine, userId, selected, selectedRooms, prio, status, scope, text],
  )
  const { filtered: shown, controls } = useTableFilter(scoped, [
    { id: 'title', label: 'Sự cố', value: (item) => item.title },
    { id: 'place', label: 'Vị trí', value: (item) => item.place },
    { id: 'asset', label: 'Tài sản', value: (item) => item.assetLabel },
  ])
  const stats = useMemo(() => {
    let newCount = 0
    let inProgressCount = 0
    let doneCount = 0
    for (const i of shown) {
      if (i.status === 'new') newCount++
      else if (i.status === 'in_progress') inProgressCount++
      else if (i.status === 'done') doneCount++
    }
    return [
      { label: 'Tổng sự cố', value: shown.length, tone: 'text-foreground' },
      { label: 'Mới tiếp nhận', value: newCount, tone: newCount > 0 ? 'text-amber-700' : 'text-foreground' },
      { label: 'Đang xử lý', value: inProgressCount, tone: 'text-foreground' },
      { label: 'Hoàn tất', value: doneCount, tone: 'text-primary' },
    ]
  }, [shown])

  return (
    <div className="space-y-4">
      <div
        data-stats
        className={cn(
          'grid grid-cols-2 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-card md:grid-cols-4 md:divide-x md:divide-y-0',
          // Điện thoại, dạng bảng: số việc đã nằm trên ba nút trạng thái.
          !asRows && 'max-md:hidden!',
        )}
      >
        {stats.map((s) => (
          <div key={s.label} className="px-5 py-3.5">
            <div className="text-[13px] font-medium text-muted-foreground">{s.label}</div>
            <div className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${s.tone}`}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 max-md:flex-nowrap">
        <ParamChips
          param="mine"
          defaultValue=""
          items={[
            { value: '', label: 'Tất cả' },
            { value: '1', label: 'Việc của tôi' },
          ]}
        />
        <ParamChips
          param="view"
          defaultValue=""
          items={[
            { value: '', label: 'Dạng bảng', icon: <KanbanIcon className="size-4" /> },
            { value: 'list', label: 'Dạng dòng', icon: <ListIcon className="size-4" /> },
          ]}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Tìm sự cố"
          placeholder="Tìm tiêu đề, phòng, tài sản…"
          className="order-first w-full sm:order-none sm:w-64"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div data-filters className="contents">
          <FacilityFilter rooms={rooms} facilities={facilities} />
          <RoomFilter rooms={rooms} facilities={facilities} />
          <OptionSelect
            ariaLabel="Lọc theo trạng thái"
            // Điện thoại, dạng bảng đã có ba nút trạng thái; chỉ giữ ô này khi đang lọc để còn bỏ được.
            className={cn(toolbarSelect, !asRows && !status && 'max-md:hidden')}
            value={status}
            onValueChange={(v) => setListParams({ status: v || null })}
            options={[
              { value: '', label: 'Mọi trạng thái' },
              { value: 'new', label: 'Mới' },
              { value: 'in_progress', label: 'Đang xử lý' },
              { value: 'done', label: 'Xong' },
            ]}
          />
          <OptionSelect
            ariaLabel="Lọc theo mức độ"
            className={toolbarSelect}
            value={prio}
            onValueChange={(v) => setListParams({ prio: v || null })}
            options={[
              { value: '', label: 'Mọi mức độ' },
              { value: 'high', label: 'Mức độ cao' },
              { value: 'normal', label: 'Bình thường' },
              { value: 'low', label: 'Mức độ thấp' },
            ]}
          />
          <OptionSelect
            ariaLabel="Lọc theo phạm vi"
            className={toolbarSelect}
            value={scope}
            onValueChange={(v) => setListParams({ scope: v || null })}
            options={[
              { value: '', label: 'Mọi phạm vi' },
              { value: 'place', label: 'Phòng / Toà nhà' },
              { value: 'asset', label: 'Liên quan tài sản' },
            ]}
          />
          {controls}
        </div>
      </div>
      {asRows ? (
        <IncidentRows
          items={shown}
          onOpen={(id, edit = false, title) => setOpen({ id, edit, title })}
          editableIds={editableIds}
          deletableIds={deletableIds}
          onDelete={(id, title) => setDeleting({ id, title })}
        />
      ) : (
        <IncidentBoard
          items={shown}
          onOpen={(id, edit = false, title) => setOpen({ id, edit, title })}
          editableIds={editableIds}
          deletableIds={deletableIds}
          onDelete={(id, title) => setDeleting({ id, title })}
        />
      )}
      {open && (
        <IncidentDialog
          key={`${open.id}-${open.edit}`}
          id={open.id}
          startEditing={open.edit}
          titleHint={open.title}
          onClose={() => setOpen(null)}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Xoá sự cố "${deleting?.title ?? ''}"?`}
        description="Sự cố bị xoá cùng liên kết thợ, nhà cung cấp. Sự cố đã tính phí cho khách thì không xoá được."
        confirmLabel="Xoá"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const r = await deleteIncidentAction(deleting.id)
          if (!r.ok) return void toast.error(r.error)
          toast.success('Đã xoá sự cố')
          setDeleting(null)
          router.refresh()
        }}
      />
    </div>
  )
}
