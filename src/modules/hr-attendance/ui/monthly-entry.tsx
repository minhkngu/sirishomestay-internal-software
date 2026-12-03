'use client'
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { addDays, daysInMonth } from '@/domain/dates'
import { localTimeToIso } from '@/domain/hr-schedule'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftTemplateOption, ShiftView } from '@/modules/hr-schedule'
import { saveMonthlyTimesheetAction } from '../actions'
import { dayVN, timeVN } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'

type Times = { start: string; end: string; actualStart: string; actualEnd: string }
const blank: Times = { start: '', end: '', actualStart: '', actualEnd: '' }

export function MonthlyEntry({
  month,
  mode,
  initialEmployeeId,
  singleDay,
  onDetails,
  employees,
  shifts,
  records,
  leaves,
  shiftTemplates,
  canEditSchedule,
  canEditAttendance,
  onClose,
}: {
  month: string
  mode: 'add' | 'edit'
  initialEmployeeId: string
  singleDay?: string
  onDetails?: () => void
  employees: EmployeeOption[]
  shifts: ShiftView[]
  records: AttendanceRecord[] | null
  leaves: { employeeId: string; day: string }[]
  shiftTemplates: ShiftTemplateOption[]
  canEditSchedule: boolean
  canEditAttendance: boolean
  onClose: () => void
}) {
  const router = useRouter()
  const [employeeId, setEmployeeId] = useState(() =>
    employees.some((employee) => employee.id === initialEmployeeId) ? initialEmployeeId : '',
  )
  const [edits, setEdits] = useState<Record<string, Times>>({})
  const [selectedTemplates, setSelectedTemplates] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const conflictDate = /Tăng ca (\d{2})\/(\d{2})\/(\d{4})/.exec(error)
  const overtimeMonth = conflictDate ? `${conflictDate[3]}-${conflictDate[2]}` : month
  const [pending, transition] = useTransition()
  const days = useMemo(
    () => (singleDay ? [singleDay] : Array.from({ length: daysInMonth(month) }, (_, i) => addDays(`${month}-01`, i))),
    [month, singleDay],
  )
  const employee = employees.find((item) => item.id === employeeId)
  const getDay = (day: string) => {
    const dayShifts = shifts.filter((s) => s.employeeId === employeeId && dayVN(s.startsAt) === day)
    const shift = dayShifts[0]
    const attendance = records?.find((r) => r.shiftId === shift?.id && r.kind === 'shift')
    const leave = records
      ? records.some(
          (r) => r.employeeId === employeeId && r.day === day && ['paid_leave', 'unpaid_leave'].includes(r.kind),
        )
      : leaves.some((r) => r.employeeId === employeeId && r.day === day)
    const initial: Times = shift
      ? {
          start: timeVN(shift.startsAt),
          end: timeVN(shift.endsAt),
          actualStart: attendance?.actualStart ? timeVN(attendance.actualStart) : '',
          actualEnd: attendance?.actualEnd ? timeVN(attendance.actualEnd) : '',
        }
      : blank
    return { dayShifts, shift, attendance, leave, initial }
  }
  const update = (day: string, key: keyof Times, value: string) => {
    setEdits((current) => ({ ...current, [day]: { ...(current[day] ?? getDay(day).initial), [key]: value } }))
  }
  const chooseTemplate = (day: string, id: string) => {
    setSelectedTemplates((current) => ({ ...current, [day]: id }))
    const template = shiftTemplates.find((item) => item.id === id)
    const existing = getDay(day)
    setEdits((current) => ({
      ...current,
      [day]: {
        ...(current[day] ?? existing.initial),
        ...(template && !existing.attendance && { start: template.startTime, end: template.endTime }),
      },
    }))
  }
  const submit = () =>
    transition(async () => {
      setError('')
      try {
        const entries = Object.entries(edits).flatMap(([day, value]) => {
          const { shift, attendance, initial } = getDay(day)
          const templateId = selectedTemplates[day] ?? shift?.templateId ?? ''
          const shiftChanged =
            value.start !== initial.start || value.end !== initial.end || templateId !== (shift?.templateId ?? '')
          const actualChanged = value.actualStart !== initial.actualStart || value.actualEnd !== initial.actualEnd
          if (!shiftChanged && !actualChanged) return []
          if (shiftChanged && (!value.start || !value.end))
            throw new Error(`${day}: nhập đủ giờ bắt đầu và kết thúc ca`)
          const timestamp = (date: string, time: string, isEnd = false) => {
            try {
              return localTimeToIso(date, time, isEnd)
            } catch {
              throw new Error(`${day}: nhập giờ theo dạng 00:00–23:59; giờ kết thúc có thể là 24:00`)
            }
          }
          const nextIf = (time: string, start: string) => (time <= start ? addDays(day, 1) : day)
          const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
          const startDay =
            value.actualStart && value.start && minuteOfDay(value.actualStart) - minuteOfDay(value.start) < -720
              ? addDays(day, 1)
              : day
          const actualStart = value.actualStart
            ? attendance?.actualStart && value.actualStart === initial.actualStart
              ? new Date(attendance.actualStart).toISOString()
              : timestamp(startDay, value.actualStart)
            : null
          const actualStartDay = actualStart ? dayVN(actualStart) : day
          const endDay =
            value.actualEnd &&
            (value.actualStart || value.start) &&
            value.actualEnd <= (value.actualStart || value.start)
              ? addDays(actualStartDay, 1)
              : actualStartDay
          return [
            {
              day,
              expectedShift: shift
                ? {
                    id: shift.id,
                    startsAt: new Date(shift.startsAt).toISOString(),
                    endsAt: new Date(shift.endsAt).toISOString(),
                    note: shift.note,
                    templateId: shift.templateId ?? null,
                  }
                : null,
              expectedAttendance: attendance
                ? { id: attendance.id, updatedAt: new Date(attendance.updatedAt).toISOString() }
                : null,
              shift: shiftChanged
                ? {
                    startsAt: timestamp(day, value.start),
                    endsAt: timestamp(nextIf(value.end, value.start), value.end, true),
                    templateId: templateId || null,
                  }
                : null,
              attendance: actualChanged
                ? {
                    actualStart,
                    actualEnd: value.actualEnd
                      ? attendance?.actualEnd && value.actualEnd === initial.actualEnd
                        ? new Date(attendance.actualEnd).toISOString()
                        : timestamp(endDay, value.actualEnd, true)
                      : null,
                  }
                : null,
            },
          ]
        })
        if (!entries.length) throw new Error('Chưa có thay đổi để lưu')
        const result = await saveMonthlyTimesheetAction({ employeeId, month, days: entries })
        if (!result.ok) {
          setError(result.error)
          return
        }
        router.refresh()
        onClose()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không thể lưu')
      }
    })
  return (
    <FormDialog
      title={mode === 'edit' ? 'Sửa lịch chấm công' : 'Thêm lịch chấm công'}
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="xl"
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span>Tháng</span>
            <Input
              type="month"
              value={month}
              disabled={!!singleDay}
              onChange={(e) => {
                if (e.target.value)
                  router.push(`/hr/timesheet?month=${e.target.value}&add=${mode === 'edit' ? 'edit' : '1'}`)
              }}
            />
          </label>
          <label className="space-y-1 text-sm">
            <span>Nhân viên CSKH</span>
            <OptionSelect
              ariaLabel="Nhân viên CSKH"
              value={employeeId}
              disabled={!!singleDay}
              onValueChange={(value) => {
                setEmployeeId(value)
                setEdits({})
                setSelectedTemplates({})
              }}
              placeholder="Chọn nhân viên"
              options={employees.map((e) => ({ value: e.id, label: e.fullName }))}
            />
          </label>
        </div>
        {employee && (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[620px] text-sm">
              <thead>
                <tr className="bg-muted text-left">
                  <th className="p-2">Ngày</th>
                  {canEditSchedule && shiftTemplates.length > 0 && <th className="p-2">Mẫu ca</th>}
                  <th className="p-2">Bắt đầu ca</th>
                  <th className="p-2">Kết thúc ca</th>
                  {records && (
                    <>
                      <th className="p-2">Giờ vào</th>
                      <th className="p-2">Giờ ra</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {days.map((day) => {
                  const info = getDay(day)
                  const value = edits[day] ?? info.initial
                  const unavailable =
                    day < employee.startDate ||
                    (!!employee.endDate && day > employee.endDate) ||
                    !!info.leave ||
                    info.dayShifts.length > 1
                  return (
                    <tr key={day} className="border-t">
                      <th className="p-2 text-left font-normal tabular-nums">
                        {day.slice(8)}/{day.slice(5, 7)}
                        {info.leave && <span className="block text-xs text-muted-foreground">Nghỉ</span>}
                        {info.dayShifts.length > 1 && <span className="block text-xs text-destructive">Nhiều ca</span>}
                      </th>
                      {canEditSchedule && shiftTemplates.length > 0 && (
                        <td className="min-w-36 p-1">
                          <select
                            aria-label={`Mẫu ca ${day}`}
                            className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm"
                            value={selectedTemplates[day] ?? info.shift?.templateId ?? ''}
                            disabled={unavailable}
                            onChange={(event) => chooseTemplate(day, event.target.value)}
                          >
                            <option value="">Tự nhập</option>
                            {shiftTemplates.map((template) => (
                              <option key={template.id} value={template.id}>
                                {template.name} · {template.startTime}–{template.endTime}
                              </option>
                            ))}
                          </select>
                        </td>
                      )}
                      {(['start', 'end', ...(records ? ['actualStart', 'actualEnd'] : [])] as (keyof Times)[]).map(
                        (key) => (
                          <td key={key} className="p-1">
                            <Input
                              aria-label={`${key === 'start' ? 'Bắt đầu ca' : key === 'end' ? 'Kết thúc ca' : key === 'actualStart' ? 'Giờ vào' : 'Giờ ra'} ${day}`}
                              type="text"
                              inputMode="text"
                              placeholder="HH:mm"
                              maxLength={5}
                              value={value[key]}
                              disabled={
                                unavailable ||
                                (key.startsWith('actual') ? !canEditAttendance : !canEditSchedule || !!info.attendance)
                              }
                              onChange={(e) => update(day, key, e.target.value)}
                            />
                          </td>
                        ),
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Nhập giờ theo hệ 24 giờ, ví dụ 08:00 hoặc 17:30. Giờ kết thúc trước hoặc bằng giờ bắt đầu được hiểu là sang
          ngày hôm sau; 24:00 là nửa đêm.
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {error.includes('Tăng ca') && (
          <Link className="block text-sm text-primary underline" href={`/hr/overtime?month=${overtimeMonth}`}>
            Xem và sửa tăng ca
          </Link>
        )}
        <Button onClick={submit} disabled={!employeeId || pending}>
          {pending ? 'Đang lưu…' : 'Lưu thay đổi'}
        </Button>
        {onDetails && (
          <Button variant="outline" className="ml-2" onClick={onDetails}>
            Chi tiết / Xóa
          </Button>
        )}
      </div>
    </FormDialog>
  )
}
