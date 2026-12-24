'use client'
import { CardLabels } from '@/components/table-cards'
import { DateTime24 } from './attendance-form'
import { DateField } from '@/components/date-field'
import { useConfirm } from '@/components/use-confirm'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDateVN, VN_TIME_ZONE } from '@/domain/dates'
import { deleteAttendanceAction, saveAttendanceAction } from '../actions'
import { localDateTimeToIso } from '@/domain/hr-schedule'
import { ATTENDANCE_KIND_LABELS } from '@/domain/hr-labels'
import type { AttendanceRecord } from '../index'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftView } from '@/modules/hr-schedule'

export function AttendanceList({
  month,
  employees,
  records,
  shifts,
  canEdit,
}: {
  month: string
  employees: EmployeeOption[]
  records: AttendanceRecord[]
  shifts: ShiftView[]
  canEdit: boolean
}) {
  const [popup, setPopup] = useState<'attendance' | null>(null)
  const [editing, setEditing] = useState<AttendanceRecord | null>(null)
  const [employeeId, setEmployee] = useState(employees[0]?.id ?? ''),
    [shiftId, setShift] = useState(''),
    [kind, setKind] = useState('shift'),
    [day, setDay] = useState(`${month}-01`),
    [start, setStart] = useState(''),
    [end, setEnd] = useState(''),
    [note, setNote] = useState(''),
    [breakStart, setBreakStart] = useState(''),
    [breakEnd, setBreakEnd] = useState(''),
    [paidMinutes, setPaidMinutes] = useState('')
  const [error, setError] = useState(''),
    [pending, transition] = useTransition()
  const router = useRouter()
  const { ask, dialog: confirmDialog } = useConfirm()
  const isHousekeeping = employees.find((employee) => employee.id === employeeId)?.group === 'housekeeping'
  const isLeave = kind === 'paid_leave' || kind === 'unpaid_leave'
  const submit = () =>
    transition(async () => {
      const time = (value: string) => (value ? localDateTimeToIso(value) : null)
      const result = await saveAttendanceAction({
        id: editing?.id,
        employeeId,
        shiftId: shiftId || null,
        day,
        kind,
        paidMinutes: paidMinutes ? Number(paidMinutes) : null,
        actualStart: time(start),
        actualEnd: time(end),
        unpaidBreaks: [
          ...(breakStart && breakEnd ? [{ start: time(breakStart), end: time(breakEnd) }] : []),
          ...(editing?.unpaidBreaks.slice(1) ?? []),
        ],
        note,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setPopup(null)
      setError('')
      router.refresh()
    })
  return (
    <div className="space-y-4">
      {confirmDialog}
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <Button
            disabled={employees.length === 0}
            onClick={() => {
              setEditing(null)
              setShift('')
              setKind(isHousekeeping ? 'unpaid_leave' : 'shift')
              setPaidMinutes('')
              setError('')
              setDay(`${month}-01`)
              setStart('')
              setEnd('')
              setBreakStart('')
              setBreakEnd('')
              setNote('')
              setPopup('attendance')
            }}
          >
            Thêm chấm công
          </Button>
        )}
      </div>
      {employees.length === 0 && <p className="text-sm text-muted-foreground">Chưa có nhân viên để ghi chấm công.</p>}
      {error && !popup && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="overflow-x-auto rounded border">
        <table data-cards className="w-full text-left text-sm">
          <thead>
            <tr>
              <th className="p-2">Ngày</th>
              <th>Nhân viên</th>
              <th>Loại</th>
              <th>Giờ vào</th>
              <th>Giờ ra</th>
              <th>Trạng thái</th>
              {canEdit && <th></th>}
            </tr>
          </thead>
          <tbody>
            {records.map((record) => (
              <tr key={record.id} className="border-t">
                <td data-m="aside" className="p-2">
                  {record.day}
                </td>
                <td data-m="title">{employees.find((e) => e.id === record.employeeId)?.fullName}</td>
                <td data-m="meta">{ATTENDANCE_KIND_LABELS[record.kind] ?? record.kind}</td>
                <td data-m="meta">
                  {record.actualStart && <span className="lg:hidden">Vào </span>}
                  {record.actualStart
                    ? new Date(record.actualStart).toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE })
                    : '—'}
                </td>
                <td data-m="meta">
                  {record.actualEnd && <span className="lg:hidden">Ra </span>}
                  {record.actualEnd
                    ? new Date(record.actualEnd).toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE })
                    : '—'}
                </td>
                <td data-m="foot">
                  {record.kind === 'shift' && (!record.actualStart || !record.actualEnd) ? 'Chưa đủ công' : 'Đã ghi'}
                </td>
                {canEdit && (
                  <td data-m="tools">
                    <Button
                      variant="ghost"
                      onClick={() => {
                        const local = (value: Date | string | null) =>
                          value
                            ? new Intl.DateTimeFormat('sv-SE', {
                                timeZone: VN_TIME_ZONE,
                                year: 'numeric',
                                month: '2-digit',
                                day: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: false,
                              })
                                .format(new Date(value))
                                .replace(' ', 'T')
                            : ''
                        setEditing(record)
                        setEmployee(record.employeeId)
                        setShift(record.shiftId ?? '')
                        setDay(record.day)
                        setKind(record.kind)
                        setStart(local(record.actualStart))
                        setEnd(local(record.actualEnd))
                        setPaidMinutes(record.paidMinutes == null ? '' : String(record.paidMinutes))
                        setBreakStart(local(record.unpaidBreaks[0]?.start ?? null))
                        setBreakEnd(local(record.unpaidBreaks[0]?.end ?? null))
                        setNote(record.note)
                        setPopup('attendance')
                      }}
                    >
                      Sửa
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={pending}
                      onClick={() => {
                        ask({
                          title: 'Xoá ngày nghỉ đã ghi?',
                          onConfirm: () =>
                            transition(async () => {
                              const result = await deleteAttendanceAction(record.id)
                              if (!result.ok) {
                                setError(result.error)
                                return
                              }
                              setError('')
                              router.refresh()
                            }),
                        })
                      }}
                    >
                      Xóa
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <CardLabels />
      </div>
      {shifts.some((shift) => !records.some((record) => record.shiftId === shift.id)) && (
        <section className="rounded border p-3">
          <h2 className="font-semibold">Ca chưa có chấm công</h2>
          {shifts
            .filter((shift) => !records.some((record) => record.shiftId === shift.id))
            .map((shift) => (
              <p key={shift.id} className="border-t py-2 text-sm">
                {shift.employeeName}: {new Date(shift.startsAt).toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE })} –{' '}
                {new Date(shift.endsAt).toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE })}
              </p>
            ))}
        </section>
      )}
      {popup && (
        <FormDialog
          open
          title={editing ? 'Sửa chấm công' : 'Thêm chấm công'}
          onOpenChange={(open) => {
            if (!open) setPopup(null)
          }}
          size="sm"
        >
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="attendance-employee">Nhân viên</Label>
              <OptionSelect
                id="attendance-employee"
                ariaLabel="Nhân viên"
                disabled={!!editing}
                value={employeeId}
                onValueChange={(next) => {
                  setEmployee(next)
                  setShift('')
                  setKind(
                    employees.find((employee) => employee.id === next)?.group === 'housekeeping'
                      ? 'unpaid_leave'
                      : 'shift',
                  )
                  setPaidMinutes('')
                  setStart('')
                  setEnd('')
                  setBreakStart('')
                  setBreakEnd('')
                }}
                options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="attendance-day">Ngày</Label>
              {editing ? (
                <Input disabled id="attendance-day" value={formatDateVN(day)} />
              ) : (
                <DateField id="attendance-day" ariaLabel="Ngày" value={day} onValueChange={setDay} />
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="attendance-kind">Loại công</Label>
              <OptionSelect
                id="attendance-kind"
                ariaLabel="Loại công"
                disabled={!!editing}
                value={kind}
                onValueChange={(next) => {
                  setKind(next)
                  if (next === 'paid_leave' || next === 'unpaid_leave') {
                    setStart('')
                    setEnd('')
                    setBreakStart('')
                    setBreakEnd('')
                    if (isHousekeeping) setShift('')
                  }
                }}
                options={[
                  ...(!isHousekeeping || kind === 'shift' ? [{ value: 'shift', label: 'Công theo ca' }] : []),
                  { value: 'unpaid_leave', label: 'Nghỉ không lương' },
                  ...(!isHousekeeping || kind === 'paid_leave'
                    ? [{ value: 'paid_leave', label: 'Nghỉ có lương' }]
                    : []),
                  { value: 'overtime', label: 'Tăng ca' },
                  ...(!isHousekeeping || kind === 'holiday_work'
                    ? [{ value: 'holiday_work', label: 'Đi làm lễ' }]
                    : []),
                  { value: 'variance', label: 'Lệch giờ' },
                ]}
              />
            </div>
            {kind === 'paid_leave' && !isHousekeeping && (
              <div className="space-y-1.5">
                <Label>Số phút nghỉ hưởng lương (nếu không chọn ca)</Label>
                <Input type="number" min="0" value={paidMinutes} onChange={(e) => setPaidMinutes(e.target.value)} />
              </div>
            )}
            {(!isHousekeeping || !!editing?.shiftId) && (
              <div className="space-y-1.5">
                <Label htmlFor="attendance-shift">Ca dự kiến</Label>
                <OptionSelect
                  id="attendance-shift"
                  ariaLabel="Ca dự kiến"
                  disabled={!!editing}
                  value={shiftId}
                  onValueChange={(next) => {
                    setShift(next)
                    const shift = shifts.find((s) => s.id === next)
                    if (shift)
                      setDay(
                        new Intl.DateTimeFormat('en-CA', {
                          timeZone: VN_TIME_ZONE,
                          year: 'numeric',
                          month: '2-digit',
                          day: '2-digit',
                        }).format(new Date(shift.startsAt)),
                      )
                  }}
                  options={[
                    { value: '', label: 'Không chọn ca' },
                    ...(editing?.shiftId && !shifts.some((s) => s.id === editing.shiftId)
                      ? [{ value: editing.shiftId, label: 'Ca đã xóa' }]
                      : []),
                    ...shifts
                      .filter((s) => s.employeeId === employeeId)
                      .map((s) => ({
                        value: s.id,
                        label: `${new Date(s.startsAt).toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE })} – ${new Date(s.endsAt).toLocaleString('vi-VN', { timeZone: VN_TIME_ZONE })}`,
                      })),
                  ]}
                />
              </div>
            )}
            {!isLeave && (
              <>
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
              </>
            )}
            <div className="space-y-1.5">
              <Label>Ghi chú</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            {error && <p className="text-destructive">{error}</p>}
            <Button disabled={pending} onClick={submit}>
              Lưu
            </Button>
          </div>
        </FormDialog>
      )}
    </div>
  )
}
