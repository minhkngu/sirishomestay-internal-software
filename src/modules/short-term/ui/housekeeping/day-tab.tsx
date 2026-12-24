'use client'

import { useTableFilter } from '@/components/list/table-filter'
import { RowActions, RowEditButton } from '@/components/row-actions'
import { useState } from 'react'
import {
  WarningIcon as AlertTriangle,
  CalendarCheckIcon as CalendarCheck2,
  CheckIcon as Check,
  PlusIcon as Plus,
} from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Msg, useRun } from '@/components/use-run'
import { WEEKDAY_NAMES } from '@/domain/dates'
import { cn } from '@/lib/utils'
import { updateHousekeepingTaskAction } from '../../actions'
import { HOUSEKEEPING_STATUS_LABELS, type HousekeepingStatus } from '../../domain/constants'
import type { HousekeepingTaskItem } from '../../index'
import { VisitTags } from './visit-tags'

/** Biển số phòng: trắng là còn việc, xanh đặc là đã xong, xám gạch ngang là khách không cho dọn. */
const PLATE_STYLE: Record<HousekeepingStatus, string> = {
  pending: 'bg-card text-foreground',
  done: 'bg-primary text-primary-foreground',
  declined: 'bg-muted text-muted-foreground',
}

const DAY_LABELS = { today: 'Hôm nay', tomorrow: 'Ngày mai' } as const

/** "Thứ Tư, 23/12" */
function dayTitle(date: string) {
  const [, month, day] = date.split('-')
  return `${WEEKDAY_NAMES[new Date(`${date}T12:00:00Z`).getUTCDay()]}, ${day}/${month}`
}

