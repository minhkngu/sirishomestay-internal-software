'use client'
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DeleteButton } from '@/components/delete-button'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatDateVN } from '@/domain/dates'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftTemplateOption, ShiftView } from '@/modules/hr-schedule'
import { deleteShiftAction } from '@/modules/hr-schedule/actions'
import { deleteAttendanceAction, saveMonthlyTimesheetAction } from '../actions'
import { dayVN, timeVN } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'
import { buildDayEntry, type Times } from './day-entry'

const SELECT = 'h-9 w-full rounded-lg border border-input bg-card px-2 text-sm disabled:opacity-60'

/** Bấm vào ca trên lịch: popup nhỏ sửa ca và công, con trỏ đặt sẵn ở ô giờ vào để điền luôn. */
export function AttendanceQuickDialog({
  shift,
  attendance,
  canEditShift,
  shiftTemplates,
  employees,
  pending: moving,
  onMove,
  onClose,
}: {
  shift: ShiftView
  attendance?: AttendanceRecord
  canEditShift: boolean
  shiftTemplates: ShiftTemplateOption[]
  employees: EmployeeOption[]
  pending: boolean
  /** Đổi người làm ca, giữ nguyên ngày và giờ. */
  onMove: (employeeId: string) => void
  onClose: () => void
}) {
  const day = dayVN(shift.startsAt)
  const initial: Times = {
    start: timeVN(shift.startsAt),
    end: timeVN(shift.endsAt),
    actualStart: attendance?.actualStart ? timeVN(attendance.actualStart) : '',
    actualEnd: attendance?.actualEnd ? timeVN(attendance.actualEnd) : '',
  }
  const [value, setValue] = useState(initial)
  const [templateId, setTemplateId] = useState(shift.templateId ?? '')
  const [employeeId, setEmployeeId] = useState(shift.employeeId)
  const options = employees.filter(
    (item) => item.group === 'customer_service' && item.startDate <= day && (!item.endDate || item.endDate >= day),
  )
  const [error, setError] = useState('')
  const [pending, transition] = useTransition()
  const router = useRouter()
  const label = `${shift.employeeName} ${formatDateVN(day)}`
  const done = () => {
    router.refresh()
    onClose()
  }
  const submit = () =>
    transition(async () => {
      setError('')
      try {
        const entry = buildDayEntry({ day, value, initial, shift, attendance, templateId })
        if (employeeId !== shift.employeeId) {
          // Đổi người đi đường riêng (giữ giờ ca); không gộp được với sửa giờ trong một lần lưu.
          if (entry) return setError('Đổi người làm ca và sửa giờ phải lưu riêng từng lần')
          onMove(employeeId)
          return onClose()
        }
        if (!entry) return onClose()
        const result = await saveMonthlyTimesheetAction({
          employeeId: shift.employeeId,
          month: day.slice(0, 7),
          days: [entry],
        })
        if (!result.ok) return setError(result.error)
        done()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không thể lưu')
      }
    })
  const chooseTemplate = (id: string) => {
    setTemplateId(id)
    const template = shiftTemplates.find((item) => item.id === id)
    if (template) setValue((current) => ({ ...current, start: template.startTime, end: template.endTime }))
  }
  const field = (key: keyof Times, name: string) => (
    <label className="space-y-1">
      <span>{name}</span>
      <Input
        autoFocus={key === 'actualStart'}
        aria-label={name}
        placeholder="HH:mm"
        maxLength={5}
        disabled={!key.startsWith('actual') && !canEditShift}
        value={value[key]}
        onChange={(e) => setValue({ ...value, [key]: e.target.value })}
      />
    </label>
  )
  return (
    <FormDialog
      title={`${shift.employeeName} · ${formatDateVN(day)}`}
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="sm"
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {canEditShift && (
          <label className="block space-y-1">
            <span>Nhân viên</span>
            <select
              aria-label="Nhân viên"
              className={SELECT}
              value={employeeId}
              disabled={!!attendance || moving}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              {!options.some((item) => item.id === shift.employeeId) && (
                <option value={shift.employeeId}>{shift.employeeName}</option>
              )}
              {options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName}
                </option>
              ))}
            </select>
            {attendance && (
              <span className="block text-xs text-muted-foreground">Ca đã chấm công nên không đổi được người.</span>
            )}
          </label>
        )}
        {canEditShift && (
          <label className="block space-y-1">
            <span>Mẫu ca</span>
            <select
              aria-label="Mẫu ca"
              className={SELECT}
              value={templateId}
              onChange={(e) => chooseTemplate(e.target.value)}
            >
              <option value="">{shiftTemplates.length ? 'Tự nhập' : 'Chưa có mẫu ca'}</option>
              {shiftTemplates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name} · {template.startTime}–{template.endTime}
                </option>
              ))}
            </select>
          </label>
        )}
        {canEditShift && shiftTemplates.length === 0 && (
          <p className="text-xs text-muted-foreground">
            Tạo mẫu ca tại{' '}
            <Link className="text-primary underline" href="/settings">
              Cài đặt
            </Link>
            , tab Nhân sự.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          {field('start', 'Bắt đầu ca')}
          {field('end', 'Kết thúc ca')}
          {field('actualStart', 'Giờ vào')}
          {field('actualEnd', 'Giờ ra')}
        </div>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-center gap-2">
          <Button type="submit" disabled={pending}>
            Lưu
          </Button>
          <span className="ml-auto">
            {attendance ? (
              <DeleteButton
                label="Xoá công"
                title="Xoá giờ công này?"
                description={`${label}. Ca dự kiến vẫn giữ.`}
                action={() => deleteAttendanceAction(attendance.id)}
                onDeleted={done}
              />
            ) : (
              canEditShift && (
                <DeleteButton
                  label="Xoá ca"
                  title="Xoá ca làm việc này?"
                  description={label}
                  action={() => deleteShiftAction(shift.id)}
                  onDeleted={done}
                />
              )
            )}
          </span>
        </div>
      </form>
    </FormDialog>
  )
}
