'use client'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { EmptyState } from '@/components/list/empty-state'
import { MonthSwitcher } from '@/components/list/month-switcher'
import { PageHeader } from '@/components/list/page-header'
import { SummaryStrip } from '@/components/list/summary-strip'
import { setListParams, useListParam } from '@/components/list/use-list-params'
import { FormDialog } from '@/components/form-dialog'
import { OptionSelect } from '@/components/option-select'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftView } from '@/modules/hr-schedule'
import { ShiftForm } from '@/modules/hr-schedule/ui'
import { buildTimesheet, type TimesheetInput, type TimesheetRow } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'
import { DayDialog } from './day-dialog'
import { formatHours, GROUPS, isSunday, TimesheetCellButton, weekdayShort } from './timesheet-cell'
import { TimesheetMobile } from './timesheet-mobile'

function totalText(row: TimesheetRow, canSeeRecords: boolean): string {
  const { shiftCount, paidMinutes, leaveDays, overtimeMinutes } = row.totals
  if (row.group === 'customer_service')
    return canSeeRecords ? `${shiftCount} ca · ${formatHours(paidMinutes)} giờ` : `${shiftCount} ca`
  return [`nghỉ ${leaveDays}`, overtimeMinutes ? `+${formatHours(overtimeMinutes)}h` : null].filter(Boolean).join(' · ')
}

const LEGEND = [
  ['✓', 'đi làm'],
  ['viền liền', 'đã xếp'],
  ['viền đứt', 'chưa chấm'],
  ['KL, CL, N', 'nghỉ'],
  ['•', 'vào trễ hoặc ra sớm'],
]