/** Gom theo toà vì người dọn đi hết một toà rồi mới sang toà khác; trong toà giữ thứ tự lịch. */
function byFacility(items: HousekeepingTaskItem[]) {
  const groups = new Map<string, { id: string; name: string; rooms: HousekeepingTaskItem[] }>()
  for (const item of items) {
    const group = groups.get(item.facilityId) ?? { id: item.facilityId, name: item.facilityName, rooms: [] }
    group.rooms.push(item)
    groups.set(item.facilityId, group)
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

export function DayTab({
  day,
  date,
  items,
  canClean,
}: {
  day: keyof typeof DAY_LABELS
  date: string
  items: HousekeepingTaskItem[]
  canClean: boolean
}) {
  const { error, pending, run } = useRun()
  // Lưu mất vài giây: khoá hai nút của đúng phòng đang lưu để khỏi bấm lần hai thành trả lại trạng thái cũ.
  const [savingId, setSavingId] = useState('')

  const { filtered, controls, active } = useTableFilter(items, [
    { id: 'facility', label: 'Cơ sở', value: (row) => row.facilityCode },
    { id: 'room', label: 'Phòng', value: (row) => row.roomCode },
    { id: 'guest', label: 'Khách', value: (row) => row.guestName },
    { id: 'status', label: 'Trạng thái', value: (row) => HOUSEKEEPING_STATUS_LABELS[row.status] },
    { id: 'guestNote', label: 'Ghi chú khách', value: (row) => row.guestNote },
    { id: 'note', label: 'Ghi chú', value: (row) => row.note },
  ])
  const pendingCount = filtered.filter((i) => i.status === 'pending').length
  const doneCount = filtered.filter((i) => i.status === 'done').length
  const guestNoteCount = filtered.filter((i) => i.guestNote).length

  const summary = !filtered.length
    ? 'Không có phòng nào'
    : pendingCount
      ? `Còn ${pendingCount} phòng cần dọn`
      : doneCount
        ? 'Đã dọn xong'
        : 'Không còn phòng nào cần dọn'

  function save(item: HousekeepingTaskItem, change: { status?: HousekeepingStatus; note?: string }) {
    setSavingId(item.id)
    run(() => updateHousekeepingTaskAction({ taskId: item.id, ...change }))
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{dayTitle(date)}</h2>
          <p className="text-sm text-muted-foreground">
            {summary}
            {guestNoteCount > 0 && (
              <span className="font-medium text-[var(--status-warn-fg)]">
                , {guestNoteCount} phòng có lời khách dặn
              </span>
            )}
          </p>
        </div>
        {controls}
      </div>

      <Msg error={error} ok={null} />

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-border/70 bg-card px-6 py-12 text-center">
          <CalendarCheck2 className="mb-2 size-8 text-muted-foreground/50" />
          <p className="text-sm font-medium text-foreground">
            {active ? 'Không có kết quả phù hợp bộ lọc' : `${DAY_LABELS[day]} chưa có phòng nào cần dọn`}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Tạo lịch dọn tự động hoặc thêm lịch dọn thủ công ở phía trên nếu cần.
          </p>
        </div>
      ) : (
        byFacility(filtered).map((group) => (
          <section key={group.id} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3 px-1">
              <h3 className="text-sm font-semibold">{group.name}</h3>
              <span className="text-[13px] text-muted-foreground tabular-nums">
                Đã dọn {group.rooms.filter((r) => r.status === 'done').length}/{group.rooms.length}
              </span>
            </div>
            <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
              {group.rooms.map((item) => (
                <li
                  key={item.id}
                  data-record-id={item.id}
                  className="grid grid-cols-[5.5rem_minmax(0,1fr)] lg:grid-cols-[6rem_minmax(0,1fr)_auto]"
                >
                  <div
                    className={cn(
                      'flex flex-col items-center justify-center gap-0.5 border-r border-border/70 px-1 py-3 transition-colors',
                      PLATE_STYLE[item.status],
                    )}
                  >
                    <span
                      className={cn(
                        'text-2xl leading-none font-semibold tracking-tight tabular-nums',
                        item.status === 'declined' && 'line-through',
                      )}
                    >
                      <span className="sr-only">Phòng </span>
                      {item.roomCode}
                    </span>
                    <span className="text-xs whitespace-nowrap opacity-80">
                      {HOUSEKEEPING_STATUS_LABELS[item.status]}
                    </span>
                  </div>

                  <div className="min-w-0 space-y-1.5 px-3.5 py-3">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {item.guestName && <span className="font-semibold">{item.guestName}</span>}
                      {item.contactHandle && (
                        <span className="text-sm text-muted-foreground tabular-nums">{item.contactHandle}</span>
                      )}
                      <VisitTags task={item} />
                      {item.staleRoomChangeWarning && (
                        <span
                          title={`Khách đã đổi sang P.${item.staleRoomChangeWarning.newRoomCode}`}
                          className="inline-flex h-5.5 items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 text-xs leading-none font-medium whitespace-nowrap text-[var(--status-danger-fg)]"
                        >
                          <AlertTriangle className="size-3" />
                          Đổi sang P.{item.staleRoomChangeWarning.newRoomCode}
                        </span>
                      )}
                    </div>
                    <GuestNote text={item.guestNote} />
                    <NoteCell item={item} canEdit={canClean} onSave={(note) => save(item, { note })} />
                  </div>

                  {/* Điện thoại: hai nút to một hàng dưới, dễ bấm khi đang cầm đồ dọn. */}
                  <RowActions className="col-span-2 gap-2 border-t border-border/70 px-3 py-2 lg:col-span-1 lg:border-t-0 lg:py-3">
                    {canClean && (
                      <>
                        <StatusButton
                          status="declined"
                          current={item.status}
                          saving={pending && savingId === item.id}
                          onChange={(status) => save(item, { status })}
                        />
                        <StatusButton
                          status="done"
                          current={item.status}
                          saving={pending && savingId === item.id}
                          onChange={(status) => save(item, { status })}
                        />
                      </>
                    )}
                  </RowActions>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}

/** Bấm để đặt trạng thái, bấm lại nút đang chọn để trả về "Cần dọn". */
function StatusButton({
  status,
  current,
  saving,
  onChange,
}: {
  status: 'done' | 'declined'
  current: HousekeepingStatus
  saving: boolean
  onChange: (next: HousekeepingStatus) => void
}) {
  const pressed = current === status
  return (
    <Button
      type="button"
      aria-pressed={pressed}
      disabled={saving}
      variant={pressed ? (status === 'done' ? 'default' : 'secondary') : 'outline'}
      className={cn(
        'h-11 flex-1 gap-1.5 lg:h-9 lg:w-28 lg:flex-none',
        status === 'declined' && !pressed && 'text-muted-foreground',
        status === 'done' && !pressed && 'border-primary/40 text-primary hover:text-primary',
      )}
      onClick={() => onChange(pressed ? 'pending' : status)}
    >
      {pressed && <Check weight="bold" className="size-4" />}
      {HOUSEKEEPING_STATUS_LABELS[status]}
    </Button>
  )
}

/** Lời khách dặn, tô nổi để không bị bỏ sót khi dọn hoặc nhắn khách. Sửa ở hồ sơ khách, không sửa ở đây. */
function GuestNote({ text }: { text: string }) {
  if (!text) return null
  return (
    <div className="w-fit max-w-full rounded-lg border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2.5 py-1 text-sm break-words text-[var(--status-warn-fg)]">
      <span className="font-semibold">Khách dặn:</span> {text}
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

  function open() {
    setDraft(item.note ?? '')
    setEditing(true)
  }

  if (!editing) {
    if (!item.note)
      return canEdit ? (
        <button
          type="button"
          aria-label={`Thêm ghi chú phòng ${item.roomCode}`}
          className="inline-flex min-h-8 items-center gap-1 text-[13px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          onClick={open}
        >
          <Plus className="size-3.5" /> Thêm ghi chú
        </button>
      ) : null
    return (
      <div className="flex items-center gap-1">
        <span className="min-w-0 text-sm break-words">{item.note}</span>
        {canEdit && <RowEditButton label={`Sửa ghi chú phòng ${item.roomCode}`} tooltip="Sửa ghi chú" onClick={open} />}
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
          const next = draft.trim()
          if (next !== (item.note ?? '')) onSave(next)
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
