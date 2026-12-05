'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { getPaidSegments } from '@/domain/hr-attendance'
import { attendanceLabel } from '@/domain/hr-labels'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftTemplateOption, ShiftView } from '@/modules/hr-schedule'
import { deleteShiftAction } from '@/modules/hr-schedule/actions'
import { ShiftForm } from '@/modules/hr-schedule/ui'
import { deleteAttendanceAction } from '../actions'
import { dayVN, isShiftSettled, timeVN, type TimesheetCell } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'
import { AttendanceForm } from './attendance-form'
import { formatHours, weekdayName } from './timesheet-cell'

type View =
  | { type: 'list' }
  | { type: 'shift'; shift?: ShiftView }
  | { type: 'attendance'; record?: AttendanceRecord; preset?: { kind?: string; shiftId?: string } }

const isLeave = (kind: string) => kind === 'paid_leave' || kind === 'unpaid_leave'

const minutesBetween = (from: Date | string, to: Date | string) =>
  Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000)

export function describeRecord(record: AttendanceRecord, group: string): string {
  const label = attendanceLabel(record, group)
  if (isLeave(record.kind)) return record.paidMinutes ? `${label}, hưởng ${formatHours(record.paidMinutes)} giờ` : label
  const { actualStart, actualEnd, plannedStart, plannedEnd } = record
  if (!actualStart || !actualEnd) return `${label}: thiếu giờ vào hoặc giờ ra`
  const parts = [`${label}: vào ${timeVN(actualStart)}, ra ${timeVN(actualEnd)}`]
  if (record.kind === 'shift' && plannedStart && plannedEnd) {
    const late = minutesBetween(plannedStart, actualStart)
    const early = minutesBetween(actualEnd, plannedEnd)
    if (late > 0) parts.push(`trễ ${late} phút`)
    if (early > 0) parts.push(`sớm ${early} phút`)
    const paid = getPaidSegments({
      plannedStart: new Date(plannedStart).toISOString(),
      plannedEnd: new Date(plannedEnd).toISOString(),
      actualStart: new Date(actualStart).toISOString(),
      actualEnd: new Date(actualEnd).toISOString(),
      unpaidBreaks: record.unpaidBreaks,
    }).reduce((sum, segment) => sum + segment.minutes, 0)
    parts.push(`tính ${formatHours(paid)} giờ`)
  }
  return parts.join(' · ')
}

