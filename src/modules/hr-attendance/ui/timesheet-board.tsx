'use client'
import { toolbarSelect } from '@/components/list/toolbar-style'
import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTableFilter } from '@/components/list/table-filter'
import { EmptyState } from '@/components/list/empty-state'
import { MonthSwitcher } from '@/components/list/month-switcher'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { setListParams, useListParam } from '@/components/list/use-list-params'
import { OptionSelect } from '@/components/option-select'
import { FormDialog } from '@/components/form-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftTemplateOption, ShiftView } from '@/modules/hr-schedule'
import { ScheduleNoticeButton, ShiftForm } from '@/modules/hr-schedule/ui'
import { moveShiftAction } from '@/modules/hr-schedule/actions'
import { buildTimesheet, type TimesheetInput } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'
import { DayDialog } from './day-dialog'
import { MonthlyEntry } from './monthly-entry'
import { AttendanceImportDialog } from './attendance-import-dialog'
import { formatHours, GROUPS } from './timesheet-cell'
import { TimesheetViews } from './timesheet-views'

export function TimesheetBoard({
  month,
  today,
  employees,
  shifts,
  records,
  leaves,
  workWeekdays,
  shiftTemplates,
  canEditSchedule,
  canEditAttendance,
  canAddEmployees,
}: {
  month: string
  today: string
  employees: EmployeeOption[]
  shifts: ShiftView[]
  records: AttendanceRecord[] | null
  leaves: TimesheetInput['leaves']
  workWeekdays: TimesheetInput['workWeekdays']
  shiftTemplates: ShiftTemplateOption[]
  canEditSchedule: boolean
  canEditAttendance: boolean
  canAddEmployees: boolean
}) {
  const requested = useListParam('group')
  const addParam = useListParam('add')
  // Đường dẫn từ Ngày nghỉ, Tăng ca mở thẳng chi tiết của một người trong một ngày.
  const linkedEmployee = useListParam('employee')
  const linkedDay = useListParam('day')
  const linked = linkedEmployee && linkedDay?.startsWith(month) ? { employeeId: linkedEmployee, day: linkedDay } : null
  const group = GROUPS.some((g) => g.value === requested) ? requested! : ''
  const [selection, setSelection] = useState<{ employeeId: string; day: string } | null>(linked)
  const [details, setDetails] = useState(Boolean(linked))
  const [shiftDay, setShiftDay] = useState<string | null>(null)
  const [shiftError, setShiftError] = useState('')
  const [moving, startMoving] = useTransition()
  const router = useRouter()
  const [adding, setAdding] = useState<'add' | 'edit' | null>(
    addParam === 'edit' ? 'edit' : addParam === '1' ? 'add' : null,
  )
  const [mode, setMode] = useState<'calendar' | 'list'>('calendar')
  const [employeeFilter, setEmployeeFilter] = useState('')
  const { filtered: filteredEmployees, controls } = useTableFilter(
    employees,
    [
      { id: 'employee', label: 'Nhân viên', value: (employee) => employee.fullName },
      {
        id: 'group',
        label: 'Bộ phận',
        value: (employee) => GROUPS.find((group) => group.value === employee.group)?.label,
      },
      { id: 'start', label: 'Ngày vào làm', type: 'date', value: (employee) => employee.startDate },
      { id: 'end', label: 'Ngày nghỉ việc', type: 'date', value: (employee) => employee.endDate },
    ],
    { compact: true },
  )
  const sheet = useMemo(
    () =>
      buildTimesheet({
        month,
        today,
        employees: filteredEmployees.filter(
          (e) => (!group || e.group === group) && (!employeeFilter || e.id === employeeFilter),
        ),
        shifts,
        records,
        leaves,
        workWeekdays,
      }),
    [month, today, filteredEmployees, group, employeeFilter, shifts, records, leaves, workWeekdays],
  )
  const selectedRow = sheet.rows.find((row) => row.employeeId === selection?.employeeId)
  const selectedCell = selectedRow?.cells.find((cell) => cell.day === selection?.day)
  const selectedEmployee = employees.find((employee) => employee.id === selection?.employeeId)
  const shiftEmployees = employees.filter(
    (e) => e.group === 'customer_service' && (!e.endDate || e.endDate >= sheet.days[0]),
  )
  const moveShift = (shift: ShiftView, day: string, employeeId: string) => {
    setShiftError('')
    startMoving(async () => {
      const result = await moveShiftAction({
        id: shift.id,
        employeeId,
        day,
        expectedEmployeeId: shift.employeeId,
        expectedStartsAt: shift.startsAt,
        expectedEndsAt: shift.endsAt,
      })
      if (!result.ok) {
        setShiftError(result.error)
        router.refresh()
        return
      }
      router.refresh()
    })
  }
  const { workingToday, missingShifts, leaveDays, paidMinutes } = sheet.summary
  const summary = [
    {
      label: 'Đang làm hôm nay',
      value: workingToday === null ? '–' : String(workingToday),
      unit: workingToday === null ? undefined : 'người',
    },
    ...(records ? [{ label: 'Ca chưa chấm', value: String(missingShifts), unit: 'ca' }] : []),
    { label: 'Ngày nghỉ trong tháng', value: String(leaveDays), unit: 'ngày' },
    ...(records ? [{ label: 'Giờ tính lương', value: formatHours(paidMinutes), unit: 'giờ' }] : []),
  ]
  return (
    <div className="space-y-4">
      <PageHeader
        addMenu
        title="Lịch & chấm công"
        action={
          (canEditSchedule || canEditAttendance) && shiftEmployees.length > 0 ? (
            <>
              {canEditSchedule && (
                <Button variant="outline" onClick={() => setShiftDay(today.startsWith(month) ? today : `${month}-01`)}>
                  Thêm ca làm việc
                </Button>
              )}
              {canEditSchedule && (
                <ScheduleNoticeButton
                  month={month}
                  employeeCount={new Set(shifts.map((shift) => shift.employeeId)).size}
                  shiftCount={shifts.length}
                />
              )}
              {canEditAttendance && <AttendanceImportDialog />}
              <Button onClick={() => setAdding('add')}>Thêm lịch chấm công</Button>
            </>
          ) : undefined
        }
      />
      {employees.length === 0 ? (
        <EmptyState
          title="Chưa có nhân viên"
          action={
            canAddEmployees ? (
              <Link prefetch={false} href="/hr" className={buttonVariants()}>
                Thêm nhân viên đầu tiên
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <SummaryStrip items={summary} />
          <div className="flex flex-wrap items-center gap-1 border-b border-border/80 pb-2">
            <MonthSwitcher month={month} basePath="/hr/timesheet" params={group ? { group } : undefined} />
            <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
            {/* Điện thoại: bộ lọc nằm một hàng vuốt ngang. */}
            <div data-filters className="contents">
              {controls}
              <OptionSelect
                ariaLabel="Nhóm nhân viên"
                className={toolbarSelect}
                value={group}
                onValueChange={(value) => {
                  setListParams({ group: value || null })
                  setEmployeeFilter('')
                }}
                options={[{ value: '', label: 'Tất cả nhóm' }, ...GROUPS]}
              />
              <OptionSelect
                ariaLabel="Nhân viên"
                className={toolbarSelect}
                value={employeeFilter}
                onValueChange={setEmployeeFilter}
                options={[
                  { value: '', label: 'Tất cả nhân viên' },
                  ...employees
                    .filter((e) => !group || e.group === group)
                    .map((e) => ({ value: e.id, label: e.fullName })),
                ]}
              />
            </div>
            <div
              role="group"
              aria-label="Chế độ hiển thị"
              className="ml-auto inline-flex rounded-lg bg-muted/70 p-0.5 max-md:hidden"
            >
              {(
                [
                  ['calendar', 'Lịch tháng'],
                  ['list', 'Dòng'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={mode === value}
                  onClick={() => setMode(value)}
                  className={`h-7 rounded-md px-3 text-[13px] font-medium transition-colors ${
                    mode === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {mode === 'calendar' && (
            <p className="text-xs text-muted-foreground max-md:hidden">
              Bấm thẻ ca để sửa giờ, công hoặc đổi người. Kéo thẻ sang ngày khác để chuyển ca.
            </p>
          )}
          {shiftError && (
            <p role="alert" className="text-sm text-destructive">
              {shiftError}
            </p>
          )}
          {sheet.rows.length ? (
            <TimesheetViews
              sheet={sheet}
              today={today}
              mode={mode}
              records={records}
              shifts={shifts}
              employees={shiftEmployees}
              canEditSchedule={canEditSchedule && shiftEmployees.length > 0 && group !== 'housekeeping'}
              pending={moving}
              onAdd={setShiftDay}
              onMove={moveShift}
              canEditAttendance={canEditAttendance}
              shiftTemplates={shiftTemplates}
              onSelect={(employeeId, day) => {
                setDetails(false)
                setSelection({ employeeId, day })
              }}
            />
          ) : (
            <EmptyState title="Không có nhân viên làm việc trong tháng này" />
          )}
        </>
      )}
      {selectedEmployee &&
        selectedCell &&
        (selectedEmployee.group !== 'customer_service' || details || (!canEditSchedule && !canEditAttendance)) && (
          <DayDialog
            key={`${selectedEmployee.id}-${selectedCell.day}`}
            employee={selectedEmployee}
            shiftEmployees={shiftEmployees}
            shiftTemplates={shiftTemplates}
            cell={selectedCell}
            shifts={shifts}
            records={records}
            canEditSchedule={canEditSchedule}
            canEditAttendance={canEditAttendance}
            onClose={() => setSelection(null)}
          />
        )}
      {selectedEmployee &&
        selectedCell &&
        selectedEmployee.group === 'customer_service' &&
        !details &&
        (canEditSchedule || canEditAttendance) && (
          <MonthlyEntry
            key={`${selectedEmployee.id}-${selectedCell.day}`}
            month={month}
            mode="edit"
            singleDay={selectedCell.day}
            initialEmployeeId={selectedEmployee.id}
            employees={
              shiftEmployees.some((employee) => employee.id === selectedEmployee.id)
                ? shiftEmployees
                : [...shiftEmployees, selectedEmployee]
            }
            shifts={shifts}
            records={records}
            leaves={leaves}
            shiftTemplates={shiftTemplates}
            canEditSchedule={canEditSchedule}
            canEditAttendance={canEditAttendance}
            onDetails={() => setDetails(true)}
            onClose={() => setSelection(null)}
          />
        )}
      {adding && (
        <MonthlyEntry
          month={month}
          mode={adding}
          initialEmployeeId={employeeFilter}
          employees={shiftEmployees}
          shifts={shifts}
          records={records}
          leaves={leaves}
          shiftTemplates={shiftTemplates}
          canEditSchedule={canEditSchedule}
          canEditAttendance={canEditAttendance}
          onClose={() => {
            setAdding(null)
            setListParams({ add: null })
          }}
        />
      )}
      {shiftDay && (
        <FormDialog
          title="Thêm ca làm việc"
          open
          onOpenChange={(open) => {
            if (!open) setShiftDay(null)
          }}
          size="sm"
        >
          <ShiftForm
            day={shiftDay}
            employees={shiftEmployees}
            templates={shiftTemplates}
            onDone={() => setShiftDay(null)}
          />
        </FormDialog>
      )}
    </div>
  )
}
