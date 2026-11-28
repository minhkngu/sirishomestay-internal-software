'use client'

import { useMemo, useState } from 'react'
import { DateField } from '@/components/date-field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Msg, useRun } from '@/components/use-run'
import { addDays, formatDateVN, todayVN } from '@/domain/dates'
import { generateAutoHousekeepingTasksAction } from '../../actions'
import { generateExtensionCleaningDates, generateInitialCleaningDates } from '../../domain/housekeeping-schedule'
import type { ActiveStayForHousekeeping } from '../../index'

export function AutoScheduleDialog({
  open,
  onOpenChange,
  facilities,
  rooms,
  activeStays,
  assignees,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  facilities: { id: string; name: string }[]
  rooms: { id: string; facilityId: string; code: string }[]
  activeStays: ActiveStayForHousekeeping[]
  assignees: { id: string; fullName: string }[]
}) {
  const { pending, error, run } = useRun()
  const today = todayVN()

  const [stayId, setStayId] = useState('manual')
  const [facilityId, setFacilityId] = useState(facilities[0]?.id ?? '')
  const facRooms = useMemo(() => rooms.filter((r) => r.facilityId === facilityId), [rooms, facilityId])
  const [roomId, setRoomId] = useState(facRooms[0]?.id ?? '')
  const [checkInDate, setCheckInDate] = useState(today)
  const [checkOutDate, setCheckOutDate] = useState(addDays(today, 9))
  const [assignedTo, setAssignedTo] = useState('unassigned')
  const [note, setNote] = useState('')

  const selectedStay = useMemo(
    () => (stayId !== 'manual' ? (activeStays.find((s) => s.id === stayId) ?? null) : null),
    [activeStays, stayId],
  )

  const previewDates = useMemo(() => {
    if (selectedStay) {
      return selectedStay.existingCleaningDates.length > 0
        ? generateExtensionCleaningDates(
            selectedStay.existingCleaningDates,
            selectedStay.checkInDate,
            selectedStay.checkOutDate,
          )
        : generateInitialCleaningDates(selectedStay.checkInDate, selectedStay.checkOutDate)
    }
    if (!checkInDate || !checkOutDate || checkOutDate <= checkInDate) return []
    return generateInitialCleaningDates(checkInDate, checkOutDate)
  }, [selectedStay, checkInDate, checkOutDate])

  function handleSelectStay(nextStayId: string) {
    setStayId(nextStayId)
    const st = activeStays.find((s) => s.id === nextStayId)
    if (st) {
      setFacilityId(st.facilityId)
      setRoomId(st.roomId)
      setCheckInDate(st.checkInDate)
      setCheckOutDate(st.checkOutDate)
    }
  }

  function handleFacilityChange(fid: string) {
    setStayId('manual')
    setFacilityId(fid)
    const first = rooms.find((r) => r.facilityId === fid)
    setRoomId(first?.id ?? '')
  }

  const stayLabel = (s: ActiveStayForHousekeeping) =>
    `Phòng ${s.roomCode} · ${s.facilityName} · ${s.guestName} (${formatDateVN(s.checkInDate)} → ${formatDateVN(s.checkOutDate)})`

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    run(async () => {
      const res = await generateAutoHousekeepingTasksAction({
        stayId: selectedStay ? selectedStay.id : null,
        facilityId,
        roomId,
        checkInDate,
        checkOutDate,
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
    <FormDialog title="Tạo lịch dọn tự động (4 ngày)" open={open} onOpenChange={onOpenChange} size="md">
      <form onSubmit={onSubmit} className="space-y-4">
        {activeStays.length > 0 && (
          <div className="space-y-1.5">
            <Label>Chọn nhanh từ khách ngắn hạn (tuỳ chọn)</Label>
            <Select
              value={stayId}
              items={[
                { value: 'manual', label: 'Tự chọn phòng & ngày' },
                ...activeStays.map((s) => ({ value: s.id, label: stayLabel(s) })),
              ]}
              onValueChange={(v) => v && handleSelectStay(v)}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">Tự chọn phòng & ngày</SelectItem>
                {activeStays.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {stayLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Cơ sở</Label>
            <Select
              value={facilityId}
              items={facilities.map((f) => ({ value: f.id, label: f.name }))}
              onValueChange={(v) => v && handleFacilityChange(v)}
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
              onValueChange={(v) => {
                if (!v) return
                setStayId('manual')
                setRoomId(v)
              }}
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

          <DateField
            id="auto-checkin"
            label="Ngày nhận phòng / bắt đầu"
            value={checkInDate}
            onValueChange={(v) => {
              setStayId('manual')
              setCheckInDate(v)
            }}
          />
          <DateField
            id="auto-checkout"
            label="Ngày trả phòng / kết thúc"
            value={checkOutDate}
            onValueChange={(v) => {
              setStayId('manual')
              setCheckOutDate(v)
            }}
          />
        </div>

        <div className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
          {previewDates.length > 0 ? (
            <span>
              Sẽ tạo {previewDates.length} lượt dọn (chu kỳ 4 ngày):{' '}
              <strong className="text-foreground">{previewDates.map((d) => formatDateVN(d)).join(', ')}</strong>
            </span>
          ) : (
            <span>Không có ngày dọn mới nào cần tạo (đã đủ lịch hoặc thời gian ở ≤ 4 ngày).</span>
          )}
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
          <Label>Ghi chú chung</Label>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
        </div>

        <Msg error={error} ok={null} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button type="submit" disabled={pending || !facilityId || !roomId || previewDates.length === 0}>
            {pending ? 'Đang tạo…' : 'Tạo lịch dọn'}
          </Button>
        </div>
      </form>
    </FormDialog>
  )
}
