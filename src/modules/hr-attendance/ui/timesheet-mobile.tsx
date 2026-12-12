'use client'
import { useEffect, useRef, useState } from 'react'
import { CaretLeftIcon as ChevronLeft, CaretRightIcon as ChevronRight } from '@phosphor-icons/react/ssr'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import type { Timesheet, TimesheetCell } from '../domain/timesheet'
import { formatHours, STATUS_NAMES, weekdayName, weekdayShort } from './timesheet-cell'

const LEAVE_TEXT = { paid: 'Nghỉ có lương', unpaid: 'Nghỉ không lương', unknown: 'Nghỉ' } as const
const capitalize = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}`

function summarize(cell: TimesheetCell): { main: string; detail: string } {
  const shifts = cell.shifts.map((s) => `${s.start}–${s.end}`).join(', ')
  const status = cell.status === 'leave' && cell.leave ? LEAVE_TEXT[cell.leave] : capitalize(STATUS_NAMES[cell.status])
  const detail = [
    shifts ? status : null,
    cell.lateOrEarly ? 'vào trễ hoặc ra sớm' : null,
    cell.overtimeMinutes ? `tăng ca ${formatHours(cell.overtimeMinutes)} giờ` : null,
    cell.marks.includes('holiday') ? 'đi làm lễ' : null,
    cell.marks.includes('variance') ? 'lệch giờ' : null,
    cell.continuesUntil ? `ca hôm trước đến ${cell.continuesUntil}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  return { main: shifts || status, detail }
}

/** Dưới `lg`: chọn một ngày rồi xem từng người của ngày đó. */
export function TimesheetMobile({
  sheet,
  initialDay,
  onSelect,
}: {
  sheet: Timesheet
  initialDay: string
  onSelect: (employeeId: string, day: string) => void
}) {
  const [day, setDay] = useState(initialDay)
  const index = Math.max(0, sheet.days.indexOf(day))
  const selected = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    selected.current?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [day])
  return (
    <div className="space-y-3 lg:hidden">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Ngày trước"
          disabled={index === 0}
          onClick={() => setDay(sheet.days[index - 1])}
        >
          <ChevronLeft />
        </Button>
        <strong className="text-sm tabular-nums">
          {weekdayName(sheet.days[index])} {formatDateVN(sheet.days[index]).slice(0, 5)}
        </strong>
        <Button
          variant="outline"
          size="icon"
          aria-label="Ngày sau"
          disabled={index === sheet.days.length - 1}
          onClick={() => setDay(sheet.days[index + 1])}
        >
          <ChevronRight />
        </Button>
      </div>
      <div className="flex gap-1 overflow-x-auto pb-1">
        {sheet.days.map((value, i) => (
          <button
            key={value}
            ref={i === index ? selected : undefined}
            type="button"
            aria-pressed={i === index}
            aria-label={formatDateVN(value)}
            onClick={() => setDay(value)}
            className={cn(
              'flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-lg border text-xs tabular-nums',
              i === index ? 'border-primary bg-primary/10 font-semibold text-primary' : 'border-border/80 bg-card',
            )}
          >
            <span>{weekdayShort(value)}</span>
            <span>{i + 1}</span>
          </button>
        ))}
      </div>
      <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/80 bg-card">
        {sheet.rows
          .filter((row) => row.cells[index].status !== 'outside' || row.cells[index].stray)
          .map((row) => {
            const { main, detail } = summarize(row.cells[index])
            return (
              <li key={row.employeeId}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-start justify-between gap-3 px-4 py-2.5 text-left text-sm"
                  onClick={() => onSelect(row.employeeId, sheet.days[index])}
                >
                  <span className="font-medium">{row.fullName}</span>
                  <span className="text-right tabular-nums">
                    {main}
                    {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
                  </span>
                </button>
              </li>
            )
          })}
      </ul>
    </div>
  )
}
