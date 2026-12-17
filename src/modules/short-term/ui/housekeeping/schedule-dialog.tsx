'use client'

import { useState } from 'react'
import { XIcon as Close, PlusIcon as Plus } from '@phosphor-icons/react/ssr'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useConfirm } from '@/components/use-confirm'
import { Msg, useRun } from '@/components/use-run'
import { formatDateVN, todayVN } from '@/domain/dates'
import {
  addHousekeepingScheduleDatesAction,
  createHousekeepingScheduleAction,
  removeHousekeepingScheduleAction,
} from '../../actions'
import {
  HOUSEKEEPING_SCHEDULE_KIND_LABELS,
  HOUSEKEEPING_SCHEDULE_KINDS,
  WEEKDAY_SHORT_LABELS,
  type HousekeepingScheduleKind,
} from '../../domain/constants'
import { weeklyLabel } from '../../domain/recurring-cleaning'
import type { HousekeepingScheduleItem } from '../../index'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  schedules: HousekeepingScheduleItem[]
  facilities: { id: string; name: string }[]
  rooms: { id: string; facilityId: string; code: string }[]
  assignees: { id: string; fullName: string }[]
  /** Cơ sở có quyền Xoá Dọn phòng. */
  deleteFacilityIds: string[]
  defaultFacilityId?: string
}

export function ScheduleDialog(props: Props) {
  const [creating, setCreating] = useState(false)
  // Danh sách lúc bấm Đặt lịch: còn trùng nghĩa là trang chưa tải lại xong.
  const [staleList, setStaleList] = useState<HousekeepingScheduleItem[] | null>(null)
  return (
    <FormDialog
      title={creating ? 'Thêm lịch định kỳ' : 'Lịch định kỳ'}
      open={props.open}
      onOpenChange={props.onOpenChange}
    >
      {creating ? (
        <NewSchedule
          {...props}
          onCancel={() => setCreating(false)}
          onCreated={(before) => {
            setStaleList(before)
            setCreating(false)
          }}
        />
      ) : (
        <ScheduleList {...props} refreshing={staleList === props.schedules} onAdd={() => setCreating(true)} />
      )}
    </FormDialog>
  )
}

function ScheduleList({
  schedules,
  deleteFacilityIds,
  refreshing,
  onAdd,
}: Props & { refreshing: boolean; onAdd: () => void }) {
  const { pending, error, run } = useRun()
  const { ask, dialog } = useConfirm()
  const [addingTo, setAddingTo] = useState<string | null>(null)
  const [date, setDate] = useState('')

  function remove(item: HousekeepingScheduleItem) {
    ask({
      title: `Gỡ lịch định kỳ phòng ${item.roomCode}?`,
      description: 'Các buổi chưa dọn từ hôm nay trở đi sẽ bị xoá. Buổi đã dọn vẫn giữ.',
      confirmLabel: 'Gỡ lịch',
      onConfirm: () => run(() => removeHousekeepingScheduleAction({ scheduleId: item.id })),
    })
  }

  function addDate(scheduleId: string) {
    run(async () => {
      const res = await addHousekeepingScheduleDatesAction({ scheduleId, dates: [date] })
      if (res.ok) {
        setAddingTo(null)
        setDate('')
      }
      return res
    })
  }

  return (
    <div className="space-y-3">
      {refreshing && (
        <p role="status" className="text-sm text-muted-foreground">
          Đang cập nhật danh sách…
        </p>
      )}
      {!refreshing && schedules.length === 0 && (
        <p className="text-sm text-muted-foreground">Chưa có lịch định kỳ nào.</p>
      )}
      {schedules.map((item) => (
        <div key={item.id} className="space-y-2 rounded-xl border border-border/70 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 text-sm">
              <p className="font-semibold">
                {item.facilityName} · P.{item.roomCode}
              </p>
              <p className="text-muted-foreground">
                {item.kind === 'weekly'
                  ? weeklyLabel(item.weekdays)
                  : item.upcomingDates.map(formatDateVN).join(', ') || 'Chưa có ngày sắp tới'}
              </p>
              {(item.assignedName || item.note) && (
                <p className="text-xs break-words text-muted-foreground">
                  {[item.assignedName, item.note].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
            <div className="flex gap-2">
              {item.kind === 'dates' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDate('')
                    setAddingTo(addingTo === item.id ? null : item.id)
                  }}
                >
                  Thêm ngày
                </Button>
              )}
              {deleteFacilityIds.includes(item.facilityId) && (
                <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => remove(item)}>
                  Gỡ lịch
                </Button>
              )}
            </div>
          </div>
          {addingTo === item.id && (
            <div className="flex items-end gap-2">
              <DateField
                id={`schedule-add-${item.id}`}
                label="Ngày dọn thêm"
                value={date}
                onValueChange={setDate}
                className="flex-1"
              />
              <Button type="button" disabled={pending || !date} onClick={() => addDate(item.id)}>
                Lưu ngày
              </Button>
            </div>
          )}
        </div>
      ))}
      <Msg error={error} ok={null} />
      <Button type="button" disabled={refreshing} onClick={onAdd}>
        <Plus className="mr-1.5 size-4" /> Thêm lịch
      </Button>
      {dialog}
    </div>
  )
}