export function TimesheetBoard({
  month,
  today,
  employees,
  shifts,
  records,
  leaves,
  workWeekdays,
  canEditSchedule,
  canEditAttendance,
  canAddEmployees,
}: {
  month: string
  today: string
  employees: EmployeeOption[]
  shifts: ShiftView[]
  /** null: người xem chỉ có quyền Lịch. */
  records: AttendanceRecord[] | null
  leaves: TimesheetInput['leaves']
  workWeekdays: TimesheetInput['workWeekdays']
  canEditSchedule: boolean
  canEditAttendance: boolean
  canAddEmployees: boolean
}) {
  const requested = useListParam('group')
  const group = GROUPS.some((g) => g.value === requested) ? requested! : ''
  const [selection, setSelection] = useState<{ employeeId: string; day: string } | null>(null)
  const [adding, setAdding] = useState(false)
  const canSeeRecords = records !== null

  const sheet = useMemo(
    () =>
      buildTimesheet({
        month,
        today,
        employees: employees.filter((e) => !group || e.group === group),
        shifts,
        records,
        leaves,
        workWeekdays,
      }),
    [month, today, group, employees, shifts, records, leaves, workWeekdays],
  )

  const initialDay = sheet.days.includes(today) ? today : sheet.days[0]
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = scroller.current
    const column = box?.querySelector<HTMLElement>('[data-today]')
    // Chừa cột tên đang dính bên trái.
    if (box && column) box.scrollLeft = column.offsetLeft - 160
  }, [month])

  const selectedRow = sheet.rows.find((row) => row.employeeId === selection?.employeeId)
  const selectedCell = selectedRow?.cells.find((cell) => cell.day === selection?.day)
  const selectedEmployee = employees.find((employee) => employee.id === selection?.employeeId)
  const shiftEmployees = employees.filter(
    (e) => e.group === 'customer_service' && (!e.endDate || e.endDate >= sheet.days[0]),
  )

  const { workingToday, missingShifts, leaveDays, paidMinutes } = sheet.summary
  const summary = [
    {
      label: 'Đang làm hôm nay',
      value: workingToday === null ? '–' : String(workingToday),
      unit: workingToday === null ? undefined : 'người',
    },
    ...(canSeeRecords ? [{ label: 'Ca chưa chấm', value: String(missingShifts), unit: 'ca' }] : []),
    { label: 'Ngày nghỉ trong tháng', value: String(leaveDays), unit: 'ngày' },
    ...(canSeeRecords ? [{ label: 'Giờ tính lương', value: formatHours(paidMinutes), unit: 'giờ' }] : []),
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title="Lịch & chấm công"
        action={
          canEditSchedule && employees.length > 0 ? <Button onClick={() => setAdding(true)}>Thêm ca</Button> : undefined
        }
      />
      {employees.length === 0 ? (
        <EmptyState
          title="Chưa có nhân viên"
          action={
            canAddEmployees ? (
              <Link href="/hr" className={buttonVariants()}>
                Thêm nhân viên đầu tiên
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <SummaryStrip items={summary} />
          <div className="flex flex-wrap items-center gap-2">
            <MonthSwitcher month={month} basePath="/hr/timesheet" params={group ? { group } : undefined} />
            <OptionSelect
              ariaLabel="Nhóm nhân viên"
              className="w-56"
              value={group}
              onValueChange={(value) => setListParams({ group: value || null })}
              options={[{ value: '', label: 'Tất cả nhóm' }, ...GROUPS]}
            />
          </div>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {LEGEND.map(([mark, meaning]) => (
              <span key={meaning}>
                <span className="font-semibold text-foreground">{mark}</span> {meaning}
              </span>
            ))}
          </p>
          {sheet.rows.length === 0 ? (
            <EmptyState title="Không có nhân viên làm việc trong tháng này" />
          ) : (
            <>
              <div
                ref={scroller}
                className="relative hidden overflow-x-auto rounded-2xl border border-border/80 bg-card lg:block"
              >
                <table className="w-full border-separate border-spacing-0 text-sm tabular-nums">
                  <thead>
                    <tr className="text-[13px] text-muted-foreground">
                      <th className="sticky left-0 z-10 w-40 min-w-40 bg-card px-3 py-2 text-left font-medium">
                        Nhân viên
                      </th>
                      {sheet.days.map((day) => (
                        <th
                          key={day}
                          data-today={day === today || undefined}
                          aria-current={day === today ? 'date' : undefined}
                          className={cn(
                            'min-w-10 border-t-2 border-transparent px-0.5 py-1 text-center text-xs font-medium',
                            isSunday(day) && 'bg-muted',
                            day === today && 'border-primary text-foreground',
                          )}
                        >
                          <span className="block">{weekdayShort(day)}</span>
                          <span className="block">{Number(day.slice(8))}</span>
                        </th>
                      ))}
                      <th className="sticky right-0 z-10 w-[120px] min-w-[120px] bg-card px-3 py-2 text-right font-medium">
                        Tổng
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {GROUPS.map(({ value, label }) => {
                      const rows = sheet.rows.filter((row) => row.group === value)
                      if (!rows.length) return null
                      return (
                        <Fragment key={value}>
                          <tr>
                            <th
                              colSpan={sheet.days.length + 2}
                              className="border-t border-border/60 px-3 pt-2.5 pb-1 text-left text-xs font-semibold text-muted-foreground"
                            >
                              <span className="sticky left-3">{label}</span>
                            </th>
                          </tr>
                          {rows.map((row) => (
                            <tr key={row.employeeId}>
                              <th className="sticky left-0 z-10 w-40 max-w-40 truncate bg-card px-3 text-left font-medium">
                                {row.fullName}
                              </th>
                              {row.cells.map((cell) => (
                                <td key={cell.day} className={cn('p-0.5', isSunday(cell.day) && 'bg-muted')}>
                                  <TimesheetCellButton
                                    name={row.fullName}
                                    cell={cell}
                                    onSelect={() => setSelection({ employeeId: row.employeeId, day: cell.day })}
                                  />
                                </td>
                              ))}
                              <td className="sticky right-0 z-10 bg-card px-3 text-right text-xs whitespace-nowrap">
                                {totalText(row, canSeeRecords)}
                              </td>
                            </tr>
                          ))}
                        </Fragment>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="text-xs text-muted-foreground">
                      <th className="sticky left-0 z-10 border-t border-border/60 bg-card px-3 py-2 text-left font-medium">
                        Số người làm
                      </th>
                      {sheet.workingPerDay.map((count, i) => (
                        <td key={sheet.days[i]} className="border-t border-border/60 text-center">
                          {count}
                        </td>
                      ))}
                      <td className="sticky right-0 z-10 border-t border-border/60 bg-card" />
                    </tr>
                  </tfoot>
                </table>
              </div>
              <TimesheetMobile
                key={month}
                sheet={sheet}
                initialDay={initialDay}
                onSelect={(employeeId, day) => setSelection({ employeeId, day })}
              />
            </>
          )}
        </>
      )}
      {selectedEmployee && selectedCell && (
        <DayDialog
          key={`${selectedEmployee.id}-${selectedCell.day}`}
          employee={selectedEmployee}
          shiftEmployees={shiftEmployees}
          cell={selectedCell}
          shifts={shifts}
          records={records}
          canEditSchedule={canEditSchedule}
          canEditAttendance={canEditAttendance}
          onClose={() => setSelection(null)}
        />
      )}
      {adding && (
        <FormDialog title="Thêm ca" open onOpenChange={setAdding} size="sm">
          <ShiftForm day={initialDay} employees={shiftEmployees} onDone={() => setAdding(false)} />
        </FormDialog>
      )}
    </div>
  )
}
