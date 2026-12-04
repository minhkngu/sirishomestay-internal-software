'use client'
import { Moon } from 'lucide-react'
import { formatDateVN } from '@/domain/dates'
import { EMPLOYEE_GROUPS } from '@/domain/hr-labels'
import { cn } from '@/lib/utils'
import type { TimesheetCell, TimesheetStatus } from '../domain/timesheet'

export const GROUPS = EMPLOYEE_GROUPS
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']
const SHORT_WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
const weekdayIndex = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay()
export const isSunday = (day: string) => weekdayIndex(day) === 0
export const weekdayName = (day: string) => WEEKDAYS[weekdayIndex(day)]
export const weekdayShort = (day: string) => SHORT_WEEKDAYS[weekdayIndex(day)]
export const formatHours = (minutes: number) => (minutes / 60).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
/** "08:00" → "08", "08:30" giữ nguyên. */
const shortTime = (time: string) => (time.endsWith(':00') ? time.slice(0, 2) : time)

export const LEAVE_CODES = { paid: 'CL', unpaid: 'KL', unknown: 'N' } as const
const LEAVE_NAMES = { paid: 'nghỉ có lương', unpaid: 'nghỉ không lương', unknown: 'nghỉ' } as const
export const STATUS_NAMES: Record<TimesheetStatus, string> = {
  outside: 'ngoài thời gian làm việc',
  off: 'không làm',
  default: 'đi làm',
  planned: 'đã xếp',
  recorded: 'đã ghi',
  missing: 'chưa chấm',
  leave: 'nghỉ',
}

/** Nhãn trên thẻ lịch: có phát sinh thì nói rõ là gì thay vì "đã ghi". */
export function statusText(cell: TimesheetCell): string {
  const extras = [
    cell.overtimeMinutes ? `Tăng ca ${formatHours(cell.overtimeMinutes)} giờ` : null,
    cell.marks.includes('holiday') ? 'Làm ngày lễ' : null,
    cell.marks.includes('variance') ? 'Lệch giờ' : null,
  ].filter(Boolean)
  return cell.status === 'recorded' && extras.length ? extras.join(', ') : STATUS_NAMES[cell.status]
}

/** Tên đọc cho trình đọc màn hình, ví dụ "Mẫu B, thứ Tư 04/11, ca 08:00–16:00, đã ghi". */
export function describeCell(name: string, cell: TimesheetCell): string {
  const weekday = weekdayName(cell.day)
  return [
    name,
    `${weekday[0].toLowerCase()}${weekday.slice(1)} ${formatDateVN(cell.day).slice(0, 5)}`,
    ...cell.shifts.map((s) => `ca ${s.start}–${s.end}`),
    cell.leave ? LEAVE_NAMES[cell.leave] : null,
    cell.status === 'leave' ? null : STATUS_NAMES[cell.status],
    cell.stray ? 'còn ca hoặc công đã ghi' : null,
    cell.lateOrEarly ? 'vào trễ hoặc ra sớm' : null,
    cell.overtimeMinutes ? `tăng ca ${formatHours(cell.overtimeMinutes)} giờ` : null,
    cell.marks.includes('holiday') ? 'đi làm lễ' : null,
    cell.marks.includes('variance') ? 'lệch giờ' : null,
    cell.continuesUntil ? `ca hôm trước đến ${cell.continuesUntil}` : null,
  ]
    .filter(Boolean)
    .join(', ')
}

const STYLES: Record<TimesheetStatus, string> = {
  outside: '',
  off: 'text-muted-foreground',
  default: 'bg-secondary text-accent-foreground',
  recorded: 'bg-secondary text-accent-foreground',
  planned: 'border border-primary bg-card text-foreground',
  missing: 'border border-dashed border-amber-600 text-amber-900 dark:text-amber-200',
  leave: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
}

function CellBody({ cell }: { cell: TimesheetCell }) {
  const [shift] = cell.shifts
  const marks = [
    cell.overtimeMinutes ? `+${formatHours(cell.overtimeMinutes)}h` : null,
    cell.marks.includes('holiday') ? 'Lễ' : null,
    cell.marks.includes('variance') ? 'Lệch' : null,
    cell.shifts.length > 1 ? `+${cell.shifts.length - 1}` : null,
  ].filter(Boolean)
  const showShift = shift && cell.status !== 'leave'
  // Đi làm lễ hay lệch giờ đã có chữ riêng nên không kèm ✓, trừ khi còn tăng ca.
  const worked =
    cell.status === 'default' ||
    (cell.status === 'recorded' && !shift && (!cell.marks.length || cell.overtimeMinutes > 0))
  return (
    <>
      {cell.status === 'leave' && cell.leave && <span className="font-semibold">{LEAVE_CODES[cell.leave]}</span>}
      {showShift && (
        <>
          <span>{shortTime(shift.start)}</span>
          <span>{shortTime(shift.end)}</span>
        </>
      )}
      {worked && <span className="font-semibold">✓</span>}
      {cell.status === 'off' && <span>–</span>}
      {marks.length > 0 && <span className="text-[10px] font-semibold">{marks.join(' ')}</span>}
      {!showShift && cell.continuesUntil && (
        <span className="text-[9px] text-muted-foreground">đến {shortTime(cell.continuesUntil)}</span>
      )}
    </>
  )
}

export function TimesheetCellButton({
  name,
  cell,
  onSelect,
}: {
  name: string
  cell: TimesheetCell
  onSelect: () => void
}) {
  if (cell.status === 'outside' && !cell.stray) return null
  const label = describeCell(name, cell)
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={label}
      title={label}
      className={cn(
        'relative flex h-10 w-full min-w-9 flex-col items-center justify-center rounded-md text-xs leading-tight tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        STYLES[cell.status],
      )}
    >
      {cell.stray ? <span className="font-semibold text-destructive">!</span> : <CellBody cell={cell} />}
      {cell.lateOrEarly && (
        <span aria-hidden className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-amber-600" />
      )}
      {cell.shifts.some((s) => s.overnight) && <Moon aria-hidden className="absolute top-0.5 left-0.5 size-2.5" />}
    </button>
  )
}
