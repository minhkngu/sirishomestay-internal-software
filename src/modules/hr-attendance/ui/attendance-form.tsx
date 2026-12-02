'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { attendanceLabel, NOTICE_OPTIONS } from '@/domain/hr-labels'
import { isoToLocalDateTime, localDateTimeToIso } from '@/domain/hr-schedule'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftView } from '@/modules/hr-schedule'
import { saveAttendanceAction } from '../actions'
import { dayVN, timeVN } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'

const local = (value: Date | string | null | undefined) => (value ? isoToLocalDateTime(value) : '')
const isLeaveKind = (kind: string) => kind === 'paid_leave' || kind === 'unpaid_leave'

/** Biểu mẫu ghi hoặc sửa một bản ghi công của một người trong một ngày. */
export function AttendanceForm({
  employee,
  day,
  shifts,
  record,
  preset,
  onDone,
}: {
  employee: EmployeeOption
  day: string
  shifts: ShiftView[]
  record?: AttendanceRecord
  preset?: { kind?: string; shiftId?: string }
  onDone: () => void
}) {
  const isHousekeeping = employee.group === 'housekeeping'
  const dayShifts = shifts.filter((s) => s.employeeId === employee.id && dayVN(s.startsAt) === day)
  const initialKind = record?.kind ?? preset?.kind ?? (isHousekeeping ? 'unpaid_leave' : 'shift')
  const initialShiftId = record ? (record.shiftId ?? '') : (preset?.shiftId ?? '')
  const initialShift = record || isLeaveKind(initialKind) ? undefined : dayShifts.find((s) => s.id === initialShiftId)

  const [kind, setKind] = useState(initialKind)
  const [shiftId, setShiftId] = useState(initialShiftId)
  const [start, setStart] = useState(local(record ? record.actualStart : initialShift?.startsAt))
  const [end, setEnd] = useState(local(record ? record.actualEnd : initialShift?.endsAt))
  const [breakStart, setBreakStart] = useState(local(record?.unpaidBreaks[0]?.start))
  const [breakEnd, setBreakEnd] = useState(local(record?.unpaidBreaks[0]?.end))
  const [paidMinutes, setPaidMinutes] = useState(record?.paidMinutes == null ? '' : String(record.paidMinutes))
  const [note, setNote] = useState(record?.note ?? '')
  const [noNotice, setNoNotice] = useState(record?.noNotice ?? false)
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const router = useRouter()
  const isLeave = isLeaveKind(kind)

  const fillFromShift = (id: string) => {
    const shift = dayShifts.find((s) => s.id === id)
    if (!shift) return
    setStart(local(shift.startsAt))
    setEnd(local(shift.endsAt))
  }
  const changeKind = (next: string) => {
    setKind(next)
    if (isLeaveKind(next)) {
      setStart('')
      setEnd('')
      setBreakStart('')
      setBreakEnd('')
      if (isHousekeeping) setShiftId('')
    } else if (!start && !end) fillFromShift(shiftId)
  }
  const submit = () =>
    transition(async () => {
      const time = (value: string) => (value ? localDateTimeToIso(value) : null)
      const result = await saveAttendanceAction({
        id: record?.id,
        employeeId: employee.id,
        shiftId: shiftId || null,
        day,
        kind,
        noNotice: kind === 'unpaid_leave' && noNotice,
        paidMinutes: paidMinutes ? Number(paidMinutes) : null,
        actualStart: time(start),
        actualEnd: time(end),
        unpaidBreaks: [
          ...(breakStart && breakEnd ? [{ start: time(breakStart), end: time(breakEnd) }] : []),
          ...(record?.unpaidBreaks.slice(1) ?? []),
        ],
        note,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onDone()
      router.refresh()
    })

  const kinds = ['shift', 'unpaid_leave', 'paid_leave', 'overtime', 'holiday_work', 'variance'].filter(
    (value) =>
      (value !== 'shift' || !isHousekeeping || kind === 'shift') &&
      (value !== 'paid_leave' || !isHousekeeping || kind === 'paid_leave'),
  )
  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor="attendance-kind">Loại công</Label>
        <OptionSelect
          id="attendance-kind"
          ariaLabel="Loại công"
          disabled={!!record}
          value={kind}
          onValueChange={changeKind}
          options={kinds.map((value) => ({ value, label: attendanceLabel({ kind: value }, employee.group) }))}
        />
      </div>
      {(!isHousekeeping || !!record?.shiftId) && (
        <div>
          <Label htmlFor="attendance-shift">Ca dự kiến</Label>
          <OptionSelect
            id="attendance-shift"
            ariaLabel="Ca dự kiến"
            disabled={!!record}
            value={shiftId}
            onValueChange={(next) => {
              setShiftId(next)
              if (!isLeave) fillFromShift(next)
            }}
            options={[
              { value: '', label: 'Không chọn ca' },
              ...(record?.shiftId && !dayShifts.some((s) => s.id === record.shiftId)
                ? [{ value: record.shiftId, label: 'Ca đã xóa' }]
                : []),
              ...dayShifts.map((s) => ({ value: s.id, label: `${timeVN(s.startsAt)}–${timeVN(s.endsAt)}` })),
            ]}
          />
        </div>
      )}
      {kind === 'unpaid_leave' && (
        <div>
          <Label htmlFor="attendance-notice">Báo trước</Label>
          <OptionSelect
            id="attendance-notice"
            ariaLabel="Báo trước"
            value={noNotice ? 'no' : 'yes'}
            onValueChange={(value) => setNoNotice(value === 'no')}
            options={NOTICE_OPTIONS}
          />
        </div>
      )}
      {kind === 'paid_leave' && !isHousekeeping && (
        <div>
          <Label htmlFor="attendance-paid-minutes">Số phút nghỉ hưởng lương (nếu không chọn ca)</Label>
          <Input
            id="attendance-paid-minutes"
            type="number"
            min="0"
            value={paidMinutes}
            onChange={(e) => setPaidMinutes(e.target.value)}
          />
        </div>
      )}
      {!isLeave && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="attendance-start">Giờ vào</Label>
            <Input
              id="attendance-start"
              type="datetime-local"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="attendance-end">Giờ ra</Label>
            <Input id="attendance-end" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="attendance-break-start">Nghỉ không lương từ</Label>
            <Input
              id="attendance-break-start"
              type="datetime-local"
              value={breakStart}
              onChange={(e) => setBreakStart(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="attendance-break-end">Đến</Label>
            <Input
              id="attendance-break-end"
              type="datetime-local"
              value={breakEnd}
              onChange={(e) => setBreakEnd(e.target.value)}
            />
          </div>
        </div>
      )}
      <div>
        <Label htmlFor="attendance-note">Ghi chú</Label>
        <Input id="attendance-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button disabled={pending} onClick={submit}>
        Lưu
      </Button>
    </div>
  )
}
