'use client'
import { Fragment } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import type { Timesheet, TimesheetCell, TimesheetRow } from '../domain/timesheet'
import { formatHours, STATUS_NAMES, weekdayName } from './timesheet-cell'

/** Màu chấm khớp `DepartmentHeading`. */
const DOTS: Record<string, string> = { housekeeping: 'bg-primary', customer_service: 'bg-amber-500' }

export function CellStatus({ cell }: { cell: TimesheetCell }) {
  const badges = [
    cell.leave && (
      <Badge key="leave" variant="destructive">
        Nghỉ
      </Badge>
    ),
    cell.status === 'missing' && (
      <Badge key="missing" variant="outline">
        Chưa chấm
      </Badge>
    ),
    cell.late && (
      <Badge key="late" variant="destructive">
        Đi trễ
      </Badge>
    ),
    cell.early && (
      <Badge key="early" variant="destructive">
        Về sớm
      </Badge>
    ),
    cell.overtimeMinutes > 0 && <Badge key="overtime">Tăng ca {formatHours(cell.overtimeMinutes)} giờ</Badge>,
    cell.marks.includes('holiday') && <Badge key="holiday">Làm ngày lễ</Badge>,
    cell.marks.includes('variance') && (
      <Badge key="variance" variant="outline">
        Lệch giờ
      </Badge>
    ),
  ].filter(Boolean)
  if (badges.length) return <span className="flex flex-wrap gap-1">{badges}</span>
  // Ngày bình thường chỉ ghi chữ mờ để các ngày bất thường nổi lên.
  const text =
    cell.status === 'recorded' && cell.shifts.length ? 'Đủ công' : STATUS_NAMES[cell.status].replace(/^./, upper)
  return <span className="text-muted-foreground">{text}</span>
}
const upper = (letter: string) => letter.toUpperCase()

/** Chế độ Dòng: gom theo ngày, mỗi người một dòng. */
export function TimesheetList({
  sheet,
  visible,
  actual,
  canSeeRecords,
  onSelect,
}: {
  sheet: Timesheet
  visible: (row: TimesheetRow, cell: TimesheetCell) => boolean
  actual: (employeeId: string, day: string) => string
  canSeeRecords: boolean
  onSelect: (employeeId: string, day: string) => void
}) {
  // Chỉ lọc buồng phòng thì không có ca: ẩn các cột luôn trống.
  const hasShifts = sheet.rows.some((row) => row.group === 'customer_service')
  const showTimes = hasShifts && canSeeRecords
  const columns = 3 + (hasShifts ? 1 : 0) + (showTimes ? 2 : 0)
  return (
    <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
      <table className="w-full text-left text-sm">
        <thead className="text-[13px] text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium">Nhân viên</th>
            {hasShifts && <th className="px-3 py-2.5 font-medium">Ca</th>}
            {showTimes && <th className="px-3 py-2.5 font-medium">Giờ vào – ra</th>}
            <th className="px-3 py-2.5 font-medium">Trạng thái</th>
            {showTimes && <th className="px-3 py-2.5 text-right font-medium">Giờ tính lương</th>}
            <th className="w-px whitespace-nowrap px-3 py-2.5" aria-label="Thao tác" />
          </tr>
        </thead>
        <tbody>
          {sheet.days.map((day, i) => {
            const rows = sheet.rows.filter((row) => visible(row, row.cells[i]))
            if (!rows.length) return null
            return (
              <Fragment key={day}>
                <tr className="border-t border-border bg-muted">
                  <th colSpan={columns} scope="colgroup" className="px-4 py-1.5 font-semibold">
                    {weekdayName(day)}, {formatDateVN(day)}
                  </th>
                </tr>
                {rows.map((row) => {
                  const cell = row.cells[i]
                  return (
                    <tr key={row.employeeId} className="border-t border-border/60 hover:bg-muted/40">
                      <td className="px-4 py-1.5 whitespace-nowrap">
                        <span className="flex items-center gap-2">
                          <span
                            aria-hidden
                            className={cn('size-2 shrink-0 rounded-full', DOTS[row.group] ?? 'bg-muted-foreground')}
                          />
                          {row.fullName}
                        </span>
                      </td>
                      {hasShifts && (
                        <td className="px-3 py-1.5 whitespace-nowrap tabular-nums">
                          {cell.shifts.map((s) => `${s.start}–${s.end}`).join(', ') || '–'}
                        </td>
                      )}
                      {showTimes && (
                        <td className="px-3 py-1.5 whitespace-nowrap tabular-nums">
                          {actual(row.employeeId, day) || '–'}
                        </td>
                      )}
                      <td className="px-3 py-1.5">
                        <CellStatus cell={cell} />
                      </td>
                      {showTimes && (
                        <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">
                          {cell.paidMinutes ? `${formatHours(cell.paidMinutes)} giờ` : '–'}
                        </td>
                      )}
                      <td className="px-3 py-1.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Sửa ${row.fullName} ngày ${formatDateVN(day)}`}
                          onClick={() => onSelect(row.employeeId, day)}
                        >
                          Sửa
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
