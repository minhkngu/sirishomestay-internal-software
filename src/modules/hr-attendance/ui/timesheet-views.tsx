'use client'
import type { Timesheet, TimesheetCell, TimesheetRow } from '../domain/timesheet'
import { formatHours } from './timesheet-cell'
import { timeVN } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftTemplateOption, ShiftView } from '@/modules/hr-schedule'
import { ShiftCalendar } from './shift-calendar'
import { TimesheetList } from './timesheet-list'
import { TimesheetMobile } from './timesheet-mobile'

export function TimesheetViews({
  sheet,
  today,
  mode,
  records,
  onSelect,
  canEditAttendance,
  shiftTemplates,
  shifts,
  employees,
  canEditSchedule,
  pending,
  onAdd,
  onMove,
}: {
  sheet: Timesheet
  today: string
  mode: 'calendar' | 'list'
  records: AttendanceRecord[] | null
  onSelect: (employeeId: string, day: string) => void
  canEditAttendance: boolean
  shiftTemplates: ShiftTemplateOption[]
  shifts: ShiftView[]
  employees: EmployeeOption[]
  canEditSchedule: boolean
  pending: boolean
  onAdd: (day: string) => void
  onMove: (shift: ShiftView, day: string, employeeId: string) => void
}) {
  const visible = (row: TimesheetRow, cell: TimesheetCell) =>
    cell.stray ||
    (!['outside', 'off'].includes(cell.status) && !(row.group === 'customer_service' && cell.status === 'leave'))
  const canSeeRecords = records !== null
  const actual = (employeeId: string, day: string) => {
    const record = records?.find((r) => r.employeeId === employeeId && r.day === day && r.kind === 'shift')
    if (!record || (!record.actualStart && !record.actualEnd)) return ''
    return `${record.actualStart ? timeVN(record.actualStart) : '…'}–${record.actualEnd ? timeVN(record.actualEnd) : '…'}`
  }
  return (
    <div className="space-y-4">
      {canSeeRecords && sheet.rows.some((row) => row.group === 'customer_service') && (
        <div className="overflow-x-auto rounded-xl border max-md:hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left">
              <tr>
                <th className="p-2">Nhân viên</th>
                <th className="p-2">Giờ làm thực tế</th>
                <th className="p-2">Đi trễ</th>
                <th className="p-2">Về sớm</th>
              </tr>
            </thead>
            <tbody>
              {sheet.rows
                .filter((r) => r.group === 'customer_service')
                .map((row) => (
                  <tr key={row.employeeId} className="border-t">
                    <td className="p-2">{row.fullName}</td>
                    <td className="p-2">{formatHours(row.totals.workedMinutes)} giờ</td>
                    <td className="p-2">{row.totals.lateDays} ngày</td>
                    <td className="p-2">{row.totals.earlyDays} ngày</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      <TimesheetMobile
        sheet={sheet}
        today={today}
        actual={actual}
        shifts={shifts}
        employees={employees}
        records={records}
        shiftTemplates={shiftTemplates}
        canEdit={canEditSchedule}
        canEditAttendance={canEditAttendance}
        pending={pending}
        onAdd={onAdd}
        onMove={onMove}
        onSelect={onSelect}
      />
      {/* Tổng theo người, bản điện thoại: đặt dưới danh sách của ngày. */}
      {canSeeRecords && sheet.rows.some((row) => row.group === 'customer_service') && (
        <section aria-label="Cả tháng" className="space-y-1.5 md:hidden">
          <h2 className="px-1 text-sm font-semibold">Cả tháng</h2>
          <dl className="overflow-hidden rounded-2xl border border-border/80 bg-card text-sm">
            {sheet.rows
              .filter((r) => r.group === 'customer_service')
              .map((row) => (
                <div
                  key={row.employeeId}
                  className="flex items-center justify-between gap-3 border-t border-border/60 px-4 py-2.5 first:border-t-0"
                >
                  <dt>{row.fullName}</dt>
                  <dd className="text-right text-muted-foreground tabular-nums">
                    {formatHours(row.totals.workedMinutes)} giờ · trễ {row.totals.lateDays} · sớm {row.totals.earlyDays}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      )}
      <div className="max-md:hidden">
        {mode === 'calendar' ? (
          <ShiftCalendar
            sheet={sheet}
            shifts={shifts}
            employees={employees}
            canEdit={canEditSchedule}
            pending={pending}
            onSelect={onSelect}
            onAdd={onAdd}
            onMove={onMove}
            visible={visible}
            actual={actual}
            records={records}
            canEditAttendance={canEditAttendance}
            shiftTemplates={shiftTemplates}
          />
        ) : (
          <TimesheetList
            sheet={sheet}
            visible={visible}
            actual={actual}
            canSeeRecords={canSeeRecords}
            onSelect={onSelect}
          />
        )}
      </div>
    </div>
  )
}
