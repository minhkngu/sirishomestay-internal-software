'use client'
import { DateField } from '@/components/date-field'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { attendanceLabel, NOTICE_OPTIONS } from '@/domain/hr-labels'
import { isoToLocalDateTime, localTimeToIso } from '@/domain/hr-schedule'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftView } from '@/modules/hr-schedule'
import { saveAttendanceAction } from '../actions'
import { dayVN, timeVN } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'

const local = (value: Date | string | null | undefined) => (value ? isoToLocalDateTime(value) : '')
const isLeaveKind = (kind: string) => kind === 'paid_leave' || kind === 'unpaid_leave'

export function DateTime24({
  id,
  label,
  day,
  value,
  onChange,
}: {
  id: string
  label: string
  day: string
  value: string
  onChange: (value: string) => void
}) {
  const [date, time] = value.split('T')
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <DateField
          id={`${id}-date`}
          className="min-w-0 flex-1"
          ariaLabel={`Ngày ${label.toLowerCase()}`}
          value={date || ''}
          onValueChange={(next) => onChange(`${next}T${time || ''}`)}
        />
        <Input
          id={id}
          className="w-24 shrink-0"
          type="text"
          placeholder="HH:mm"
          maxLength={5}
          value={time || ''}
          onChange={(e) => onChange(e.target.value ? `${date || day}T${e.target.value}` : '')}
        />
      </div>
    </div>
  )
}

/** Biểu mẫu ghi hoặc sửa một bản ghi công của một người trong một ngày. */
export function AttendanceForm({
  employee,
  day,
  shifts,
  record,
  preset,
  leaveOnly = false,
  hideLeaveOptions = false,
  saveDisabled = false,
  onDone,
}: {
  employee: EmployeeOption
  day: string
  shifts: ShiftView[]
  record?: AttendanceRecord
  preset?: { kind?: string; shiftId?: string }
  leaveOnly?: boolean
  hideLeaveOptions?: boolean
  saveDisabled?: boolean
  onDone: () => void
}) {
  const isHousekeeping = employee.group === 'housekeeping'
  const isCustomerService = employee.group === 'customer_service'
  const dayShifts = shifts.filter((s) => s.employeeId === employee.id && dayVN(s.startsAt) === day)
  const initialKind = record?.kind ?? preset?.kind ?? (isHousekeeping ? 'unpaid_leave' : 'shift')
  const initialShiftId = record ? (record.shiftId ?? '') : (preset?.shiftId ?? '')
  const initialShift = record || isLeaveKind(initialKind) ? undefined : dayShifts.find((s) => s.id === initialShiftId)

  const [kind, setKind] = useState(initialKind)
  const [shiftSelection, setShiftSelection] = useState({ id: initialShiftId, employeeId: employee.id, day })
  const shiftId = shiftSelection.employeeId === employee.id && shiftSelection.day === day ? shiftSelection.id : ''
  const setShiftId = (id: string) => setShiftSelection({ id, employeeId: employee.id, day })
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
      let resolvedShiftId = shiftId
      if (leaveOnly && !record && isCustomerService && isLeave) {
        if (dayShifts.length !== 1) {
          setError(
            dayShifts.length === 0
              ? 'Chưa có ca làm trong ngày này. Hãy phân ca trước khi ghi nghỉ.'
              : 'Ngày này có nhiều ca; hãy điều chỉnh lịch còn một ca trước khi ghi nghỉ.',
          )
          return
        }
        resolvedShiftId = dayShifts[0].id
      }
      const time = (value: string, isEnd = false) =>
        value ? localTimeToIso(value.slice(0, 10), value.slice(11), isEnd) : null
      let actualStart: string | null, actualEnd: string | null, breakFrom: string | null, breakTo: string | null
      try {
        actualStart = time(start)
        actualEnd = time(end, true)
        breakFrom = time(breakStart)
        breakTo = time(breakEnd, true)
      } catch {
        setError('Nhập ngày và giờ theo dạng 00:00–23:59; giờ kết thúc có thể là 24:00')
        return
      }
      const result = await saveAttendanceAction({
        id: record?.id,
        employeeId: employee.id,
        shiftId: resolvedShiftId || null,
        day,
        kind,
        noNotice: kind === 'unpaid_leave' && (isCustomerService && !record ? true : noNotice),
        paidMinutes: paidMinutes ? Number(paidMinutes) : null,
        actualStart,
        actualEnd,
        unpaidBreaks: [
          ...(breakFrom && breakTo ? [{ start: breakFrom, end: breakTo }] : []),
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
      (!leaveOnly || isLeaveKind(value)) &&
      (!hideLeaveOptions || !isLeaveKind(value) || value === kind) &&
      (value !== 'shift' || !isHousekeeping || kind === 'shift') &&
      // Ngày lễ của buồng phòng tự tính trong bảng lương.
      (value !== 'holiday_work' || !isHousekeeping || kind === 'holiday_work') &&
      (value !== 'paid_leave' || (!isHousekeeping && (!isCustomerService || !!record)) || kind === 'paid_leave'),
  )
  return (
    <div className="space-y-3">
      {!leaveOnly && (
        <div className="space-y-1.5">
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
      )}
      {!leaveOnly && (!isHousekeeping || !!record?.shiftId) && (
        <div className="space-y-1.5">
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
      {kind === 'unpaid_leave' && !isCustomerService && (
        <div className="space-y-1.5">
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
        <div className="space-y-1.5">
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
          <DateTime24 id="attendance-start" label="Giờ vào" day={day} value={start} onChange={setStart} />
          <DateTime24 id="attendance-end" label="Giờ ra" day={day} value={end} onChange={setEnd} />
          <DateTime24
            id="attendance-break-start"
            label="Nghỉ không lương từ"
            day={day}
            value={breakStart}
            onChange={setBreakStart}
          />
          <DateTime24 id="attendance-break-end" label="Đến" day={day} value={breakEnd} onChange={setBreakEnd} />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="attendance-note">Ghi chú</Label>
        <Input id="attendance-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button disabled={pending || saveDisabled || (leaveOnly && !employee.id)} onClick={submit}>
        Lưu
      </Button>
    </div>
  )
}