function NewSchedule({
  schedules,
  facilities,
  rooms,
  assignees,
  defaultFacilityId,
  onCancel,
  onCreated,
}: Props & { onCancel: () => void; onCreated: (before: HousekeepingScheduleItem[]) => void }) {
  const { pending, error, run } = useRun()
  // Mỗi phòng chỉ một lịch: phòng đã có lịch thì không chọn được.
  const taken = new Set(schedules.map((s) => s.roomId))
  const firstFreeRoomId = (facility: string) =>
    rooms.find((r) => r.facilityId === facility && !taken.has(r.id))?.id ?? ''
  const initialFacilityId = defaultFacilityId ?? facilities[0]?.id ?? ''
  const [facilityId, setFacilityId] = useState(initialFacilityId)
  const [roomId, setRoomId] = useState(() => firstFreeRoomId(initialFacilityId))
  const [kind, setKind] = useState<HousekeepingScheduleKind>('weekly')
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [startDate, setStartDate] = useState(todayVN())
  const [dates, setDates] = useState<string[]>([])
  const [assignedTo, setAssignedTo] = useState('none')
  const [note, setNote] = useState('')

  const facRooms = rooms.filter((r) => r.facilityId === facilityId)
  const assigneeItems = [
    { value: 'none', label: 'Không giao' },
    ...assignees.map((a) => ({ value: a.id, label: a.fullName })),
  ]

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const before = schedules
    run(async () => {
      const res = await createHousekeepingScheduleAction({
        facilityId,
        roomId,
        assignedTo: assignedTo === 'none' ? null : assignedTo,
        note,
        ...(kind === 'weekly' ? { kind, weekdays, startDate } : { kind, dates }),
      })
      if (res.ok) onCreated(before)
      return res
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Cơ sở</Label>
          <Select
            value={facilityId}
            items={facilities.map((f) => ({ value: f.id, label: f.name }))}
            onValueChange={(v) => {
              if (!v) return
              setFacilityId(v)
              setRoomId(firstFreeRoomId(v))
            }}
          >
            <SelectTrigger className="h-9 w-full">
              <SelectValue placeholder="Chọn cơ sở" />
            </SelectTrigger>
            <SelectContent>
              {facilities.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Phòng</Label>
          <Select
            value={roomId}
            items={facRooms.map((r) => ({ value: r.id, label: `Phòng ${r.code}` }))}
            onValueChange={(v) => v && setRoomId(v)}
          >
            <SelectTrigger className="h-9 w-full">
              <SelectValue placeholder="Chọn phòng" />
            </SelectTrigger>
            <SelectContent>
              {facRooms.map((r) => (
                <SelectItem key={r.id} value={r.id} disabled={taken.has(r.id)}>
                  Phòng {r.code}
                  {taken.has(r.id) && ' (đã có lịch)'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {!pending && facRooms.length > 0 && facRooms.every((r) => taken.has(r.id)) && (
        <p className="text-sm text-muted-foreground">Các phòng của cơ sở này đều đã có lịch.</p>
      )}

      <div className="space-y-1.5">
        <Label>Kiểu lịch</Label>
        <div className="flex gap-2">
          {HOUSEKEEPING_SCHEDULE_KINDS.map((k) => (
            <Button
              key={k}
              type="button"
              variant={kind === k ? 'default' : 'outline'}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {HOUSEKEEPING_SCHEDULE_KIND_LABELS[k]}
            </Button>
          ))}
        </div>
      </div>

      {kind === 'weekly' ? (
        <>
          <div className="space-y-1.5">
            <Label>Dọn vào thứ</Label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_SHORT_LABELS.map((label, i) => {
                const day = i + 1
                const on = weekdays.includes(day)
                return (
                  <Button
                    key={label}
                    type="button"
                    size="sm"
                    variant={on ? 'default' : 'outline'}
                    aria-pressed={on}
                    className="w-11"
                    onClick={() => setWeekdays(on ? weekdays.filter((d) => d !== day) : [...weekdays, day])}
                  >
                    {label}
                  </Button>
                )
              })}
            </div>
          </div>
          <DateField id="schedule-start" label="Bắt đầu từ" value={startDate} onValueChange={setStartDate} />
        </>
      ) : (
        <div className="space-y-2">
          <DateField
            id="schedule-dates"
            label="Thêm ngày"
            value=""
            placeholder="Chọn ngày để thêm"
            onValueChange={(d) => setDates((list) => (list.includes(d) ? list : [...list, d].sort()))}
          />
          <div className="flex flex-wrap gap-1.5">
            {dates.map((d) => (
              <Button
                key={d}
                type="button"
                size="sm"
                variant="outline"
                aria-label={`Bỏ ngày ${formatDateVN(d)}`}
                onClick={() => setDates((list) => list.filter((x) => x !== d))}
              >
                {formatDateVN(d)} <Close className="ml-1 size-3" />
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Người dọn (tuỳ chọn)</Label>
        <Select value={assignedTo} items={assigneeItems} onValueChange={(v) => setAssignedTo(v ?? 'none')}>
          <SelectTrigger className="h-9 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {assigneeItems.map((a) => (
              <SelectItem key={a.value} value={a.value}>
                {a.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label>Ghi chú</Label>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
      </div>

      <Msg error={error} ok={null} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Quay lại
        </Button>
        <Button type="submit" disabled={pending || !roomId}>
          {pending ? 'Đang lưu…' : 'Đặt lịch'}
        </Button>
      </div>
    </form>
  )
}
