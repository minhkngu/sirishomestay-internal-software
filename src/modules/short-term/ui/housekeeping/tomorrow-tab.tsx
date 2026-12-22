'use client'

import { useTableFilter } from '@/components/list/table-filter'
import { RowEditButton } from '@/components/row-actions'
import { useState } from 'react'
import {
  WarningIcon as AlertTriangle,
  CalendarCheckIcon as CalendarCheck2,
  CheckCircleIcon as CheckCircle2,
  ClockIcon as Clock,
  XCircleIcon as XCircle,
} from '@phosphor-icons/react/ssr'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import { updateHousekeepingTaskAction } from '../../actions'
import { HOUSEKEEPING_STATUS_LABELS, type HousekeepingStatus } from '../../domain/constants'
import type { HousekeepingTaskItem } from '../../index'
import { VisitTags } from './visit-tags'

const STATUS_BADGE_STYLE: Record<HousekeepingStatus, string> = {
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  done: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  declined: 'border-slate-200 bg-slate-100 text-slate-600',
}

export function TomorrowTab({
  date,
  items,
  canClean,
}: {
  date: string
  items: HousekeepingTaskItem[]
  canClean: boolean
}) {
  const { error, run } = useRun()

  const { filtered, controls, active } = useTableFilter(items, [
    { id: 'facility', label: 'Cơ sở', value: (row) => row.facilityCode },
    { id: 'room', label: 'Phòng', value: (row) => row.roomCode },
    { id: 'guest', label: 'Khách', value: (row) => row.guestName },
    { id: 'status', label: 'Trạng thái', value: (row) => HOUSEKEEPING_STATUS_LABELS[row.status] },
    { id: 'note', label: 'Ghi chú', value: (row) => row.note },
  ])
  const pendingCount = filtered.filter((i) => i.status === 'pending').length
  const doneCount = filtered.filter((i) => i.status === 'done').length
  const declinedCount = filtered.filter((i) => i.status === 'declined').length

  function saveNote(item: HousekeepingTaskItem, next: string) {
    if (next === (item.note ?? '')) return
    run(() => updateHousekeepingTaskAction({ taskId: item.id, note: next }))
  }

  function toggleDeclined(item: HousekeepingTaskItem, checked: boolean) {
    run(() =>
      updateHousekeepingTaskAction({
        taskId: item.id,
        status: checked ? 'declined' : 'pending',
      }),
    )
  }

  function toggleDone(item: HousekeepingTaskItem, checked: boolean) {
    run(() =>
      updateHousekeepingTaskAction({
        taskId: item.id,
        status: checked ? 'done' : 'pending',
      }),
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-xl bg-muted/60 text-foreground">
            <CalendarCheck2 className="size-4" />
          </div>
          <div>
            <p className="text-sm font-semibold">Lịch dọn ngày mai · {formatDateVN(date)}</p>
            <p className="text-xs text-muted-foreground">
              {filtered.length > 0 ? `${filtered.length} phòng trong lịch dọn` : 'Không có phòng cần dọn'}
            </p>
          </div>
        </div>

        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-800">
              <Clock className="size-3.5" />
              Chờ dọn: {pendingCount}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">
              <CheckCircle2 className="size-3.5" />
              Đã dọn: {doneCount}
            </span>
            {declinedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 font-medium text-slate-600">
                <XCircle className="size-3.5" />
                Không dọn: {declinedCount}
              </span>
            )}
          </div>
        )}
      </div>

      {controls}
      <Msg error={error} ok={null} />

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-border/70 bg-card px-6 py-12 text-center">
          <CalendarCheck2 className="mb-2 size-8 text-muted-foreground/50" />
          <p className="text-sm font-medium text-foreground">
            {active ? 'Không có kết quả phù hợp bộ lọc' : 'Ngày mai chưa có phòng nào cần dọn'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Tạo lịch dọn tự động hoặc thêm lịch dọn thủ công ở phía trên nếu cần.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-border/70 bg-card lg:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border/70 bg-muted/30 text-left text-[13px] font-medium lowercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">toà</th>
                  <th className="px-4 py-2.5 font-medium">phòng</th>
                  <th className="px-4 py-2.5 font-medium">khách</th>
                  <th className="px-4 py-2.5 font-medium">liên hệ</th>
                  <th className="px-4 py-2.5 font-medium">trạng thái</th>
                  <th className="px-4 py-2.5 font-medium">ghi chú</th>
                  {canClean && <th className="px-4 py-2.5 text-right font-medium">thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    className={cn(
                      'transition-colors hover:bg-muted/20',
                      item.status === 'declined' && 'bg-muted/10 text-muted-foreground',
                    )}
                  >
                    <td className="px-4 py-3 align-middle">
                      <Badge variant="outline" className="rounded-md font-medium">
                        {item.facilityCode}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">P.{item.roomCode}</span>
                        <VisitTags task={item} />
                        {item.staleRoomChangeWarning && (
                          <span
                            title={`Khách đã đổi sang P.${item.staleRoomChangeWarning.newRoomCode}`}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-rose-200 bg-rose-50 h-5.5 px-2 text-xs leading-none font-medium text-rose-700"
                          >
                            <AlertTriangle className="size-3" />
                            Đổi sang P.{item.staleRoomChangeWarning.newRoomCode}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-middle">
                      {item.guestName ? (
                        <span className="font-medium text-foreground">{item.guestName}</span>
                      ) : (
                        <span className="text-xs text-muted-foreground">Không gắn khách</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-middle tabular-nums text-muted-foreground">
                      {item.contactHandle || '—'}
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <Badge
                        variant="outline"
                        className={cn('rounded-md font-medium', STATUS_BADGE_STYLE[item.status])}
                      >
                        {HOUSEKEEPING_STATUS_LABELS[item.status]}
                      </Badge>
                    </td>
                    <td className="w-[34%] px-4 py-3 align-middle">
                      <NoteCell item={item} canEdit={canClean} onSave={(next) => saveNote(item, next)} />
                    </td>
                    {canClean && (
                      <td className="px-4 py-3 align-middle">
                        <div className="flex items-center justify-end gap-4">
                          <Label className="flex cursor-pointer items-center gap-1.5 text-xs font-normal whitespace-nowrap">
                            <Checkbox
                              checked={item.status === 'declined'}
                              onCheckedChange={(v) => toggleDeclined(item, Boolean(v))}
                            />
                            Không dọn
                          </Label>
                          <Label className="flex cursor-pointer items-center gap-1.5 text-xs font-normal whitespace-nowrap">
                            <Checkbox
                              checked={item.status === 'done'}
                              onCheckedChange={(v) => toggleDone(item, Boolean(v))}
                            />
                            Đã dọn
                          </Label>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card lg:hidden">
            {filtered.map((item) => (
              <div key={item.id} className={cn('space-y-2.5 p-3.5', item.status === 'declined' && 'bg-muted/10')}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="rounded-md font-medium">
                        {item.facilityCode}
                      </Badge>
                      <span className="text-sm font-semibold">P.{item.roomCode}</span>
                      <VisitTags task={item} />
                      {item.staleRoomChangeWarning && (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-rose-200 bg-rose-50 h-5.5 px-2 text-xs leading-none font-medium text-rose-700">
                          <AlertTriangle className="size-3" />
                          Đổi P.{item.staleRoomChangeWarning.newRoomCode}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {item.guestName ? (
                        <>
                          {item.guestName}
                          {item.contactHandle ? ` · ${item.contactHandle}` : ''}
                        </>
                      ) : (
                        'Không gắn khách'
                      )}
                    </p>
                  </div>
                  <Badge variant="outline" className={cn('shrink-0 rounded-md', STATUS_BADGE_STYLE[item.status])}>
                    {HOUSEKEEPING_STATUS_LABELS[item.status]}
                  </Badge>
                </div>

                <NoteCell item={item} canEdit={canClean} onSave={(next) => saveNote(item, next)} />

                {canClean && (
                  <div className="flex flex-wrap items-center gap-4 pt-0.5">
                    <Label className="flex cursor-pointer items-center gap-1.5 text-xs font-normal">
                      <Checkbox
                        checked={item.status === 'declined'}
                        onCheckedChange={(v) => toggleDeclined(item, Boolean(v))}
                      />
                      Khách báo không dọn
                    </Label>
                    <Label className="flex cursor-pointer items-center gap-1.5 text-xs font-normal">
                      <Checkbox
                        checked={item.status === 'done'}
                        onCheckedChange={(v) => toggleDone(item, Boolean(v))}
                      />
                      Đã dọn
                    </Label>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** Ghi chú chỉ xem; bấm Sửa mới nhập được, lưu bằng nút Lưu (không tự lưu khi rời ô) để nhân viên không sửa nhầm. */
function NoteCell({
  item,
  canEdit,
  onSave,
}: {
  item: HousekeepingTaskItem
  canEdit: boolean
  onSave: (next: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  if (!editing) {
    return (
      <div className="flex items-start justify-between gap-2">
        <span className={cn('min-w-0 text-sm break-words', !item.note && 'text-muted-foreground')}>
          {item.note || 'Chưa có ghi chú'}
        </span>
        {canEdit && (
          <RowEditButton
            label={`Sửa ghi chú phòng ${item.roomCode}`}
            tooltip="Sửa ghi chú"
            onClick={() => {
              setDraft(item.note ?? '')
              setEditing(true)
            }}
          />
        )}
      </div>
    )
  }
  return (
    <div className="flex items-center gap-1.5">
      <Input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setEditing(false)
        }}
        placeholder="Ghi chú dọn phòng…"
        className="h-8 text-sm"
      />
      <Button
        type="button"
        size="xs"
        onClick={() => {
          onSave(draft.trim())
          setEditing(false)
        }}
      >
        Lưu
      </Button>
      <Button type="button" size="xs" variant="ghost" onClick={() => setEditing(false)}>
        Huỷ
      </Button>
    </div>
  )
}
