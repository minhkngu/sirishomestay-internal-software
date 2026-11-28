'use client'

import { useMemo, useState } from 'react'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { todayVN } from '@/domain/dates'
import { createManualHousekeepingTaskAction } from '../../actions'
import type { ActiveStayForHousekeeping } from '../../index'

export function ManualTaskDialog({
  open,
  onOpenChange,
  facilities,
  rooms,
  activeStays,
  assignees,
  defaultDate,
  defaultFacilityId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  facilities: { id: string; name: string }[]
  rooms: { id: string; facilityId: string; code: string }[]
  activeStays: ActiveStayForHousekeeping[]
  assignees: { id: string; fullName: string }[]
  defaultDate?: string
  defaultFacilityId?: string
}) {
  const { pending, error, run } = useRun()
  const initialFacilityId = defaultFacilityId ?? facilities[0]?.id ?? ''
  const [stayId, setStayId] = useState('none')
  const [facilityId, setFacilityId] = useState(initialFacilityId)
  const facRooms = useMemo(() => rooms.filter((r) => r.facilityId === facilityId), [rooms, facilityId])
  const [roomId, setRoomId] = useState(() => rooms.find((r) => r.facilityId === initialFacilityId)?.id ?? '')
  const [scheduledDate, setScheduledDate] = useState(defaultDate ?? todayVN())
  const [assignedTo, setAssignedTo] = useState('unassigned')
  const [note, setNote] = useState('')

  const stayLabel = (s: ActiveStayForHousekeeping) => `${s.guestName}${s.guestContact ? ` · ${s.guestContact}` : ''}`

  function handleFacility(fid: string) {
    setFacilityId(fid)
    const first = rooms.find((r) => r.facilityId === fid)
    setRoomId(first?.id ?? '')
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    run(async () => {
      const res = await createManualHousekeepingTaskAction({
        facilityId,
        roomId,
        stayId: stayId === 'none' ? null : stayId,
        scheduledDate,
        assignedTo: assignedTo === 'unassigned' ? null : assignedTo,
        note,
      })
      if (res.ok) {
        setNote('')
        onOpenChange(false)
      }
      return res
    })
  }

  return (
    <FormDialog title="Thêm lượt dọn thủ công" open={open} onOpenChange={onOpenChange} size="sm">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label>Cơ sở</Label>
          <Select
            value={facilityId}
            items={facilities.map((f) => ({ value: f.id, label: f.name }))}
            onValueChange={(v) => v && handleFacility(v)}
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
                <SelectItem key={r.id} value={r.id}>
                  Phòng {r.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <DateField id="manual-hk-date" label="Ngày dọn" value={scheduledDate} onValueChange={setScheduledDate} />

        <div className="space-y-1.5">
          <Label>Gắn khách ngắn hạn (tuỳ chọn)</Label>
          <Select
            value={stayId}
            items={[
              { value: 'none', label: 'Không gắn khách' },
              ...activeStays.map((s) => ({ value: s.id, label: stayLabel(s) })),
            ]}
            onValueChange={(v) => setStayId(v ?? 'none')}
          >
            <SelectTrigger className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Không gắn khách</SelectItem>
              {activeStays.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {stayLabel(s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>Nhân viên phụ trách</Label>
          <Select
            value={assignedTo}
            items={[
              { value: 'unassigned', label: 'Chưa phân công' },
              ...assignees.map((u) => ({ value: u.id, label: u.fullName })),
            ]}
            onValueChange={(v) => setAssignedTo(v ?? 'unassigned')}
          >
            <SelectTrigger className="h-9 w-full">
              <SelectValue placeholder="Chưa phân công" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unassigned">Chưa phân công</SelectItem>
              {assignees.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.fullName}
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
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Huỷ
          </Button>
          <Button type="submit" disabled={pending || !facilityId || !roomId}>
            {pending ? 'Đang lưu…' : 'Thêm lượt dọn'}
          </Button>
        </div>
      </form>
    </FormDialog>
  )
}
