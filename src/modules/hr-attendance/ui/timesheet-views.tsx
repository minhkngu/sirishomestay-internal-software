'use client'
import { formatDateVN } from '@/domain/dates'
import type { Timesheet, TimesheetCell, TimesheetRow } from '../domain/timesheet'
import { formatHours, STATUS_NAMES, weekdayShort } from './timesheet-cell'
import { timeVN } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftView } from '@/modules/hr-schedule'
import { ShiftCalendar } from './shift-calendar'

export function TimesheetViews({
  sheet,
  mode,
  records,
  onSelect,
  shifts,
  employees,
  canEditSchedule,
  pending,
  onAdd,
  onMove,
}: {
  sheet: Timesheet
  mode: 'calendar' | 'list'
  records: AttendanceRecord[] | null
  onSelect: (employeeId: string, day: string) => void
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
        <div className="overflow-x-auto rounded-xl border">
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
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="p-3">Ngày</th>
                <th className="p-3">Nhân viên</th>
                <th className="p-3">Ca / trạng thái</th>
                <th className="p-3">Chấm công</th>
              </tr>
            </thead>
            <tbody>
              {sheet.days.flatMap((day, i) =>
                sheet.rows
                  .filter((row) => visible(row, row.cells[i]))
                  .map((row) => {
                    const cell = row.cells[i]
                    return (
                      <tr key={`${day}-${row.employeeId}`} className="border-t">
                        <td className="p-3">
                          {weekdayShort(day)} {formatDateVN(day)}
                        </td>
                        <td className="p-3">{row.fullName}</td>
                        <td className="p-3">
                          {cell.shifts.map((s) => `${s.start}–${s.end}`).join(', ') || STATUS_NAMES[cell.status]}
                        </td>
                        <td className="p-3">
                          {actual(row.employeeId, day) ||
                            (cell.lateOrEarly ? 'Đi trễ / về sớm' : STATUS_NAMES[cell.status])}
                          {cell.lateOrEarly && ' · Đi trễ / về sớm'}{' '}
                          <button
                            type="button"
                            className="ml-2 text-primary underline"
                            onClick={() => onSelect(row.employeeId, day)}
                          >
                            Sửa
                          </button>
                        </td>
                      </tr>
                    )
                  }),
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