/** Popup "người + ngày": danh sách ca và công, biểu mẫu thay chỗ danh sách trong cùng hộp thoại. */
export function DayDialog({
  employee,
  shiftEmployees,
  shiftTemplates,
  cell,
  shifts,
  records,
  canEditSchedule,
  canEditAttendance,
  onClose,
}: {
  employee: EmployeeOption
  /** Người có thể nhận ca khi sửa ca. */
  shiftEmployees: EmployeeOption[]
  shiftTemplates: ShiftTemplateOption[]
  cell: TimesheetCell
  shifts: ShiftView[]
  records: AttendanceRecord[] | null
  canEditSchedule: boolean
  canEditAttendance: boolean
  onClose: () => void
}) {
  const [view, setView] = useState<View>({ type: 'list' })
  const [removing, setRemoving] = useState<{ type: 'shift' | 'attendance' | 'leave'; id: string } | null>(null)
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const router = useRouter()
  const day = cell.day
  const isShiftBased = employee.group === 'customer_service'
  const dayShifts = isShiftBased ? shifts.filter((s) => s.employeeId === employee.id && dayVN(s.startsAt) === day) : []
  const dayRecords = records?.filter((r) => r.employeeId === employee.id && r.day === day) ?? []
  const pendingShift = dayShifts.find((s) => !isShiftSettled(dayRecords, s.id))
  // Ca chấm dở đã có bản ghi: phải sửa bản ghi đó, không tạo thêm.
  const unfinished = dayRecords.find((r) => pendingShift && r.shiftId === pendingShift.id)
  const outside = cell.status === 'outside'
  // Đã nghỉ cả ngày thì server không cho ghi thêm công, nghỉ hay ca: chỉ còn sửa hoặc huỷ nghỉ.
  const dayOff = dayRecords.some((r) => isLeave(r.kind) && r.shiftId === null)
  const canAddShift = canEditSchedule && isShiftBased && !outside && !dayOff && dayShifts.length === 0
  const isEmpty = dayShifts.length === 0 && dayRecords.length === 0 && !cell.leave
  const primary =
    cell.status === 'missing' ? 'work' : isEmpty ? (isShiftBased && canAddShift ? 'shift' : 'leave') : 'work'
  const variant = (action: string) => (action === primary ? 'default' : 'outline')
  const back = () => {
    setError('')
    setView({ type: 'list' })
  }
  const remove = () => {
    if (!removing) return
    const { type, id } = removing
    transition(async () => {
      const result = type === 'shift' ? await deleteShiftAction(id) : await deleteAttendanceAction(id)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setError('')
      router.refresh()
    })
  }
  const rowActions = (onEdit: () => void, onRemove: () => void, editLabel: string, removeLabel = 'Xoá') => (
    <span className="flex shrink-0 gap-1">
      <Button variant="ghost" size="sm" onClick={onEdit}>
        {editLabel}
      </Button>
      <Button variant="ghost" size="sm" disabled={pending} onClick={onRemove}>
        {removeLabel}
      </Button>
    </span>
  )

  return (
    <FormDialog
      title={`${employee.fullName} · ${weekdayName(day)} ${formatDateVN(day)}`}
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      // Biểu mẫu giờ vào ra xếp hai cột nên cần popup rộng hơn danh sách.
      size={view.type === 'list' ? 'sm' : 'lg'}
    >
      {view.type !== 'list' ? (
        <div className="space-y-3">
          <Button variant="ghost" size="sm" onClick={back}>
            Quay lại
          </Button>
          {view.type === 'shift' ? (
            <ShiftForm
              shift={view.shift}
              day={day}
              employees={view.shift ? shiftEmployees : [employee]}
              templates={shiftTemplates}
              onDone={back}
            />
          ) : (
            <AttendanceForm
              employee={employee}
              day={day}
              shifts={shifts}
              record={view.record}
              preset={view.preset}
              hideLeaveOptions={isShiftBased}
              onDone={back}
            />
          )}
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <ul className="divide-y divide-border/60">
            {dayShifts.map((shift) => (
              <li key={shift.id} className="flex items-center justify-between gap-2 py-2">
                <span className="tabular-nums">
                  Ca {timeVN(shift.startsAt)}–{timeVN(shift.endsAt)}
                  {shift.note && <span className="block text-muted-foreground">{shift.note}</span>}
                </span>
                {canEditSchedule &&
                  rowActions(
                    () => setView({ type: 'shift', shift }),
                    () => setRemoving({ type: 'shift', id: shift.id }),
                    'Sửa ca',
                  )}
              </li>
            ))}
            {dayRecords.map((record) => (
              <li key={record.id} className="flex items-center justify-between gap-2 py-2">
                <span className="tabular-nums">
                  {describeRecord(record, employee.group)}
                  {record.note && <span className="block text-muted-foreground">{record.note}</span>}
                </span>
                {canEditAttendance &&
                  rowActions(
                    () => setView({ type: 'attendance', record }),
                    () => setRemoving({ type: isLeave(record.kind) ? 'leave' : 'attendance', id: record.id }),
                    'Sửa',
                    isLeave(record.kind) ? 'Huỷ nghỉ' : 'Xoá',
                  )}
              </li>
            ))}
          </ul>
          {outside && <p className="text-destructive">Ngày này ngoài thời gian làm việc.</p>}
          {records === null && cell.leave && <p>Nghỉ</p>}
          {cell.status === 'default' && <p>Đi làm theo lịch</p>}
          {cell.status === 'missing' && <p className="text-amber-900 dark:text-amber-200">Chưa chấm công</p>}
          {cell.continuesUntil && <p className="text-muted-foreground">Ca hôm trước kéo đến {cell.continuesUntil}</p>}
          {isEmpty && cell.status !== 'default' && <p className="text-muted-foreground">Chưa có ca hay công.</p>}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {dayOff && canEditAttendance && (
            <p className="text-muted-foreground">
              {isShiftBased
                ? 'Muốn ghi công cho ngày này thì huỷ nghỉ trước.'
                : 'Huỷ nghỉ thì ngày này tính là đi làm.'}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {canEditAttendance && !outside && !dayOff && !isShiftBased && (
              <Button
                variant={variant('leave')}
                onClick={() =>
                  setView({
                    type: 'attendance',
                    preset: { kind: 'unpaid_leave', shiftId: unfinished ? undefined : pendingShift?.id },
                  })
                }
              >
                Ghi nghỉ
              </Button>
            )}
            {canAddShift && (
              <Button variant={variant('shift')} onClick={() => setView({ type: 'shift' })}>
                Thêm ca
              </Button>
            )}
            {canEditAttendance && !outside && !dayOff && (
              <Button
                className="ml-auto"
                variant={variant('work')}
                onClick={() =>
                  setView(
                    unfinished
                      ? { type: 'attendance', record: unfinished }
                      : {
                          type: 'attendance',
                          preset: pendingShift ? { kind: 'shift', shiftId: pendingShift.id } : { kind: 'overtime' },
                        },
                  )
                }
              >
                Ghi công
              </Button>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
        title={
          removing?.type === 'shift'
            ? 'Xóa ca này khỏi lịch?'
            : removing?.type === 'leave'
              ? 'Huỷ ngày nghỉ này?'
              : 'Xóa bản ghi công này?'
        }
        confirmLabel={removing?.type === 'leave' ? 'Huỷ nghỉ' : 'Xoá'}
        destructive
        onConfirm={remove}
      />
    </FormDialog>
  )
}
