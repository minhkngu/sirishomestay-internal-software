'use client'
import { useEffect, useRef, useState, type TouchEvent } from 'react'
import {
  CaretLeftIcon as ChevronLeft,
  CaretRightIcon as ChevronRight,
  PlusIcon as Plus,
} from '@phosphor-icons/react/ssr'
import { DepartmentHeading } from '@/components/department-heading'
import { Button } from '@/components/ui/button'
import { formatDateVN } from '@/domain/dates'
import { cn } from '@/lib/utils'
import type { EmployeeOption } from '@/modules/hr'
import type { ShiftTemplateOption, ShiftView } from '@/modules/hr-schedule'
import type { Timesheet, TimesheetCell } from '../domain/timesheet'
import type { AttendanceRecord } from '../index'
import { AttendanceQuickDialog } from './attendance-quick-dialog'
import { formatHours, GROUPS, weekdayName, weekdayShort } from './timesheet-cell'
import { CellStatus } from './timesheet-list'

/** Trên điện thoại: chọn một ngày (bấm hoặc vuốt ngang danh sách) rồi xem từng người của ngày đó. */
export function TimesheetMobile({
  sheet,
  today,
  actual,
  shifts,
  employees,
  records,
  shiftTemplates,
  canEdit,
  canEditAttendance,
  pending,
  onAdd,
  onMove,
  onSelect,
}: {
  sheet: Timesheet
  today: string
  actual: (employeeId: string, day: string) => string
  shifts: ShiftView[]
  employees: EmployeeOption[]
  records: AttendanceRecord[] | null
  shiftTemplates: ShiftTemplateOption[]
  canEdit: boolean
  canEditAttendance: boolean
  pending: boolean
  onAdd: (day: string) => void
  onMove: (shift: ShiftView, day: string, employeeId: string) => void
  onSelect: (employeeId: string, day: string) => void
}) {
  const [picked, setDay] = useState('')
  const [editing, setEditing] = useState<ShiftView | null>(null)
  // Đổi tháng thì quay về hôm nay, hoặc ngày đầu tháng.
  const day = sheet.days.includes(picked) ? picked : sheet.days.includes(today) ? today : sheet.days[0]
  const index = sheet.days.indexOf(day)
  const strip = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    // Chỉ cuộn dải ngày, không kéo cả trang theo.
    const box = strip.current
    const chip = box?.children[index] as HTMLElement | undefined
    if (box && chip) box.scrollLeft = chip.offsetLeft - box.offsetLeft - (box.clientWidth - chip.clientWidth) / 2
  }, [index])
  const go = (step: number) => {
    const next = sheet.days[index + step]
    if (next) setDay(next)
  }
  // Giống bấm thẻ ca trên lịch: ngày có đúng một ca thì sửa nhanh (được đổi người).
  const open = (employeeId: string, cell: TimesheetCell) => {
    const only = canEditAttendance && records !== null && cell.shifts.length === 1 ? cell.shifts[0] : undefined
    const shift = only && shifts.find((s) => s.id === only.id)
    if (shift) setEditing(shift)
    else onSelect(employeeId, day)
  }
  const onTouchEnd = (e: TouchEvent) => {
    if (!touch.current) return
    const dx = e.changedTouches[0].clientX - touch.current.x
    const dy = e.changedTouches[0].clientY - touch.current.y
    touch.current = null
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
  }
  const sections = GROUPS.map((group) => {
    const rows = sheet.rows.filter((row) => row.group === group.value)
    return {
      ...group,
      working: rows.filter((row) => row.cells[index].stray || !['outside', 'off'].includes(row.cells[index].status)),
      off: rows.filter((row) => row.cells[index].status === 'off' && !row.cells[index].stray),
    }
  }).filter((section) => section.working.length + section.off.length > 0)

  const list = (
    <div
      className="space-y-3 md:hidden"
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={onTouchEnd}
    >
      <div
        ref={strip}
        className="relative flex gap-1.5 overflow-x-auto [scrollbar-width:none]"
        // Vuốt dải ngày là để cuộn, không đổi ngày.
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
      >
        {sheet.days.map((value, i) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === day}
            aria-label={formatDateVN(value)}
            onClick={() => setDay(value)}
            className={cn(
              'flex h-14 w-11 shrink-0 flex-col items-center justify-center rounded-2xl text-xs tabular-nums',
              value === day
                ? 'bg-primary font-semibold text-primary-foreground'
                : value === today
                  ? 'bg-primary/10 text-primary'
                  : 'bg-card text-foreground',
            )}
          >
            <span className={value === day ? '' : 'text-muted-foreground'}>{weekdayShort(value)}</span>
            <span className="text-base">{i + 1}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="icon" aria-label="Ngày trước" disabled={index === 0} onClick={() => go(-1)}>
          <ChevronLeft />
        </Button>
        <strong className="text-base tabular-nums">
          {weekdayName(day)}, {formatDateVN(day).slice(0, 5)}
        </strong>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Ngày sau"
          disabled={index === sheet.days.length - 1}
          onClick={() => go(1)}
        >
          <ChevronRight />
        </Button>
      </div>
      {sections.map((section) => (
        <section key={section.value} aria-label={section.label} className="space-y-1.5">
          <h2 className="px-1 text-sm">
            <DepartmentHeading group={section.value} label={section.label} count={section.working.length} />
          </h2>
          <ul className="overflow-hidden rounded-2xl border border-border/80 bg-card">
            {section.working.map((row) => {
              const cell = row.cells[index]
              const shifts = cell.shifts.map((s) => `${s.start}–${s.end}`).join(', ')
              const recorded = actual(row.employeeId, day)
              return (
                <li key={row.employeeId} className="border-t border-border/60 first:border-t-0">
                  <button
                    type="button"
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-muted"
                    onClick={() => open(row.employeeId, cell)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{row.fullName}</span>
                      {(shifts || recorded) && (
                        <span className="block text-xs text-muted-foreground tabular-nums">
                          {[shifts && `Ca ${shifts}`, recorded && `Vào ra ${recorded}`].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5 text-sm">
                      <CellStatus cell={cell} />
                      {cell.paidMinutes > 0 && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatHours(cell.paidMinutes)} giờ
                        </span>
                      )}
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60" />
                  </button>
                </li>
              )
            })}
            {section.off.length > 0 && (
              <li className="flex flex-wrap items-center gap-2 border-t border-border/60 px-4 py-2.5 first:border-t-0">
                <span className="text-xs text-muted-foreground">Không có lịch</span>
                {section.off.map((row) => (
                  <Button
                    key={row.employeeId}
                    variant="outline"
                    size="sm"
                    onClick={() => onSelect(row.employeeId, day)}
                  >
                    {row.fullName}
                  </Button>
                ))}
              </li>
            )}
          </ul>
        </section>
      ))}
      {canEdit && (
        <Button variant="outline" className="h-11 w-full rounded-2xl" onClick={() => onAdd(day)}>
          <Plus /> Thêm ca ngày này
        </Button>
      )}
    </div>
  )
  // Popup để ngoài vùng vuốt: sự kiện chạm trong popup vẫn nổi bọt theo cây React.
  return (
    <>
      {list}
      {editing && (
        <AttendanceQuickDialog
          key={editing.id}
          shift={editing}
          attendance={records?.find((r) => r.shiftId === editing.id && r.kind === 'shift')}
          canEditShift={canEdit}
          employees={employees}
          pending={pending}
          onMove={(employeeId) => onMove(editing, day, employeeId)}
          shiftTemplates={shiftTemplates}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
